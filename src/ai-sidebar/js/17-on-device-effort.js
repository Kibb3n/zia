  // ----- higher effort on the small on-device model -----
  // Its 4,096-token window can't hold a long page, so High reads the whole page in parts and keeps notes that matter
  // for the question; Max also drafts an answer and then refines it.
  const NOTES_SYSTEM =
    "You are reading one excerpt of a longer web page for a reader who has a specific request. Write short plain-text notes (at most 80 words) " +
    "with the facts, figures, names, dates, claims and quotes in this excerpt that matter for the request. Copy numbers, names and dates exactly as written, and never add or infer anything the excerpt doesn't say. No preamble. If the excerpt has nothing relevant, reply exactly NONE.";
  function splitForReading(text, size) {
    const out = [];
    let cur = "";
    for (const para of String(text).split(/\n+/)) {
      if (cur && cur.length + para.length + 1 > size) {
        out.push(cur);
        cur = "";
      }
      if (para.length > size) {
        // cut after a sentence, or at least between words
        for (let rest = para; rest;) {
          if (rest.length <= size) {
            out.push(rest);
            break;
          }
          const win = rest.slice(0, size),
            ends = [...win.matchAll(/[.!?。！？]["”’)]?\s/g)].at(-1),
            at =
              ends && ends.index > size * 0.4
                ? ends.index + ends[0].length
                : win.lastIndexOf(" ") > size * 0.4
                  ? win.lastIndexOf(" ") + 1
                  : size;
          out.push(rest.slice(0, at).trimEnd());
          rest = rest.slice(at);
        }
        continue;
      }
      cur += (cur ? "\n" : "") + para;
    }
    if (cur) {
      out.push(cur);
    }
    return out;
  }
  // the notes from many parts can be more than the answer has room for: merged in one more pass, so nothing is simply cut off
  const MERGE_SYSTEM =
    "You combine notes taken from consecutive parts of one web page into one shorter set of notes for a reader with a specific request. " +
    "Keep every fact, figure, name, date and quote that matters for the request, copied exactly, in page order; drop repeats and anything irrelevant. " +
    "Plain text, at most 150 words, no preamble.";
  async function deepRead(question, text, signal, tick, most) {
    const size = 6000,
      cap = most || (effort() >= 4 ? 12 : effort() >= 3 ? 7 : 4); // 6,000 characters of prose is about 1,500 tokens
    let parts = splitForReading(text, size);
    if (parts.length > cap) {
      const q = [...new Set(ftokens(question))];
      const general = /\b(?:summari[sz]e|summary|key takeaways?|key moments|tl;?dr|overview|main points|gist)\b/i.test(
        question
      );
      const sc = q.length && !general ? bm25Scores(parts, q, question) : [];
      if (sc.some((v) => v > 0)) {
        // the question names something specific: read the parts that talk about it, plus the opening
        const keep = new Set([
          0,
          ...sc
            .map((v, i) => ({ v, i }))
            .sort((a, b) => b.v - a.v)
            .slice(0, cap - 1)
            .map((x) => x.i),
        ]);
        parts = [...keep].sort((a, b) => a - b).map((i) => parts[i]);
      } else {
        parts = Array.from({ length: cap }, (_, i) => parts[Math.round((i * (parts.length - 1)) / (cap - 1))]);
      } // a general request: keep the start and end, sample the middle evenly
    }
    let finished = 0;
    tick?.(0, parts.length);
    const notes = await pool(parts, MODEL_PARALLEL, async (part, i) => {
      try {
        const out = (
          await askOnce(
            NOTES_SYSTEM,
            `Request: ${String(question).slice(0, 300)}\n\nExcerpt ${i + 1} of ${parts.length}:\n${part}`,
            signal,
            true,
            800
          )
        ).trim();
        return out && !/^NONE\b/i.test(out) ? out.replace(/\s+/g, " ").slice(0, 520) : "";
      } catch (e) {
        if (e.name === "AbortError" || signal?.aborted) {
          throw e;
        }
        return "";
      } finally {
        tick?.(++finished, parts.length);
      }
    });
    let all = notes.filter(Boolean);
    if (all.join("\n").length > 3600) {
      const groups = [];
      for (const n of all) {
        const g = groups[groups.length - 1];
        if (g && g.join("\n").length + n.length < 3200) {
          g.push(n);
        } else {
          groups.push([n]);
        }
      }
      all = (
        await pool(groups, MODEL_PARALLEL, async (g) => {
          const raw = g.join(" ").slice(0, 1400);
          try {
            const out = (
              await askOnce(
                MERGE_SYSTEM,
                `Request: ${String(question).slice(0, 300)}\n\nNotes, in page order:\n${g.map((n) => "• " + n).join("\n")}`,
                signal,
                true
              )
            ).trim();
            return out && !/^NONE\b/i.test(out) ? out.replace(/\s+/g, " ").slice(0, 1400) : raw;
          } catch (e) {
            if (e.name === "AbortError" || signal?.aborted) {
              throw e;
            }
            return raw;
          }
        })
      ).filter(Boolean);
    }
    return all.map((n) => "• " + n).join("\n"); // still in page order
  }
  // High and Max on the small on-device model: draft an answer, have a strict checker compare it with the sources claim by claim,
  // and only if it finds problems rewrite the answer to fix them. The rewrite may not add anything or get longer, so effort buys
  // accuracy and not extra words. Returns the final text, or null to fall back to a normal single pass.
  const CHECK_SYSTEM =
    "You are a strict fact-checker. You get SOURCE material, the user's REQUEST and a DRAFT answer. Go through the draft claim by claim. " +
    "A claim is a problem if the source does not state it, if the source contradicts it, or if a name, number, date, price or quote differs from the source. " +
    "Plain connecting language is fine. Also flag it if the draft ignores what the request asked, or says the source covers something it doesn't. " +
    "If there are no problems, reply exactly OK. Otherwise reply with one problem per line: what the draft says, and what the source actually says (or that the source never says it). Nothing else.";
  // High and Max: the draft is the answer you already see streaming; this then checks it and, only if it finds problems, returns
  // the corrected text to put in its place (null = the draft stands).
  // judging ("is it worth it?"): the verdict is the answer's own and isn't in the source, so only its figures, dates and quotes are checked.
  const JUDGING =
    /\b(?:worth (?:it|the|buying|getting|reading|watching|going|seeing|applying|a)|should (?:i|we)|would you|recommend|good (?:deal|buy|choice|fit|idea)|any good|who (?:is|would|should) (?:it|this|they|that)|better (?:for|than|choice)|(?:your|you) (?:opinion|take|view|think)|verdict|pros and cons)\b/i;
  // Once, and for a few seconds at most: the answer is already there to read. It used to go round twice, half a minute of "Correcting the
  // answer…" for a change that was as often for the worse.
  const CHECK_MS = 8000;
  // A long one is corrected a piece at a time, and only where a figure, a date or a quote isn't in the source: the model is shown 1,500
  // characters of a draft, so what it wrote in place of a longer one had lost the rest.
  const CHECK_MOST = 1500;
  async function checkAndFix(req, draft, stop, setStatus, judging) {
    if (draft.length > CHECK_MOST) {
      const pieces = [];
      for (const para of draft.split(/\n{2,}/)) {
        if (pieces.length && pieces.at(-1).length + para.length < CHECK_MOST - 100) {
          pieces[pieces.length - 1] += "\n\n" + para;
        } else {
          pieces.push(para);
        }
      }
      let changed = false;
      for (const [i, piece] of pieces.entries()) {
        const fixed = piece.length > CHECK_MOST ? null : await checkAndFix(req, piece, stop, setStatus, true);
        if (fixed) {
          pieces[i] = fixed;
          changed = true;
        }
      }
      return changed ? pieces.join("\n\n") : null;
    }
    const signal = AbortSignal.any([stop, AbortSignal.timeout(CHECK_MS)].filter(Boolean));
    const cut = (t, n) => (t.length <= n ? t : t.slice(0, n - 1) + "…");
    const c = req.messages[0].content,
      i = c.lastIndexOf("=== REQUEST ===");
    const src = i > 0 ? c.slice(0, i).trim() : "",
      ask = i >= 0 ? c.slice(i + 15).trim() : c;
    const codeFound = (t) =>
      groundAnswer(t, req.evidence)
        .unsupported.map((f) => `The draft says ${f.shown}, but that does not appear anywhere in the source.`)
        .join("\n");
    try {
      setStatus("Checking the facts…");
      const fromCode = codeFound(draft); // figures, dates and quotes matched against the full sources, in code
      const raw = judging
        ? ""
        : (
            await askOnce(
              CHECK_SYSTEM,
              `=== SOURCE ===\n${cut(src, 5000)}\n\n=== REQUEST ===\n${cut(ask, 300)}\n\n=== DRAFT ===\n${cut(draft, 1500)}`,
              signal,
              true
            )
          ).trim();
      // (it tends to copy the draft out first: only its own lines are problems)
      const said = /^OK\b/i.test(raw)
        ? ""
        : raw
            .split("\n")
            .filter(
              (l) => l.trim().length > 12 && !draft.includes(l.trim()) && !/^(?:\W*)(?:OK|no problems?)\b/i.test(l)
            )
            .join("\n");
      const verdict = [fromCode, said].filter(Boolean).join("\n");
      if (!verdict) {
        return null;
      }
      setStatus("Correcting the answer…");
      const fixed = (
        await askOnce(
          req.system,
          `${cut(src, 4800)}\n\n=== DRAFT ANSWER ===\n${cut(draft, 1500)}\n\n=== PROBLEMS FOUND IN THE DRAFT ===\n${cut(verdict, 600)}\n\n=== REQUEST ===\n${cut(ask, 400)}\n\n` +
            "Rewrite the draft as the final answer. Fix or remove every problem listed, using only the source; if a figure, date or quote can't be found in the source, leave it out instead of guessing. Keep everything that was correct, keep the same friendly flowing paragraphs with no lists, and do not make it longer. Reply with only the answer.",
          signal
        )
      ).trim();
      return fixed && !isRefusal(fixed) ? fixed : null;
    } catch (e) {
      if (stop?.aborted) {
        throw e;
      }
      return null; // (out of time: the answer stays as it is)
    }
  }
  // Apple's safety filter sometimes refuses harmless requests (usually because of something on the page, like a news story).
  // A refusal comes back either as a thrown guardrail error or as a short "I'm sorry, but I can't help with that" reply.
  const REFUSAL_RE =
    /^(?:(?:i'm |i am )?(?:so |very )?sorry|i apologi[sz]e|apologies|unfortunately)?[\s,.!]*(?:but\s+)?(?:as an ai[^,.]*,\s*)?(?:i|i'm|i am)\s+(?:can(?:no|')t|cannot|am unable to|'m unable to|unable to|won't|will not|am not able to|'m not able to|not able to)\s+(?:help|assist|provide|answer|respond|comply|do that|engage|support|discuss|fulfil|create|generate|continue)/i;
  const isRefusal = (t) => {
    const x = String(t || "")
      .replace(/[’‘]/g, "'")
      .trim();
    return x.length > 0 && x.length < 400 && REFUSAL_RE.test(x);
  };
  const isGuardrailError = (e) =>
    /guardrail|unsafe|safety|content policy|sensitive content/i.test(String(e?.message || e));
