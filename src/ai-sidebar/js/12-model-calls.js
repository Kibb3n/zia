  // ---------- model call ----------
  const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
  const dedupeSources = (list) => {
    const seen = new Set();
    return list.filter((s) => s.url && !seen.has(s.url) && seen.add(s.url));
  };
  // req = { system, pageBlock, messages, web, forceWeb, model }. (model: one of allModels(), or the one in use when it isn't given)
  // Yields { t: "text" | "think" | "status" | "query" | "sources", d }, and { t: "end", d } when the answer didn't end by itself:
  // "length" (it ran out of room), "filter" (the provider stopped it), "dropped" (the connection went) or "none" (the server doesn't say).
  // If the provider rejects its built-in search tool before answering, the error carries webUnavailable = true
  // so the caller can search from the browser instead.
  async function* streamLLM(req, signal) {
    let started = false;
    try {
      for await (const ev of streamRaw(req, signal)) {
        started = true;
        yield ev;
      }
    } catch (e) {
      const m = String(e?.message || "");
      if (
        !started &&
        req.web &&
        e.name !== "AbortError" &&
        /^(400|403|404|429)\b/.test(m) &&
        /search|ground|tool/i.test(m)
      ) {
        e.webUnavailable = true;
      }
      throw e;
    }
  }

  // Gemini: a blank model (or "flash", "flash-lite", "pro") means "the newest one of that kind this API key can use",
  // so a retired or renamed model ID never breaks chat. An exact ID (gemini-3.8-flash) is used as typed.
  const geminiAuto = {};
  const geminiVer = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)-/) || [])[1] || "0");
  // models that can't hold a chat: speech, pictures, live audio, transcription... (gemini-3.8-flash-lite-tts is also "the newest
  // Flash-Lite" by name, and it refuses the system instruction every chat sends: "Developer instruction is not enabled")
  const GEMINI_NOT_CHAT = /(embedding|tts|image|live|audio|robotics|computer|transcribe)/;
  async function geminiCandidates(signal, m) {
    const want = (m.model || "flash").trim().replace(/^models\//, "");
    if (/^gemini-/.test(want)) {
      return [want];
    }
    const kind = /^(flash-lite|pro)$/.test(want) ? want : "flash";
    if (geminiAuto[kind]) {
      return geminiAuto[kind];
    }
    let list = [];
    try {
      const r = await fetchText(
        `${GEMINI_BASE}/models?pageSize=200`,
        { headers: { "x-goog-api-key": apiKey(m) } },
        8000,
        signal
      );
      if (r.ok) {
        list = (JSON.parse(r.text).models || [])
          .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
          .map((m) => String(m.name).replace(/^models\//, ""))
          .filter(
            (n) =>
              /^gemini-\d+(?:\.\d+)?-(?:flash-lite|flash|pro)(?:-|$)/.test(n) &&
              !GEMINI_NOT_CHAT.test(n) &&
              !/customtools/.test(n)
          )
          .sort((x, y) => geminiVer(y) - geminiVer(x));
      }
    } catch (e) {
      if (e.name === "AbortError") {
        throw e;
      }
    }
    if (list.length) {
      const familyOf = (n) => (n.match(/^gemini-\d+(?:\.\d+)?-(flash-lite|flash|pro)(?:-|$)/) || [])[1];
      const candidates = list.filter((n) => familyOf(n) === kind).slice(0, 2);
      // Flash may fall back to the cheaper Flash-Lite family, but never silently upgrades to Pro.
      if (kind === "flash") {
        const lite = list.find((n) => familyOf(n) === "flash-lite");
        if (lite) {
          candidates.push(lite);
        }
      }
      if (candidates.length) {
        geminiAuto[kind] = candidates; // only cache model IDs actually offered to this API key
        return candidates;
      }
    }
    return kind === "flash"
      ? ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash"]
      : kind === "flash-lite"
        ? ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite"]
        : ["gemini-3.1-pro-preview", "gemini-2.5-pro"];
  }
  // the models this key can chat with, newest first (also proves the key works)
  async function geminiList(key) {
    const r = await fetchText(`${GEMINI_BASE}/models?pageSize=200`, { headers: { "x-goog-api-key": key } }, 9000);
    if (!r.ok) {
      throw new Error(httpError(r.status, r.text));
    }
    return (JSON.parse(r.text).models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => String(m.name).replace(/^models\//, ""))
      .filter((n) => /^gemini-/.test(n) && !GEMINI_NOT_CHAT.test(n))
      .sort((x, y) => geminiVer(y) - geminiVer(x) || x.localeCompare(y));
  }
  async function* geminiStream(req, system, signal) {
    const entry = req.model || activeModel(); // counted against this model's key, even if you switch models while it answers
    const headers = { "content-type": "application/json", "x-goog-api-key": apiKey(entry) };
    const contents = [];
    for (const m of req.messages) {
      // Gemini wants strictly alternating user/model turns
      const role = m.role === "assistant" ? "model" : "user";
      const parts = typeof m.content === "string" ? [{ text: m.content }] : m.content;
      if (contents.at(-1)?.role === role) {
        contents.at(-1).parts.push(...parts);
      } else {
        contents.push({ role, parts: [...parts] });
      }
    }
    const tb = req.quick ? 0 : thinkBudget();
    const cands = await geminiCandidates(signal, entry);
    const autoChoice = !/^gemini-/.test((entry.model || "").trim().replace(/^models\//, ""));
    let lastErr = null;
    for (let ci = 0; ci < cands.length; ci++) {
      const mid = cands[ci];
      let useThink = true;
      for (let attempt = 0; attempt < 2; attempt++) {
        const body = {
          system_instruction: { parts: [{ text: system + (req.pageBlock ? "\n\n" + req.pageBlock : "") }] },
          contents,
          generationConfig: { maxOutputTokens: 8192 + tb }, // thinking counts against it, and took all of it at Max
        };
        if (req.web) {
          body.tools = [{ google_search: {} }];
        }
        if (useThink) {
          // Gemini 2.x takes a token budget, 3.x a level (never both). Without a setting, 3.x gets "low" so chat stays fast.
          if (tb) {
            body.generationConfig.thinkingConfig = /gemini-2\./.test(mid)
              ? { thinkingBudget: tb, includeThoughts: true }
              : { thinkingLevel: tb <= 1024 ? "medium" : "high", includeThoughts: true };
          } else if (/gemini-(3|4)/.test(mid)) {
            body.generationConfig.thinkingConfig = { thinkingLevel: "low" };
          }
        }
        let got = false,
          gotText = false,
          finish = "";
        const srcs = new Map(),
          seenQ = new Set(),
          tok = { in: 0, out: 0 };
        try {
          const url = `${GEMINI_BASE}/models/${encodeURIComponent(mid)}:streamGenerateContent?alt=sse`;
          for await (const j of sseEvents(resilientChunks(url, headers, JSON.stringify(body), signal, entry, 2))) {
            if (j.error) {
              const err = new Error(j.error.message || "Gemini API error");
              err.status = Number(j.error.code);
              err.quota = quotaOf(j.error);
              throw err;
            }
            got = true;
            const um = j.usageMetadata; // running totals for this request; thinking is billed as output
            if (um) {
              tok.in = (um.promptTokenCount || 0) + (um.toolUsePromptTokenCount || 0);
              tok.out = (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0);
            }
            if (j.promptFeedback?.blockReason) {
              throw new Error("Gemini blocked this request (" + j.promptFeedback.blockReason + ")");
            }
            const c = j.candidates?.[0];
            if (!c) {
              continue;
            }
            for (const p of c.content?.parts || []) {
              if (!p.text) {
                continue;
              }
              if (!p.thought) {
                gotText = true;
              }
              yield { t: p.thought ? "think" : "text", d: p.text };
            }
            const g = c.groundingMetadata;
            if (g) {
              for (const q of g.webSearchQueries || []) {
                if (!seenQ.has(q)) {
                  seenQ.add(q);
                  yield { t: "query", d: q };
                }
              }
              for (const ch of g.groundingChunks || []) {
                if (ch.web?.uri) {
                  srcs.set(ch.web.uri, { title: ch.web.title || "", url: ch.web.uri });
                }
              }
            }
            finish = c.finishReason || finish;
            if (c.finishReason && !gotText && !/^(STOP|MAX_TOKENS)$/.test(c.finishReason)) {
              throw new Error("Gemini stopped without an answer (" + c.finishReason + ")");
            }
          }
          if (srcs.size) {
            yield { t: "sources", d: [...srcs.values()].slice(0, 8) };
          }
          if (finish !== "STOP") {
            yield { t: "end", d: finish === "MAX_TOKENS" ? "length" : finish ? "filter" : "dropped" };
          }
          return;
        } catch (e) {
          if (e.status === 429) {
            usage.limit(entry, mid, e.quota);
          }
          if (e.name === "AbortError" || got) {
            throw e;
          }
          const m = String(e.message || "");
          if (useThink && /thinking|thought/i.test(m)) {
            useThink = false;
            continue;
          } // this model doesn't take that setting
          if (e.status === 429 && autoChoice && ci < cands.length - 1) {
            yield { t: "status", d: `${mid} is rate-limited; trying another Gemini model…` };
            lastErr = e;
            break;
          } // other models can have separate quota buckets
          if (
            /^404\b|not found|not supported|no longer available|deprecated/i.test(m) &&
            !/search|ground|tool/i.test(m) &&
            ci < cands.length - 1
          ) {
            lastErr = e;
            break;
          } // try the next model
          throw e;
        } finally {
          if (got) {
            usage.add(entry, mid, tok);
          } // also when the reader stops early: Google counted the request all the same
        }
      }
    }
    throw lastErr || new Error("No usable Gemini model for this API key");
  }

  async function* streamRaw(req, signal) {
    const entry = req.model || activeModel(); // the same one to the end, even if you switch models while it answers
    const prov = provider(entry);
    const system =
      req.system +
      (req.web ? "\n\n" + SEARCH_NUDGE : "") +
      (req.web && req.forceWeb
        ? "\n\nWeb search is required for this request: search the web for current information before answering. Write your own search query from the whole conversation and the page, never just the user's latest message word for word." +
          (req.queryHint
            ? ` A search query has already been written for you from the conversation: "${req.queryHint}". Search for that, or for a sharper version of it if the results are off.`
            : "")
        : "");
    if (prov === "gemini") {
      yield* geminiStream(req, system, signal);
      return;
    }
    let url, headers, body;
    if (prov === "anthropic") {
      url = "https://api.anthropic.com/v1/messages";
      headers = {
        "content-type": "application/json",
        "x-api-key": apiKey(entry),
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      };
      // the body is built below, once per attempt (the thinking settings may need adjusting after a 400)
    } else {
      url = baseUrl(entry) + "/chat/completions";
      headers = { "content-type": "application/json", ...authHeaders(entry) };
      body = {
        model: entry.model,
        stream: true,
        messages: [
          { role: "system", content: system + (req.pageBlock ? "\n\n" + req.pageBlock : "") },
          ...req.messages,
        ],
      };
      if (takesReasoning(entry)) {
        body.reasoning_effort = req.quick ? "low" : reasoningEffort();
      } // the Effort slider, for models that take it
      // The small on-device model invents details when it samples freely, so keep it close to deterministic: 0 for the quick helper
      // calls (routing, notes, fact-checking), a low value for the answer itself.
      if (prov === "apple") {
        body.temperature = req.quick ? 0 : 0.2;
        // SAFETY: AFM Server runs its own built-in tools (bash, write/delete file, in ~/Documents) whenever a request carries
        // no client tools. The model reads untrusted web pages, so a page could talk it into running a command on this Mac.
        // Always sending client tools turns the built-in ones off; the placeholder below is never executed by the mod.
        // Apple's own server has no tools unless it's started with them (it isn't), so there the placeholder isn't needed.
        if (entry.via !== "fm") {
          body.tools = req.tools?.length ? req.tools : [NO_TOOLS];
        }
      }
    }
    let sawTool = false,
      toolIdx = -1,
      toolBuf = "";
    let finish = ""; // why it stopped, as the provider puts it
    const results = [],
      cited = [];
    // AFM Server answers with a stand-in when the on-device model fails (the request was too long for its window, Apple Intelligence
    // isn't ready, and so on): a normal reply starting "(Local fallback)" that echoes the last line of the prompt. It was shown as the
    // answer. The start of an AFM reply is held back until it can't be that, and the stand-in becomes an error the caller can retry.
    let held = prov === "apple" ? "" : null;
    const calls = []; // OpenAI-style tool calls (AFM's structured replies), assembled from their streamed pieces
    let cflags = prov === "anthropic" ? claudeFlags(entry.model, req.quick) : null;
    // now and then the on-device model hangs without an error: after 100 seconds with nothing from it the request is dropped and retried
    const hang = prov === "apple" ? new AbortController() : null,
      both = hang ? AbortSignal.any([hang.signal, ...(signal ? [signal] : [])]) : signal;
    let hangTimer = null;
    const alive = () => {
      if (hang) {
        clearTimeout(hangTimer);
        hangTimer = setTimeout(() => hang.abort(), 100000);
      }
    };
    try {
      for (let tryNo = 0; ; tryNo++) {
        if (cflags) {
          body = claudeBody(cflags, entry.model, req, system);
        }
        let started = false;
        const tok = { in: 0, out: 0 };
        alive();
        try {
          for await (const j of sseEvents(resilientChunks(url, headers, JSON.stringify(body), both, entry))) {
            started = true;
            alive();
            if (prov === "anthropic") {
              if (j.type === "error") {
                throw new Error(j.error?.message || "API error");
              }
              // the input (cached or not) comes first, then the output so far
              const u = j.type === "message_start" ? j.message?.usage : j.type === "message_delta" ? j.usage : null;
              if (u) {
                const inTok =
                  (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
                if (inTok) {
                  tok.in = inTok;
                }
                if (u.output_tokens) {
                  tok.out = u.output_tokens;
                }
              }
              if (j.type === "message_delta") {
                finish = j.delta?.stop_reason || finish;
              }
              if (j.type === "content_block_start") {
                const cb = j.content_block || {};
                // the newer search tool also runs code server-side to filter what it read; only the searches themselves are shown
                if (cb.type === "server_tool_use") {
                  sawTool = true;
                  if (!cb.name || cb.name === "web_search") {
                    toolIdx = j.index;
                    toolBuf = "";
                    yield { t: "status", d: "Searching the web…" };
                  }
                } else if (cb.type === "web_search_tool_result") {
                  for (const r of Array.isArray(cb.content) ? cb.content : []) {
                    if (r.url) {
                      results.push({ title: r.title || "", url: r.url });
                    }
                  }
                } else if (cb.type === "text" && sawTool) {
                  sawTool = false;
                  yield { t: "text", d: "\n\n" };
                }
              } else if (j.type === "content_block_delta") {
                const d = j.delta || {};
                if (d.type === "thinking_delta" && d.thinking) {
                  yield { t: "think", d: d.thinking };
                } else if (d.type === "text_delta" && d.text) {
                  yield { t: "text", d: d.text };
                } else if (d.type === "input_json_delta" && j.index === toolIdx) {
                  toolBuf += d.partial_json || "";
                } else if (d.type === "citations_delta" && d.citation?.url) {
                  cited.push({ title: d.citation.title || "", url: d.citation.url });
                }
              } else if (j.type === "content_block_stop" && j.index === toolIdx) {
                try {
                  const q = JSON.parse(toolBuf).query;
                  if (q) {
                    yield { t: "query", d: q };
                  }
                } catch {}
                toolIdx = -1;
                toolBuf = "";
              }
            } else {
              if (j.error) {
                throw new Error(j.error.message || "API error");
              }
              if (j.usage) {
                tok.in = j.usage.prompt_tokens || 0;
                tok.out = j.usage.completion_tokens || 0;
              } // servers that report it, usually in the last chunk
              finish = j.choices?.[0]?.finish_reason || finish;
              const dl = j.choices?.[0]?.delta || j.choices?.[0]?.message;
              if (!dl) {
                continue;
              }
              for (const tc of dl.tool_calls || []) {
                const k = Number.isInteger(tc.index) ? tc.index : calls.length ? calls.length - 1 : 0;
                const c = (calls[k] ||= { name: "", args: "" });
                if (tc.function?.name) {
                  c.name = tc.function.name;
                }
                if (tc.function?.arguments) {
                  c.args +=
                    typeof tc.function.arguments === "string"
                      ? tc.function.arguments
                      : JSON.stringify(tc.function.arguments);
                }
              }
              const rs = dl.reasoning_content || dl.reasoning;
              if (rs) {
                yield { t: "think", d: rs };
              }
              if (dl.content) {
                if (held === null) {
                  yield { t: "text", d: dl.content };
                  continue;
                }
                held += dl.content;
                if (AFM_STANDIN.test(held)) {
                  throw afmStandIn();
                }
                if (held.length < 16 && AFM_STANDIN_START.startsWith(held.trimStart())) {
                  continue;
                } // could still be the stand-in
                yield { t: "text", d: held };
                held = null;
              }
            }
          }
          if (held) {
            if (AFM_STANDIN.test(held)) {
              throw afmStandIn();
            }
            yield { t: "text", d: held };
            held = null;
          }
          break;
        } catch (e) {
          if (hang?.signal.aborted && !signal?.aborted) {
            throw afmStandIn();
          }
          if (!started && !signal?.aborted) {
            if (cflags && tryNo < 4) {
              const next = claudeRetry(cflags, e, entry.model);
              if (next) {
                cflags = next;
                continue;
              }
            } else if (prov === "apple" && TOO_LONG.test(String(e.message || ""))) {
              throw afmStandIn();
            } // over the on-device window: handled like AFM Server's stand-in (a shorter try)
            else if (
              !cflags &&
              body.reasoning_effort &&
              e.status === 400 &&
              /reasoning/i.test(String(e.message || ""))
            ) {
              noReasoning.add(entry.model);
              delete body.reasoning_effort;
              continue;
            }
          }
          throw e;
        } finally {
          if (started) {
            usage.add(entry, entry.model, tok);
          } // for the count in the model menu: only cloud models are counted (not Apple Intelligence or local servers)
        }
      }
    } finally {
      clearTimeout(hangTimer);
    }
    for (const c of calls) {
      if (c?.name) {
        let args = null;
        try {
          args = JSON.parse(c.args || "{}");
        } catch {}
        yield { t: "tool", d: { name: c.name, args, raw: c.args } };
      }
    }
    // sources: what the model actually cited if we know, otherwise everything it looked at
    const src = dedupeSources(cited.length ? cited : results);
    if (src.length) {
      yield { t: "sources", d: src.slice(0, 8) };
    }
    const end = /^(?:length|max_tokens|model_context_window_exceeded|pause_turn)$/.test(finish)
      ? "length"
      : /^(?:refusal|content_filter)$/.test(finish)
        ? "filter"
        : finish
          ? ""
          : prov === "anthropic"
            ? "dropped"
            : "none";
    if (end) {
      yield { t: "end", d: end };
    }
  }

  const AFM_STANDIN_START = "(Local fallback)",
    AFM_STANDIN = /^\s*\(Local fallback\)/i;
  const TOO_LONG =
    /context (?:size|window|length)|contextSize|exceed\w*[^.]{0,60}(?:token|context|window)|too (?:long|large|many tokens)|maximum[^.]{0,30}tokens/i;
  const afmStandIn = () =>
    Object.assign(
      new Error(
        "Apple Intelligence couldn't answer this one: the on-device model stopped without an answer. That usually means the request was too long for it, or Apple Intelligence is still getting ready. Try again, or ask something shorter."
      ),
      { afmStandIn: true }
    );
  // Sent with every AFM request that has no real tools of its own, so AFM Server's built-in shell and file tools stay off.
  const NO_TOOLS = {
    type: "function",
    function: {
      name: "no_tools_here",
      description:
        "Placeholder only: this chat has no tools. Never call it. Always answer the user directly in plain text.",
      parameters: { type: "object", properties: {} },
    },
  };
  const PLAIN_TEXT_NUDGE = "\n\n(There are no tools in this chat. Write your reply as plain text.)";
  // one non-streaming helper (routing, notes, checks, the Skill builder). If the model calls the placeholder tool instead of
  // writing, it is asked once more for plain text.
  // most: how many characters it may write. Asked for 80 words of notes, the on-device model sometimes writes a list that never ends.
  // text: what to ask, or its parts when a picture goes with it (apiContent). m: the model to ask, when it isn't the one in use.
  async function askOnce(system, text, signal, quick, most = quick ? 2400 : 12000, m = undefined) {
    for (let tryNo = 0; tryNo < 2; tryNo++) {
      let acc = "",
        called = false;
      for await (const ev of streamLLM(
        {
          system,
          pageBlock: "",
          messages: [{ role: "user", content: tryNo && typeof text === "string" ? text + PLAIN_TEXT_NUDGE : text }],
          web: false,
          quick: !!quick,
          model: m,
        },
        signal
      )) {
        if (ev.t === "text") {
          acc += ev.d;
          if (acc.length > most) {
            break;
          }
        } else if (ev.t === "tool") {
          called = true;
        }
      }
      if (acc.trim() || !called) {
        return acc;
      }
    }
    return "";
  }
  // A structured reply. On AFM the model fills in a tool's arguments, which Apple's guided generation keeps to the schema, so the
  // answer can't come back half in the wrong format. Other models (and an AFM that replies in text anyway) fall back to the
  // line format the prompt also describes: { args } when the tool was called, { text } otherwise.
  async function askStructured(system, text, tool, signal) {
    // Apple's own server takes a JSON schema, but with a page's excerpt and links in the request it never answered (macOS 27.3): each of
    // these calls sat there until it was given up on after 100 seconds, with whatever came next waiting behind it. In plain lines the
    // same request takes about two seconds.
    if (provider() !== "apple" || activeModel().via === "fm") {
      return { args: null, text: await askOnce(system, text, signal, true) };
    }
    let acc = "",
      args = null;
    try {
      for await (const ev of streamLLM(
        { system, pageBlock: "", messages: [{ role: "user", content: text }], web: false, quick: true, tools: [tool] },
        signal
      )) {
        if (ev.t === "text") {
          acc += ev.d;
        } else if (ev.t === "tool" && ev.d.name === tool.function.name && ev.d.args && typeof ev.d.args === "object") {
          args = ev.d.args;
        }
      }
    } catch (e) {
      if (signal?.aborted || e.name === "AbortError" || e.afmStandIn) {
        throw e;
      }
      return { args: null, text: await askOnce(system, text, signal, true) }; // the server refused tools: plain text instead
    }
    return { args, text: acc };
  }

  // user turn → API content: plain string, or parts when images / PDFs are attached
  function apiContent(text, files, m) {
    if (!files.length) {
      return text;
    }
    const prov = provider(m);
    const parts = [];
    for (const f of files) {
      if (f.kind === "image") {
        parts.push(
          prov === "anthropic"
            ? { type: "image", source: { type: "base64", media_type: f.mime, data: f.b64 } }
            : prov === "gemini"
              ? { inline_data: { mime_type: f.mime, data: f.b64 } }
              : { type: "image_url", image_url: { url: `data:${f.mime};base64,${f.b64}` } }
        );
      } else if (f.kind === "pdf" && prov === "anthropic") {
        parts.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: f.b64 } });
      } else if (f.kind === "pdf" && prov === "gemini") {
        parts.push({ inline_data: { mime_type: "application/pdf", data: f.b64 } });
      }
    }
    parts.push(prov === "gemini" ? { text } : { type: "text", text });
    return parts;
  }

