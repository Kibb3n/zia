    // ----- generation -----
    async function generate(opts = {}) {
      ctrl?.abort();
      ctrl = new AbortController();
      const signal = ctrl.signal;
      const my = ++gen;
      memFacts = memPages = "";
      memSent = [];
      memFound = [];
      memJustSaved = null; // nothing from the last answer's memory carries over
      stopped = false;
      generating = true;
      setBusy(true);
      const prior = opts.resume ? convo.at(-1) : null; // the partial assistant message being continued
      logEl?.querySelectorAll(".zia-ai-switch").forEach((n) => n.remove()); // an offer to switch was about the answer before
      const block = opts.block || h("div", { className: "zia-ai-msg zia-ai-ai" });
      block.classList.add("zia-ai-streaming");
      block.classList.remove("zia-ai-pending");
      block.querySelector(".zia-ai-actions")?.remove();
      block.querySelector(".zia-ai-sources")?.remove();
      if (opts.resume) {
        // a continued answer is shown as one piece again
        block.querySelectorAll(".zia-ai-flow").forEach((n) => n.remove());
        [...block.querySelectorAll(".zia-ai-answer")].slice(1).forEach((n) => n.remove());
        block._flow = null;
      }
      let answerEl = block.querySelector(".zia-ai-answer");
      if (!answerEl) {
        answerEl = h("div", { className: "zia-ai-answer" });
        block.append(answerEl);
      }
      answerEl.classList.remove("zia-ai-seg-done");
      let flow = block._flow || (block._flow = makeFlow(block, answerEl, { pageIcon }));
      let segStart = 0,
        lead = ""; // the text so far is split into pieces around each research pill; `lead` is the sentence said before researching
      flow.wait(); // from the first moment something is alive on screen
      if (!block.isConnected) {
        appendTurn(block);
      }
      renderQueue();
      let acc = prior ? prior.content : "";
      let failed = false,
        cut = "", // why the answer stopped short: see the "end" event in streamLLM
        problem = null, // and the error that stopped it, if there was one
        shownPics = null, // the pictures asked for, once they're found
        thinkEl = null,
        thinkBody = null,
        thinkAcc = "",
        thinkT0 = 0,
        answerStarted = false,
        paintTimer = null;
      let webCtx = prior?.webText ? { text: prior.webText } : null,
        searchInfo = null; // fallback web search (models without a built-in tool)
      let cites = citesOf(prior);
      const qset = new Set(),
        srcMap = new Map();
      const seek = isVid() ? seekFn() : null;
      const wantTs = /\btimestamp|\bmoment|\bchapter|time ?code|mm:ss|\bjump to\b/i.test(
        [...convo].reverse().find((m) => m.role === "user")?.content || ""
      );
      const clean = (t) =>
        page?.youtube && seek ? scrubStamps(wantTs ? snapToChapters(t, page.chapters) : t, page.seconds, wantTs) : t;
      // [L3] -> a real link; the model's [[suggest-web]] flag (or the start of it, mid-stream) is never shown
      const plainChat = full && provider() === "apple"; // (the small model needs tidying after: see tidyAnswer)
      const view = (t) =>
        expandLinkRefs(
          (plainChat ? fewerBolds(t) : String(t))
            .replace(WEB_MARK, "")
            .replace(/\n?\s*\[\[[a-z-]{0,12}\]?$/i, ""),
          page?.links
        );
      let flaggedWeb = false;
      const onThink = (d) => {
        thinkAcc += d;
        if (!thinkEl) {
          thinkT0 = Date.now();
          thinkBody = h("div", { className: "zia-ai-think-body" });
          thinkEl = smoothDetails(
            h(
              "details",
              { className: "zia-ai-think zia-ai-live", open: true },
              h("summary", {}, icon("chev"), h("span", { textContent: "Thinking…" })),
              thinkBody
            )
          );
          block.insertBefore(thinkEl, answerEl);
        }
        flow.dropQuiet();
        thinkBody.textContent = thinkAcc;
        thinkBody.scrollTop = thinkBody.scrollHeight;
      };
      const endThink = () => {
        if (!thinkEl || !thinkEl.classList.contains("zia-ai-live")) {
          return;
        }
        thinkEl.classList.remove("zia-ai-live");
        setDetails(thinkEl, false);
        thinkEl.querySelector("summary span").textContent =
          `Thought for ${Math.max(1, Math.round((Date.now() - thinkT0) / 1000))}s`;
      };
      // Text appears as it arrives, a few words at a time, each new slice easing in. A slice never ends inside a word or
      // inside **bold**, `code`, a [link](…) or a [L3] label, so nothing flashes half-formed, and a timer makes sure
      // the last words show up even when the stream pauses.
      let shown = acc.length,
        lastPaint = 0;
      let fades = []; // the slices still easing in, in the rendered text's own offsets: { from, to, t }
      // the activity pill settles into its one-line summary as the answer starts; the answer glides up into place instead of jumping
      const settle = () => {
        if (answerStarted) {
          return;
        }
        answerStarted = true;
        glide(answerEl, () => {
          endThink();
          flow.end("done");
        });
      };
      const paint = (end = acc.length) => {
        if (end <= shown) {
          return;
        }
        settle();
        const before = view(acc.slice(segStart, shown)).length,
          text = view(acc.slice(segStart, end));
        const now = performance.now();
        fades = fades.filter((f) => now - f.t < CHUNK_MS && f.to <= before);
        if (text.length > before) {
          fades.push({ from: before, to: text.length, t: now });
        }
        renderMd(answerEl, text, seek, fades, cites);
        shown = end;
        lastPaint = Date.now();
      };
      const revealEnd = (force) => {
        let end = acc.length;
        if (!force && !/\s$/.test(acc)) {
          end = acc.search(/\S*$/);
        } // only whole words
        const ls = acc.lastIndexOf("\n", end - 1) + 1,
          cur = acc.slice(ls, end);
        let cut = -1;
        const lim = (i) => {
          if (i >= 0 && (cut < 0 || i < cut)) {
            cut = i;
          }
        };
        if ((cur.match(/`/g) || []).length % 2) {
          lim(cur.lastIndexOf("`"));
        }
        if ((cur.match(/\*\*/g) || []).length % 2) {
          lim(cur.lastIndexOf("**"));
        }
        if ((cur.match(/~~/g) || []).length % 2) {
          lim(cur.lastIndexOf("~~"));
        }
        const ob = cur.lastIndexOf("[");
        if (ob >= 0 && cur.indexOf("]", ob) < 0) {
          lim(ob);
        }
        const lk = cur.search(/\[[^\[\]]*\]\([^)\s]*$/);
        if (lk >= 0) {
          lim(lk);
        }
        if (cut >= 0) {
          end = ls + cut;
        }
        return end > shown ? end : -1;
      };
      const flush = () => {
        paintTimer = null;
        let e = revealEnd(false);
        if (e < 0 && Date.now() - lastPaint > 2500) {
          e = revealEnd(true);
        } // never sit on text for long
        if (e > 0) {
          paint(e);
        }
      };
      const schedule = () => {
        if (!paintTimer) {
          paintTimer = setTimeout(flush, Math.max(0, 110 - (Date.now() - lastPaint)));
        }
      };
      // The assistant has said something and is about to look further (a search, a link): park the text where it is, give
      // the research its own pill below it, and let the rest of the answer continue underneath, like a chat would.
      const newPhase = () => {
        clearTimeout(paintTimer);
        paintTimer = null;
        if (acc.length > shown) {
          paint();
        }
        if (!answerStarted) {
          return;
        } // nothing said yet: the pill simply goes at the top
        const seg = view(clean(acc.slice(segStart)));
        renderMd(answerEl, seg, seek, Infinity, cites);
        answerEl.classList.add("zia-ai-seg-done");
        acc = acc.slice(0, segStart) + seg + "\n\n";
        segStart = shown = acc.length;
        flow = makeFlow(block, null, { atEnd: true, pageIcon });
        block._flow = flow;
        answerEl = h("div", { className: "zia-ai-answer" });
        block.append(answerEl);
        answerStarted = false;
        fades = [];
      };
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      // a sentence that is already known is revealed a couple of words at a time, as if it were being typed
      const typeOut = async (text) => {
        const words = text.match(/\S+\s*/g) || [text];
        for (let i = 0; i < words.length; i += 2) {
          if (signal.aborted) {
            throw Object.assign(new Error("Aborted"), { name: "AbortError" });
          }
          acc += words.slice(i, i + 2).join("");
          schedule();
          await sleep(55);
        }
        await sleep(160);
      };
      const finalRender = (text) => {
        const { text: body, actions } = extractActions(text);
        renderMd(answerEl, body, seek, Infinity, cites); // final solid pass, no fade boundary
        block.querySelector(".zia-ai-act")?.remove();
        if (actions) {
          const card = actionCard(actions);
          if (card) {
            block.append(card);
          }
        }
      };
      if (prior) {
        renderMd(answerEl, view(acc), seek, Infinity, cites);
      }
      const askedNow = [...convo].reverse().find((m) => m.role === "user");
      const skippedNote = () => {
      if (!prior && askedNow?.pageSkipped && !block.querySelector(".zia-ai-pagenote")) {
        block.insertBefore(
          h(
            "div",
            { className: "zia-ai-note zia-ai-pagenote" },
            h("span", { textContent: "Answered without the page, since this doesn't look like it's about it. " }),
            h("button", {
              className: "zia-ai-linkbtn",
              textContent: "Use the page",
              title: "Answer this again with the page included",
              onclick: () => {
                if (busy) {
                  return;
                }
                askedNow.pageSkipped = false;
                askedNow.pageWhy = "";
                pagePills.get(askedNow)?.classList.remove("zia-ai-skipped");
                regenerate();
              },
            })
          ),
          answerEl
        );
      }
      };
      try {
        if (provider() === "apple") {
          let st = null;
          const r = await ensureAfm(() => {
            st = flow.begin("Starting Apple Intelligence", { kind: "misc", done: "Started Apple Intelligence" });
          });
          if (r === "started") {
            st?.done();
          } else {
            st?.drop();
          }
          if (signal.aborted) {
            throw Object.assign(new Error("Aborted"), { name: "AbortError" });
          }
          if (r === "terms") {
            block.querySelector(".zia-ai-fmterms")?.remove();
            block.insertBefore(fmTermsNote(), answerEl);
            throw Object.assign(new Error("Apple's terms aren't accepted yet"), { setup: true });
          } // nothing to send it to yet
          if (r === "stopped") {
            block.querySelector(".zia-ai-afm")?.remove();
            block.insertBefore(afmNote(), answerEl);
            throw Object.assign(new Error("AFM Server isn't running"), { setup: true });
          }
          if (signal.aborted) {
            throw Object.assign(new Error("Aborted"), { name: "AbortError" });
          }
        }
        if (activeModel().pcc) {
          let st = null;
          const r = await ensurePcc(() => {
            st = flow.begin("Starting Private Cloud Compute", { kind: "misc", done: "Started Private Cloud Compute" });
          });
          if (r.state === "started") {
            st?.done();
          } else {
            st?.drop();
          }
          if (signal.aborted) {
            throw Object.assign(new Error("Aborted"), { name: "AbortError" });
          }
          if (r.state === "terms" || r.state === "helper") {
            block.querySelector(".zia-ai-fmterms")?.remove();
            block.insertBefore(r.state === "terms" ? fmTermsNote(false) : await pccNote(), answerEl);
            throw Object.assign(new Error("Private Cloud Compute isn't set up yet"), { setup: true });
          }
          if (r.state !== "ok" && r.state !== "started") {
            throw new Error(pccError(r));
          }
        }
        if (!llmReady()) {
          flow.dropQuiet();
          acc = extractive(page?.text || "") || "Couldn't find enough text on this page to summarize.";
          renderMd(answerEl, acc, seek);
          answerEl.append(
            h("div", {
              className: "zia-ai-note",
              textContent:
                "Offline summary. This model needs an API key: open the model menu at the top of the sidebar and edit it.",
            })
          );
        } else {
          const lastU = [...convo].reverse().find((m) => m.role === "user");
          // Search from the browser (for models without a built-in tool, or when that tool was rejected):
          // the model writes a query, we search, read the top pages and hand them back as numbered sources.
          // questions that are plainly about the page itself never need a search, so skip the extra routing call
          const askText = lastU?.label || lastU?.content || "";
          const canWeb = !!lastU?.web; // the globe is on for this message
          const firstU = convo.find((m) => m.role === "user");
          // Pages change while you use them (a game board, a form, an essential that has gone on to something else), so the tab is read
          // again first instead of answering from what it was at the last message.
          const ownPage = page && !page.none && lastU?.pageContext !== false && (lastU?.refs || []).concat(refs).some((r) => r.pageSource);
          if (page?.justRead) {
            page.justRead = false;
          } else if (!prior && ownPage && srcUrl() && (!page.saved || !pageMoved())) {
            const rs = flow.begin("Reading the page again", { kind: "read", ico: "clip", done: "Read the page again" });
            const how = await rereadPage();
            if (signal.aborted || my !== gen) {
              throw Object.assign(new Error("Aborted"), { name: "AbortError" });
            }
            if (how === "changed") {
              rs.done();
              logPageRead(page, "again");
              // whether the question is about the page was judged by how the page was before
              if (lastU?.pageSkipped && aboutPage(askText, page, false).about) {
                lastU.pageSkipped = false;
                lastU.pageWhy = "";
                pagePills.get(lastU)?.classList.remove("zia-ai-skipped");
              }
            } else {
              rs.drop();
            }
            if (how === "failed") {
              const gone = pageMoved(); // the tab is on another page now: the old one isn't what's being asked about
              block.insertBefore(
                h("div", {
                  className: "zia-ai-note",
                  textContent: gone
                    ? "Couldn't read the page this tab is on now, so I'm answering without it."
                    : "Couldn't read the page again just now, so this goes by how it was when I last read it.",
                }),
                answerEl
              );
              if (gone) {
                page = { none: true, title: "", url: "", text: "" };
              }
            }
          }
          // The first question can be about something else too. The small model, given a page, says the page doesn't mention it.
          if (
            !prior &&
            provider() === "apple" &&
            lastU === firstU &&
            lastU &&
            lastU.pageSkipped === undefined &&
            lastU.pageContext !== false &&
            page &&
            !page.none &&
            !lastU.fromSkill &&
            !lastU.manage &&
            !(lastU.refs || []).some((r) => !r.pageSource)
          ) {
            const d = aboutPage(askText, page, false);
            lastU.pageSkipped = !d.about;
            lastU.pageWhy = d.about ? "" : d.why;
            pagePills.get(lastU)?.classList.toggle("zia-ai-skipped", !d.about);
          }
          skippedNote();
          const searchPage = (lastU === firstU && lastU?.pageContext === false) || lastU?.pageSkipped ? null : page;
          const sameUrl = (a, b) =>
            a
              .replace(/[#?].*$/, "")
              .replace(/\/$/, "")
              .toLowerCase() ===
            b
              .replace(/[#?].*$/, "")
              .replace(/\/$/, "")
              .toLowerCase();
          const rawIntent = linkIntent(askText);
          // "what did the page I came from say about it?": it's read again, from the tab's own history (you've been there: no globe needed)
          const back = !prior && sharesTrail() && ASKS_BACK.test(askText) && !ASKS_ONLY_WHERE.test(askText) ? pagesBefore(src).at(-1) : null;
          if (back) {
            rawIntent.urls = [back.url];
            rawIntent.textWants = false;
          }
          // without the globe, only links that are on the page that is already loaded may be opened
          const offPage = canWeb || back
            ? []
            : rawIntent.urls.filter((u) => !(searchPage?.links || []).some((l) => sameUrl(l.url, u)));
          const intent = canWeb
            ? rawIntent
            : { ...rawIntent, urls: rawIntent.urls.filter((u) => !offPage.includes(u)) };
          const pointing = !intent.urls.length && FINDS_LINK.test(askText) && !READS_LINK.test(askText); // which link, not what it says
          if (pointing) {
            intent.textWants = false;
          }
          intent.wants = !!(intent.textWants || intent.urls.length);
          if (offPage.length) {
            block.insertBefore(
              h("div", {
                className: "zia-ai-note",
                textContent:
                  "That address isn't a link on this page, so I haven't opened it. Press the globe if you'd like me to go online.",
              }),
              answerEl
            );
          }
          // High and Max read most of a page's links, not just two or three: when the request is about the links in general ("what do
          // these links say", "read the sources"), or it asks about a page that is mostly links (a front page, a roundup)
          const kind = pageKind(searchPage),
            puzzle = kind === "puzzle",
            writing = isWriting(lastU),
            noCheck = writing || isExplaining(lastU);
          // Pages where an ordinary question is answered from the page itself, and its links (menus, other products, other emails, the
          // puzzle's own articles) don't help: no extra model call to look through them. Links are still opened when you ask for them.
          const fromPage =
            puzzle ||
            writing ||
            ["mail", "video", "pdf", "recipe", "product", "job", "album", "terms", "pr", "gdoc", "gsheet"].includes(
              kind
            );
          const onApple = provider() === "apple",
            pageOn = !!(
              page &&
              !page.none &&
              searchPage &&
              (lastU === firstU || (lastU?.refs || []).some((r) => r.pageSource))
            );
          // An NYT game: answers and checks come from the NYT's own puzzle data, written in code (direct), and a hint is one safe fact
          // from it for the model to put into words. Without that data, a puzzle answer with the globe off would only be a guess.
          let preface = "",
            verdict = null; // comparing: the table shown above the answer, and the request for the verdict under it
          let direct = "",
            handled = false; // handled: this answer is already written (a translation in parts, a tab proposal)
          puzzleFacts = tableNote = compareNote = "";
          onPageBefore = false;
          webDown = foundNothing = plainFact = aboutYou = false;
          // Pictures they asked for are found first: the model is told whether they're there
          picsNote = picsAsk = "";
          if (!prior && pictureAsk(lastU?.content)) {
            const ps = flow.begin("Looking for pictures", { kind: "search", ico: "globe", done: "Found pictures" });
            const got = await askedPictures(lastU, signal).catch((e) => {
              if (signal.aborted) {
                throw e;
              }
              return { name: "", pics: [] };
            });
            if (got?.pics.length) {
              ps.done();
              shownPics = keptPictures(got.pics);
              showPictures(block, shownPics, true);
              if (!got.name) {
                direct = "Here they are."; // (one of each thing in the last answer: that said what they are)
              }
              const of = got.name ? ` of ${got.name}` : "";
              picsAsk = `In two or three sentences: what is ${got.name}, and what does it look like?`;
              picsNote = `\n\n(Pictures${of} are already on show right above your answer. Never say you can't show pictures, don't link to any, and don't say what's in them: you can't see them. Write two or three sentences on it: what it is and what it looks like.)`;
            } else if (got) {
              ps.done("Found no pictures");
              direct =
                Date.now() < picPause
                  ? "I couldn't get any pictures just now: Wikipedia has had a lot of requests from here. Try again in a minute."
                  : `I couldn't find any pictures${got.name ? ` of ${got.name}` : ""}.`;
            } else {
              ps.drop();
            }
          }
          // "Add this to my calendar" on an event's page
          if (!prior && kind === "event" && /\b(?:add|put|save)\b.{0,30}\bcalendar\b/i.test(askText)) {
            const ev = await addToCalendar(page.text);
            direct = ev
              ? `I've opened **${ev.name}** in your calendar app${dataLine(page.text, "Starts") ? ` (${dataLine(page.text, "Starts")}${ev.where ? ", " + shortName(ev.where, 60) : ""})` : ""}. Check it there and add it if it looks right.`
              : "I couldn't open this event in a calendar app.";
          }
          // "@Tabs" on the on-device model: it says which tabs belong together, and code writes the proposal
          if (!prior && lastU?.manage && onApple) {
            const ts = flow.begin("Looking through your tabs", {
              kind: "plan",
              dots: true,
              done: `Looked through ${tabSnap.length} tabs`,
            });
            const r = await tidyTabs(lastU.content, signal);
            ts.done();
            direct = r.say;
            if (r.actions.length) {
              direct += "\n\n```tabs\n" + JSON.stringify({ actions: r.actions }) + "\n```";
            }
          }
          // Translating and proofreading on the on-device model: in parts, in order, as they're written
          const job = onApple && !lastU?.manage ? partsJob(lastU, pageOn ? page : null, convo, translating) : null;
          if (job?.over) {
            direct =
              job.kind === "translate"
                ? "That was all of it: the whole text is translated."
                : "That was all of it: the whole text is checked.";
          } else if (job) {
            const proof = job.kind === "proofread",
              listOnly = proof && job.page; // (a whole document: only its mistakes, not the document over again)
            const parts = job.text.length <= 1900 ? [job.text] : splitForReading(job.text, 1900),
              most = [6, 12, 20, 40][effort() - 1],
              what = job.page ? "the page" : "it";
            const from =
                (job.more || prior) && job.store.partly?.kind === job.kind && job.store.partly.lang === job.lang
                  ? job.store.partly.next
                  : 0,
              todo = parts.slice(from, from + most),
              changes = [];
            const ts = flow.begin(proof ? `Proofreading ${what}` : `Translating ${what} into ${job.lang}`, {
              kind: "refine",
              done: proof ? "Proofread it" : job.page ? `Translated the page into ${job.lang}` : "Translated it",
            });
            handled = true;
            translating = { ...job, of: lastU };
            if (acc && !/\n\s*$/.test(acc)) {
              acc += "\n\n";
            }
            for (const [i, part] of todo.entries()) {
              if (listOnly && todo.length > 1) {
                ts.set(`Proofreading the page (${i + 1}/${todo.length})`);
              }
              let out = "",
                seen = false;
              const at = acc.length,
                req = {
                  system: proof ? PROOF_SYSTEM : translateSystem(job.lang),
                  pageBlock: "",
                  messages: [{ role: "user", content: part }],
                  web: false,
                  quick: true,
                };
              try {
                for await (const ev of streamLLM(req, signal)) {
                  if (ev.t !== "text") {
                    continue;
                  }
                  out += ev.d;
                  if (out.length > Math.max(1200, part.length * 3)) {
                    break;
                  }
                  if (!listOnly && (seen ||= out.length > 160)) {
                    acc = acc.slice(0, at) + out.trimStart();
                    schedule();
                  } // (a refusal is short: it's looked at before anything is shown)
                }
                if (!out.trim()) {
                  out = await askOnce(req.system, part, signal, true, Math.max(1200, part.length * 3));
                }
              } catch (e) {
                if (signal.aborted) {
                  throw e;
                }
                if (e instanceof TypeError) {
                  afmOkAt = 0;
                  if (!i || !/^(?:ok|started)$/.test(await ensureAfm())) {
                    throw e;
                  }
                }
              } // (the model server has gone: the parts done so far stay, and "carry on" picks up from there)
              out = out.trim();
              const ok = out && !isRefusal(out);
              if (proof && ok) {
                changes.push(...wordChanges(part, out));
              }
              if (!listOnly) {
                acc =
                  acc.slice(0, at) +
                  (ok
                    ? out
                    : `*(This part couldn't be ${proof ? "checked" : "translated"}, so here it is as it was.)*\n\n${part}`) +
                  "\n\n";
                schedule();
              }
              job.store.partly = { kind: job.kind, lang: job.lang, next: from + i + 1, of: parts.length };
            }
            ts.done();
            if (proof) {
              const real = changes.filter(
                  ([a, b]) => !listOnly || (a.split(" ").length <= 8 && b.split(" ").length <= 10)
                ),
                line = ([a, b]) => `- ${a ? "“" + a + "”" : "(nothing)"} → ${b ? "“" + b + "”" : "(left out)"}`;
              acc += real.length
                ? `${listOnly ? `I found ${real.length} thing${real.length === 1 ? "" : "s"} to correct:` : "**Changes**"}\n\n${real.slice(0, 40).map(line).join("\n")}${real.length > 40 ? `\n- and ${real.length - 40} more` : ""}\n\n`
                : "I didn't find anything to correct.\n\n";
              schedule();
            }
            if (from + todo.length < parts.length) {
              acc += `---\n\nThat's the first ${Math.round(((from + todo.length) / parts.length) * 100)}%${job.page ? " of the page" : ""}. Say “carry on” for the next part.`;
            }
          }
          if (puzzle && !prior && !writing && whichGame(searchPage)?.id) {
            const askAll = [...new Set([lastU?.label, lastU?.content].filter(Boolean))].join(" ");
            const want = gameAsk(askAll);
            if (want.mode) {
              const st = flow.begin("Checking the NYT's puzzle data", {
                kind: "read",
                done: "Read the NYT's puzzle data",
              });
              const d = await nytPuzzle(searchPage, signal);
              if (d) {
                st.done();
              } else {
                st.drop();
              }
              if (d && want.mode === "answer") {
                direct = gameAnswer(d, want, askAll);
              }
              if (d && want.mode === "check") {
                direct = gameCheck(d, want, askAll);
              }
              if (d && direct && want.mode === "answer") {
                toldAnswers = direct.replace(/\*\*/g, "").replace(/\n+/g, " ").slice(0, 700);
              }
              if (d && want.mode === "hint") {
                const earlier = convo.filter(
                  (m) =>
                    m.role === "user" &&
                    m !== lastU &&
                    gameAsk([m.label, m.content].filter(Boolean).join(" ")).mode === "hint" &&
                    (!want.ref ||
                      (gameAsk(m.content || "").ref?.label === want.ref.label &&
                        gameAsk(m.content || "").ref?.dir === want.ref.dir))
                ).length;
                puzzleFacts = gameHint(d, want, earlier, searchPage);
              }
              if (!d && want.mode === "answer" && !canWeb && !(isNative() && autoSearch())) {
                direct = `I couldn't read the NYT's puzzle data just now${/^(?:mini|midi|daily)$/.test(whichGame(searchPage).id) ? " (crosswords need you to be signed in to NYT Games in this browser)" : ""}, and answers I work out myself are often wrong. Press the globe and ask again, and I'll look them up.`;
              }
            } else if (toldAnswers) {
              puzzleFacts = `The answers given earlier came from the NYT's own puzzle data and are certain: ${toldAnswers}`;
            }
          }
          // Memory: "remember…", "forget…" and "what do you remember about me?" are done in code; otherwise what it knows about you goes
          // with the answer, and the pages you spent time on are searched when the question is about something you saw before (or @Memory)
          memFacts = memPages = "";
          memSent = [];
          memFound = [];
          memJustSaved = null;
          let memHit = false;
          const memCmd =
            !prior && !direct && !handled && !lastU?.fromSkill && !lastU?.manage ? memCommand(askText) : null;
          if (memCmd) {
            lastU.memCmd = true;
            direct = await memDo(memCmd);
          } else if (!direct && !handled && useMemory()) {
            const mem = await memory.read(),
              sent = memFactsFor(mem, askText, onApple ? 600 : 4000);
            memFacts = sent.text;
            memSent = sent.list;
            if (!prior && (lastU?.memory || MEM_PAST.test(askText))) {
              const found = memSearch(mem, askText, onApple ? 4 : 8);
              memFound = found.pages;
              if (found.pages.length || lastU?.memory) {
                // (a question that only sounded like it was about the past, with nothing found: no step to show)
                const st = flow.begin("Searching your memory", {
                  kind: "read",
                  ico: "memory",
                  pill: "Searching your memory",
                });
                for (const p of found.pages.slice(0, 3)) {
                  st.chip({ url: p.url, label: shortName(p.title, 28) || hostOf(p.url) }).done();
                }
                st.done(
                  found.pages.length
                    ? `Found ${found.pages.length} page${found.pages.length === 1 ? "" : "s"} in your memory`
                    : "Nothing in your memory matched"
                );
                memPages = memPagesBlock(found, onApple ? 110 : 260);
                memHit = found.pages.length > 0;
              }
            }
          } else if (!prior && lastU?.memory && !memoryOn()) {
            block.insertBefore(
              h(
                "div",
                { className: "zia-ai-note" },
                h("span", { textContent: "Memory is off, so there was nothing to search. " }),
                h("button", { className: "zia-ai-linkbtn", textContent: "Turn it on", onclick: () => openMemory() })
              ),
              answerEl
            );
          }
          const wideLinks =
            !fromPage &&
            effort() >= 3 &&
            !rawIntent.urls.length &&
            !rawIntent.ord.length &&
            !!searchPage?.links?.length &&
            (intent.textWants ||
              (isLinkHub(searchPage) &&
                (ABOUT_PAGE.test(askText) ||
                  /\b(?:what'?s|anything|stories|articles|posts|headlines|news)\b/i.test(askText))));
          if (wideLinks) {
            intent.wants = intent.textWants = true;
          }
          const linkSearch = intent.wants;
          // the page has what's being asked about: it's answered from there, without a look through its links or notes on all of it first
          // (how you got to it is known too, see cameFrom)
          const here = !!(
            pageOn &&
            !wholePageTask(lastU) &&
            (back || (ASKS_ONLY_WHERE.test(askText) && cameFrom(src)) || answerIsHere(focusOf(lastU), page.text))
          );
          // (on a puzzle without the globe, the page's links are only opened when you ask for them outright)
          const skipRouter =
            !linkSearch && !canWeb && (here || pointing || fromPage || askText.trim().length < 6 || ABOUT_PAGE.test(askText));
          // "Research this album" with the web on: several searches at once (the reviews, the scores, the story behind it), then one page
          // per publication, so the answer weighs Pitchfork against the others instead of resting on whatever one search turned up.
          const album =
            !prior && canWeb && !direct && !handled && RESEARCH_ASK.test(askText) ? albumOf(searchPage) : null;
          const researchAlbum = async () => {
            const who = `${album.artist} ${album.album}`.trim(),
              cap = onApple ? 900 : 4500,
              n = onApple ? 5 : 8;
            const s1 = flow.begin(`Looking for what's been written about “${album.album}”`, {
              kind: "search",
              ico: "globe",
              pill: "Searching the web",
              done: `Searched for “${album.album}” in four ways`,
            });
            const found = await albumSearch(album, signal).catch((e) => {
              if (signal.aborted) {
                throw e;
              }
              return { results: [], failed: e.message };
            });
            const results = found.results.filter((r) => hostOf(r.url) !== hostOf(searchPage.url)); // the page you're on is already here
            if (found.failed) {
              // the search engines didn't answer: say so once, and answer from the page instead of trying the same thing again
              s1.drop();
              webDown = true;
              block.insertBefore(
                h("div", { className: "zia-ai-note", textContent: "Couldn't search the web: " + found.failed }),
                answerEl
              );
              return true;
            }
            if (results.length < 2) {
              s1.drop();
              return false;
            }
            s1.done();
            const s2 = flow.begin("Reading the reviews", { kind: "read", ico: "globe", pill: "Reading the reviews" });
            const chips = results.slice(0, n).map((r) => s2.chip({ url: r.url, label: hostOf(r.url) || r.title, web: "read" }));
            await readSources(
              results,
              signal,
              cap,
              `${who} album review score rating critics recorded produced influences`,
              chips,
              { first: n, keep: 40000 }
            );
            const used = results.filter((r) => r.evidence).slice(0, n);
            if (!used.length) {
              s2.drop();
              return false;
            }
            let report = "";
            if (onApple && REPORT_ASK.test(askText)) {
              s2.set(`Comparing ${used.length} sources`);
              report = await albumReport(album, used, searchPage, signal).catch((e) => {
                if (signal.aborted) {
                  throw e;
                }
                console.warn("[Zia] AI sidebar: album report", e);
                return "";
              });
            }
            if (onApple && !report && effort() >= 2) {
              await noteSources(
                used,
                `What this says about the album ${who}: the verdict and score, what it sounds like, what's good or bad about it, and how it was made`,
                signal,
                s2
              );
            }
            s2.done(`Read ${used.length} sources`);
            const found4 = webBlock(`reviews and background of ${who}`, used, cap);
            webCtx = {
              bare: found4,
              text:
                found4 +
                "\n\nSay what critics agree on and where they differ, naming the publication for each view, then what is known about how the album was made. Give each score with its own scale and never average or convert them.",
              sources: sourceTexts(used),
              many: onApple,
              album: true,
            };
            searchInfo = {
              query: found.queries.slice(0, 2).join(" · "),
              sources: used.map((r) => ({ title: r.title, url: r.url, snippet: previewLine(r) })),
            };
            cites = searchInfo.sources;
            if (report) {
              direct = report;
              webCtx.full = used
                .map(
                  (r, i) =>
                    `From ${pressName(r.url)} (${r.title}):\n${(r.whole || r.evidence || r.text || "").slice(0, 5000)}`
                )
                .join("\n\n");
            }
            return true;
          };
          const runFallback = async () => {
            if (skipRouter) {
              return;
            }
            const apple = provider() === "apple",
              noPage = full && (!searchPage || searchPage.none); // (a chat's later messages have an empty page rather than none)
            const cap = apple ? (effort() >= 2 ? 1100 : 780) : 3500;
            const pageLinks = [
              ...(searchPage?.links || []),
              ...trail.filter((l) => !(searchPage?.links || []).some((x) => sameUrl(x.url, l.url))),
            ];
            // a Notion page is named by its title (they're all on notion.so)
            const nameOf = (l) =>
              isNotionPage(l.url) ? (l.title || "Notion page").slice(0, 40) : hostOf(l.url) || l.title;
            try {
              let picks = [],
                query = "",
                alt = "",
                say = "";
              // 1) cheap local pass: explicit URLs, "the third source", a link named in the question, keyword overlap
              const budget = linkBudget();
              const local =
                pageLinks.length || intent.urls.length
                  ? pickLinks(pageLinks, askText, intent, wideLinks ? budget : Math.min(budget, apple ? 3 : 4))
                  : { picks: [], candidates: [], confident: false };
              // no globe and nothing on the page to follow: nothing to do (no extra model call either)
              if (!canWeb && !(intent.wants && local.picks.length && local.confident) && !local.candidates.length) {
                if (intent.textWants) {
                  block.insertBefore(
                    h("div", {
                      className: "zia-ai-note",
                      textContent:
                        "I couldn't find a matching link on this page. Press the globe to let me search the web.",
                    }),
                    answerEl
                  );
                }
                return;
              }
              if (wideLinks) {
                // no need for the model to choose: open most of them, the most relevant first
                picks = widePicks(pageLinks, askText, budget);
                const total = pageLinks.filter((l) => l.kind !== "nav").length;
                say = `Let me read ${picks.length === total ? "all " + total : picks.length + " of the " + total} links on this page.`;
                flow.note(`Chose ${picks.length} of ${total} links on this page`, { kind: "links" });
              } else if (intent.wants && local.picks.length && local.confident) {
                picks = local.picks;
                const why = local.picks[0].why;
                say =
                  picks.length > 1
                    ? "Let me open those links and see what they say."
                    : why === "url"
                      ? "Let me open that page and see what it says."
                      : "Let me open that link and see what it says.";
                flow.note(
                  why === "url"
                    ? "Using the link you gave"
                    : why === "ordinal"
                      ? "Found the link you meant"
                      : `Matched ${picks.length === 1 ? "a link" : picks.length + " links"} on this page`,
                  { kind: "links" }
                );
              } else {
                // 2) the model chooses from a short candidate list (or decides to search the web, or to do nothing).
                // With the globe on and no ask to follow links, the page's own links aren't offered: a link that merely shares a
                // word with the question (the "Wordle" link on the Wordle page) used to win over the search the user asked for.
                const offer = canWeb && !intent.wants ? [] : local.candidates;
                const step = flow.begin(
                  offer.length
                    ? `Looking through ${pageLinks.length} links on this page`
                    : intent.wants
                      ? "Deciding what to open"
                      : full
                        ? "Working out what to search for"
                        : "Deciding whether to look anything up",
                  { kind: "plan", dots: true, done: "Chose what to look at" }
                );
                const route = await planSearch(convo, searchPage, canWeb || intent.wants, signal, offer, canWeb);
                say = route.say;
                if (route.links.length) {
                  picks = route.links;
                  step.done(`Picked ${picks.length} link${picks.length > 1 ? "s" : ""}`);
                } else if (intent.wants && local.picks.length) {
                  picks = local.picks;
                  step.done(`Picked ${picks.length} link${picks.length > 1 ? "s" : ""}`);
                } else if (route.query && canWeb) {
                  query = route.query;
                  alt = route.alt || "";
                  if (full) {
                    step.drop(); // (the search itself is the next step, and names what it looks for)
                  } else {
                    step.done("Decided to search the web");
                  }
                } // only with the globe on
                else {
                  step.drop();
                }
              }
              // like a chat: say what the page does (or doesn't) tell them, and that you're looking further, BEFORE going off to look
              // (not in a chat with no page: there's nothing to tell of yet, and the steps above already say what's being searched)
              if (picks.length || (query && !full)) {
                lead = (say || (picks.length ? "Let me look into that link." : "Let me look that up.")).trim();
                await typeOut(lead);
                newPhase();
              }
              if (picks.length) {
                const step = flow.begin(
                  picks.length === 1 ? `Opening ${nameOf(picks[0])}` : `Opening ${picks.length} linked pages`,
                  { kind: "read", ico: "globe", pill: picks.length === 1 ? "Reading a link" : "Reading links" }
                );
                const chips = picks.map((l) => step.chip({ url: l.url, label: nameOf(l), web: "read" }));
                // with many pages, each gets its share of the window, so the last ones aren't simply cut off
                const many = picks.length > 4,
                  perLink = many
                    ? apple
                      ? Math.max(160, Math.floor(4800 / picks.length) - 100)
                      : Math.max(900, Math.floor(30000 / picks.length))
                    : cap;
                const results = await readLinkPages(picks, signal, {
                  cap: perLink,
                  many,
                  query: askText,
                  chips,
                  step,
                  notes: apple && effort() >= 2,
                });
                // Notion: a page opened here may list the subpage that has the answer (a project page and its "Hiring plan"). When one of
                // its links clearly matches the request, that one is opened too, up to two more hops, with no extra model call.
                const isRead = (u) =>
                  results.some((x) => sameUrl(x.url, u)) || (searchPage?.url && sameUrl(searchPage.url, u));
                for (let hop = 0; hop < 2 && !wideLinks; hop++) {
                  const onward = results
                    .filter((r) => r.links && !r.hopped)
                    .flatMap((r) => {
                      r.hopped = true;
                      return r.links.filter((l) => isNotionPage(l.url)).map((l) => ({ ...l, section: r.title }));
                    });
                  const next = rankLinks(
                    onward.filter((l) => !isRead(l.url)),
                    askText
                  )
                    .filter((l) => l.s >= 5)
                    .slice(0, 2);
                  if (!next.length) {
                    break;
                  }
                  step.set(
                    next.length === 1 ? `Going on to ${nameOf(next[0])}` : `Going on to ${next.length} more pages`
                  );
                  results.push(
                    ...(await readLinkPages(next, signal, {
                      cap: perLink,
                      many,
                      query: askText,
                      chips: next.map((l) => step.chip({ url: l.url, label: nameOf(l), web: "read" })),
                      step,
                      notes: apple && effort() >= 2,
                    }))
                  );
                }
                for (const r of results) {
                  for (const l of r.links || []) {
                    if (isNotionPage(l.url) && !trail.some((x) => sameUrl(x.url, l.url))) {
                      trail.push({ ...l, section: r.title });
                    }
                  }
                }
                trail = trail.slice(-200);
                const ok = results.filter((r) => !r.failed).length;
                step.done(
                  ok === results.length
                    ? ok === 1
                      ? `Read ${nameOf(results[0]) || "the page"}`
                      : `Read ${ok} linked pages`
                    : `Read ${ok} of ${results.length} linked pages`
                );
                const from = back ? "the page the user was on before this one" : searchPage?.title || "the current page";
                // both pages when the question is about the two of them
                onPageBefore = !!(back && ok && !/\b(?:this|both|compar\w+|differ\w*|same|than|versus|vs|agree\w*|match\w*)\b/i.test(askText));
                if (onPageBefore) {
                  tableNote = `The page the user came from is “${tidyTitle(back.title || "").slice(0, 90)}” (${hostOf(back.url)}), and what's quoted above is from that page. Say what it says about its own subject`;
                }
                if (ok || !canWeb) {
                  webCtx = {
                    text: webBlock("from " + from, results, perLink, true),
                    sources: sourceTexts(results),
                    many,
                  };
                  searchInfo = {
                    query: "Links from " + from,
                    sources: results.map((r) => ({ title: r.title, url: r.url, snippet: previewLine(r) })),
                  };
                  cites = searchInfo.sources;
                } else {
                  // none of the links would open (paywall, sign-in, app-only page) and the globe is on: search instead
                  const c = await composeQuery(convo, searchPage, signal).catch((e) => {
                    if (signal.aborted) {
                      throw e;
                    }
                    return null;
                  });
                  query = c?.query || fallbackQuery(askText, searchPage);
                  alt = c?.alt || "";
                }
              }
              if (query) {
                const s1 = flow.begin(`Searching the web for “${query}”`, {
                  kind: "search",
                  ico: "globe",
                  pill: "Searching the web",
                  done: `Searched for “${query}”`,
                });
                const found = await smartSearch(query, alt, signal, askText);
                const results = found.results;
                if (found.queries.length > 1) {
                  s1.set(`Searching the web for “${found.queries[0]}” and “${found.queries[1]}”`);
                }
                s1.done(
                  found.queries.length > 1 ? `Searched for “${found.queries[0]}” and “${found.queries[1]}”` : undefined
                );
                const s2 = flow.begin("Reading the top results", {
                  kind: "read",
                  ico: "globe",
                  pill: "Searching the web",
                });
                const chips = results.slice(0, 3).map((r) => s2.chip({ url: r.url, label: hostOf(r.url) || r.title, web: "read" }));
                // what was typed is what's searched for, slips and all. The search engine sees past "frace"; the results are read for "france"
                query = mendQuery(noPage ? pageWords(query) : query, results);
                const keeps = apple && noPage ? { keep: 60000 } : {};
                await readSources(results, signal, cap, query, chips, keeps);
                // do the pages read actually talk about what was asked? if not, read the next results, then try one more wording
                // Google's own answer box goes first as a source: for a quick fact it is often the whole answer
                const box = found.answer
                  ? {
                      title: "Google's answer box",
                      url: `https://www.google.com/search?q=${encodeURIComponent(found.queries[0])}`,
                      snippet: found.answer,
                      evidence: found.answer,
                      text: found.answer,
                      tried: true,
                      answerBox: true,
                    }
                  : null;
                if (box) {
                  results.unshift(box);
                }
                const thin = (c) => c.union < 0.7 || c.best < 0.5;
                let cov = evidenceCoverage(results, query);
                if (box && evidenceCoverage([box], query).union >= 0.6) {
                  cov = { union: 1, best: 1 };
                } // the box covers it: no need to read more
                if (thin(cov)) {
                  s2.set("Those pages don't cover it, reading more");
                  const more = results.filter((r) => !r.tried).slice(0, 3);
                  if (more.length) {
                    await readSources(more, signal, cap, query, null, keeps);
                  }
                  cov = evidenceCoverage(results, query);
                  if (thin(cov)) {
                    const q3 = fallbackQuery(askText, searchPage);
                    if (q3 && !found.queries.some((x) => sameQuery(x, q3))) {
                      try {
                        s2.set(`Trying another search: “${q3}”`);
                        const again = await smartSearch(q3, "", signal, askText);
                        const have = new Set(results.map((r) => normUrl(r.url)));
                        const fresh = again.results.filter((r) => !have.has(normUrl(r.url))).slice(0, 3);
                        if (fresh.length) {
                          await readSources(fresh, signal, cap, q3 + " " + query, null, keeps);
                          results.push(...fresh);
                          found.queries.push(q3);
                        }
                      } catch (e) {
                        if (signal.aborted) {
                          throw e;
                        }
                      }
                    }
                  }
                }
                // Nothing about it anywhere: the small model, given those pages all the same, tells you what they don't say ("the capital
                // of France is not mentioned in the results") when it knows the answer. In a chat with no page it answers without them
                if (apple && noPage && thin(cov)) {
                  s2.done("Found nothing useful");
                  foundNothing = true;
                  return;
                }
                let used = chooseSources(results, query, askText, apple ? 3 : 5);
                if (box && !used.includes(box)) {
                  used = [box, ...used].slice(0, apple ? 3 : 5);
                }
                if (apple && noPage) {
                  // ("who is the prime minister": the line that names them says incumbent or current, not who)
                  const who = /^\s*who(?:'s|’s|s| is| are)\b/i.test(askText) ? " current currently incumbent" : "";
                  used.forEach((r) => sharpen(r, query + who, 800));
                }
                // (short of that, a page that shares some of the words is about something else, and the small model can't tell: asked how a
                // hash map works, it told of Waze's map editor)
                const whole = (r) => r === box || evidenceCoverage([r], query).best >= 0.99;
                // (a short question in a chat, with a page that has all of it: that page's own words go to the model. Notes on three pages
                // took the small model a quarter of a minute, and brought in figures nobody asked for)
                // (nor is a request for things to choose from a fact: and notes on the results would leave out the names)
                const things = noPage && (wantsThings(askText) || isFoodAsk(askText) || !!leansOn(lastU));
                plainFact = noPage && !things && askText.split(/\s+/).length <= 14 && cov.best >= 0.99;
                if (apple && plainFact && used.some(whole)) {
                  used = used.filter(whole);
                }
                if (apple && effort() >= 2 && !plainFact && !things) {
                  // ("how many people live there" says nothing on its own: the query names the place)
                  await noteSources(used, full && !sameQuery(askText, query) ? `${askText} (${query})` : askText, signal, s2);
                }
                s2.done(`Read ${used.filter((r) => r.evidence).length} results`);
                webCtx = { text: webBlock(found.queries.join('" and "'), used, cap, false, noPage), sources: sourceTexts(used) };
                searchInfo = {
                  query: found.queries.join(" · "),
                  sources: used.map((r) => ({ title: r.title, url: r.url, snippet: previewLine(r) })),
                };
                cites = searchInfo.sources;
              }
            } catch (e) {
              if (signal.aborted) {
                throw e;
              }
              flow.active?.fail?.();
              webDown = true;
              block.insertBefore(
                h("div", { className: "zia-ai-note", textContent: "Couldn't search the web: " + e.message }),
                answerEl
              );
            }
          };
          // (working out the figures below may settle the answer by itself: then direct is set there)
          const working = !direct && !handled && !prior,
            question = lastU?.content || pref("prompt", DEFAULT_PROMPT);
          const others = working ? attachedTo(lastU).filter(hasText) : [];
          // (a sum and nothing else, in a chat: the small model has the result, and still read 17% out as seventy-seven)
          if (working && full && isSum(askText)) {
            direct = `${calcHints(askText).replace(/ = ([^;]+)/g, " = **$1**")}`;
          }
          if (working && !direct && !puzzle) {
            // sums and averages from a table on the page or in an attached sheet, done in code
            const before = [...convo]
              .slice(0, convo.lastIndexOf(lastU))
              .reverse()
              .find((m) => m.role === "user");
            let sums = null;
            if (!writing) {
              for (const t of [pageOn ? page.text : "", ...others.map((r) => r.text)]) {
                if (t && (sums = await tableFacts(askText, t, signal, before?.label || before?.content || ""))) {
                  break;
                }
              }
            }
            if (sums) {
              tableNote = sums.fact;
              if (onApple && !canWeb && sums.say) {
                direct = sums.say;
              }
            } else if (!writing && pageOn && !others.length) {
              tableNote = listFacts(askText, page.text);
            }
            // a recipe converted or scaled, when that's all that was asked
            if (onApple && pageOn && kind === "recipe" && !direct) {
              direct = recipeDone(question, page.text);
            }
            // products, albums, jobs… side by side: a table from each site's own data comes first, then what to make of it
            if (others.length && COMPARE_ASK.test(askText)) {
              const all = [...(pageOn ? [page] : []), ...others.map((r) => ({ title: r.label, text: r.text }))],
                cmp = compareTable(all);
              if (cmp && onApple && !canWeb && !direct) {
                direct = pickOne(askText, cmp);
              } // "which one is lightest?"
              if (cmp && !direct) {
                // shown once; after that ("which one is lightest?") the facts are enough
                const again =
                  convo.some((m) => m.role === "assistant" && m.content.includes(cmp.table)) &&
                  !/\b(?:compare|comparison|table|side by side)\b/i.test(askText);
                const wins = cmp.best.length
                  ? "\n\n" + cmp.best.map((b) => b.replace(/^([^:]+): /, "**$1:** ")).join(" · ")
                  : "";
                compareNote = cmp.table + (cmp.best.length ? `\n${cmp.best.join(". ")}.` : "");
                if (!again) {
                  preface = cmp.table + wins + "\n\n";
                }
                if (
                  !again &&
                  onApple &&
                  /\bcompare|comparison|\bvs\.?\b|versus|which (?:one |is |of )|better|best\b/i.test(askText)
                ) {
                  verdict = {
                    system:
                      VERDICT_SYSTEM + (pref("language", "").trim() ? ` Write in ${pref("language", "").trim()}.` : ""),
                    pageBlock: "",
                    web: false,
                    messages: [
                      {
                        role: "user",
                        content: `The table:\n${cmp.table}\n\n${cmp.best.length ? "Worked out exactly: " + cmp.best.join(". ") + ".\n\n" : ""}${all
                          .slice(0, 5)
                          .map(
                            (p, i) =>
                              `From the page about ${cmp.names[i] || p.title}:\n${fitPage(bodyText(p.text), Math.floor(4200 / Math.min(5, all.length)), "reviews reviewers say good bad comfortable sound quality best weak strong")}`
                          )
                          .join("\n\n")}\n\nThe user asks: ${question.slice(0, 300)}`,
                      },
                    ],
                    evidence: { base: all.map((p) => p.text).join("\n"), sources: [] },
                  };
                }
              }
            }
          }
          // the globe (web + links) or, without it, the links on the loaded page; the built-in search tool of Gemini/Claude only ever runs with the globe
          // (found in your memory, and the globe is off: the page's own links aren't what you meant)
          // (nor is there anything on the web about what you read last week, or what your dog is called: it's in your memory)
          const asked = new Set(ftokens(askText));
          aboutYou =
            (!lastU?.fromSkill &&
              MEM_MINE.test(askText) &&
              (MEM_ONLY_YOU.test(askText) || memSent.some((f) => ftokens(f.text).some((w) => asked.has(w) && !MEM_VERBS.has(w)))));
          const wantsSearch =
            !prior &&
            !shownPics &&
            !aboutYou &&
            !(full && memHit) &&
            !direct &&
            !handled &&
            !(album && (await researchAlbum())) &&
            !/^The hint to give/.test(puzzleFacts) &&
            (canWeb || linkSearch || (!lastU?.fromSkill && !memHit && !!searchPage?.links?.length));
          // (on a Notion page every model may go on to its subpages: Gemini and Claude can't open a Notion page themselves)
          if (
            wantsSearch &&
            (linkSearch ||
              !isNative() ||
              (kind === "notion" && !canWeb) ||
              (canWeb && (ownSearch() || searchBroken.has(provider()))))
          ) {
            await runFallback();
          }
          // Gemini/Claude run their own search tool, so first write the query from the whole conversation and hand it over
          let queryHint = "";
          if (
            wantsSearch &&
            canWeb &&
            !linkSearch &&
            isNative() &&
            !ownSearch() &&
            !searchBroken.has(provider()) &&
            (convo.length > 1 || searchPage?.title)
          ) {
            const qs = flow.begin("Writing a search query from the conversation", {
              kind: "plan",
              dots: true,
              done: "Wrote a search query",
            });
            try {
              const c = await composeQuery(convo, searchPage, signal);
              if (c) {
                queryHint = c.query;
                qs.done(`Search query: “${c.query}”`);
              } else {
                qs.drop();
              }
            } catch (e) {
              if (signal.aborted) {
                throw e;
              }
              qs.drop();
            }
          }
          // On the small on-device model, a page too long for its window is read in parts: each part gets its own short request for
          // notes that matter to the question (three at a time), and the answer is written from the notes, instead of from whichever
          // passages fit. High and Max always do it for a long page; Medium when the page is well over what fits (four parts at most);
          // and any effort does it after AFM Server gave up on a request that held the page itself.
          // A follow-up gets the passages about it plus the notes kept from the first read; High and Max also read the parts about it again.
          let deep = null;
          // A long answer written in parts reads the page as it goes: each part gets the passages about it
          const wants = longAsk(lastU, { page: pageOn ? page.text : "", kind }),
            inParts = onApple && working && !direct && !verdict && !aboutYou && !album ? wants.parts : 0;
          const toRead = pageOn && page.text ? (kind === "album" ? voiceOf(page.text, question) : page.text) : "";
          const canDeep = () =>
            onApple &&
            working &&
            !direct &&
            !inParts &&
            !shownPics &&
            pageOn &&
            lastU?.pageContext !== false &&
            !puzzle &&
            !writing &&
            // the passages themselves, word for word, beat notes on them (Max read a whole article, half a minute, to give one date from it)
            !(here && (effort() < 4 || !wants.big)) &&
            !(wholePageTask(lastU) && isListPage(toRead)) &&
            toRead.length > chunkSize() * 1.3;
          const readInParts = async (most) => {
            const ds = flow.begin("Reading the whole page in parts", {
              kind: "read",
              done: most ? "Read the parts about it" : "Read the whole page",
            });
            try {
              deep =
                (await deepRead(
                  most ? focusOf(lastU) : question,
                  toRead,
                  signal,
                  (i, n) => ds.set(`Reading the page in parts (${i}/${n})`),
                  most
                )) || null;
            } catch (e) {
              if (signal.aborted) {
                throw e;
              }
              deep = null;
            }
            if (deep && !most) {
              page.notes = { q: question, text: deep };
            }
            ds.done();
          };
          // fine print: the clauses that matter, found in the whole document by code
          if (canDeep() && kind === "terms" && (wholePageTask(lastU) || FINE_ASK.test(askText))) {
            deep = finePrint(page.text) || null;
          }
          if (canDeep() && !deep && !others.length) {
            if (lastU === firstU) {
              if (effort() >= 3 || (effort() === 2 && toRead.length > chunkSize() * 2.2)) {
                await readInParts();
              }
            } else if (effort() >= 3) {
              await readInParts(4);
            }
          }
          // Tabs and files too long for their share of the room are read in full first (Medium and up), so nothing depends on a lucky cut
          if (onApple && !direct && effort() >= 2 && others.length && !writing && !(compareNote && effort() < 3)) {
            const fair = 8000 / (others.length + (pageOn ? 1 : 0)),
              long = others.filter((r) => r.text.length > Math.max(2600, fair * 1.5) && r.notes?.q !== question);
            if (long.length) {
              const ns = flow.begin(
                long.length === 1 ? `Reading “${shortName(long[0].label, 36)}”` : `Reading ${long.length} attachments`,
                {
                  kind: "read",
                  ico: "clip",
                  done: long.length === 1 ? "Read the attachment" : `Read ${long.length} attachments`,
                }
              );
              for (const r of long) {
                const text =
                  effort() >= 3
                    ? await deepRead(question, r.text, signal, null, effort() >= 4 ? 5 : 3)
                    : await askOnce(
                        NOTES_SYSTEM,
                        `Request: ${question.slice(0, 300)}\n\nExcerpt from “${r.label}”:\n${fitPage(r.text, 6000, wholePageTask(lastU) ? "" : focusOf(lastU))}`,
                        signal,
                        true,
                        1000
                      ).catch((e) => {
                        if (signal.aborted) {
                          throw e;
                        }
                        return "";
                      });
                if (text.trim() && !/^\s*NONE\b/i.test(text)) {
                  r.notes = { q: question, text: text.replace(/\s+/g, " ").trim().slice(0, 900) };
                }
              }
              ns.done();
            }
          }
          if (preface) {
            acc += preface;
            schedule();
          } // the table first, then what the model makes of it
          const setStatus = (t) =>
            flow.begin(t, {
              kind: "refine",
              done: /^Draft/.test(t)
                ? "Drafted an answer"
                : /^Correct/.test(t)
                  ? "Corrected the answer"
                  : "Checked the facts",
            });
          let evidenceNow = null; // what this answer can be checked against (small model only)
          let soft = false,
            plain = false,
            tight = false; // retries: after a safety refusal (leaner request), after a tool call instead of text, after AFM Server gave up (shorter request)
          // take back text that was already shown (a refusal that is about to be retried)
          const unsay = (at) => {
            clearTimeout(paintTimer);
            paintTimer = null;
            acc = acc.slice(0, at);
            if (acc.length > segStart) {
              renderMd(answerEl, view(acc.slice(segStart)), seek, Infinity, cites);
            } else {
              answerEl.replaceChildren();
              answerStarted = false;
            }
            shown = acc.length;
          };
          if (direct) {
            // known exactly: revealed a line at a time, with no model involved
            for (const line of direct.split(/(?<=\n)/)) {
              if (line.startsWith("```tabs")) {
                acc += direct.slice(direct.indexOf("```tabs"));
                break;
              } // becomes the Apply card, never shown as text
              if (signal.aborted) {
                throw Object.assign(new Error("Aborted"), { name: "AbortError" });
              }
              acc += line;
              schedule();
              await sleep(22);
            }
          }
          // A long answer, planned and then written a part at a time (17b-long-answers.js). False when it came to nothing: then it's
          // written in one go, below.
          const writeInParts = async () => {
            const start = acc.length;
            const ps = flow.begin("Planning the answer", { kind: "plan", dots: true, done: "Planned the answer" });
            let heads = [];
            try {
              const r = buildRequest(false, webCtx, deep, lead, "", false, false, { kind: "plan", n: inParts });
              heads = planHeads(await askOnce(r.system, r.messages[0].content, signal, true, 700), inParts);
            } catch (e) {
              if (signal.aborted) {
                throw e;
              }
            }
            ps.done();
            if (heads.length < 3) {
              return false;
            }
            let written = 0;
            const write = async (part) => {
              const before = acc.slice(start),
                at = acc.length,
                top = part.title ? `\n\n### ${part.title}\n` : "";
              // (a second try, when the safety filter or the window was in the way: the same with less around it)
              for (const again of [false, true]) {
                const req = buildRequest(false, webCtx, deep, lead, "", again, again, part);
                let out = "";
                try {
                  for await (const ev of streamLLM(req, signal)) {
                    if (ev.t !== "text") {
                      continue;
                    }
                    out += ev.d;
                    const round = loopStart(out);
                    if (round >= 0) {
                      out = out.slice(0, round);
                    }
                    // (a refusal is short: nothing is shown until it can't be one)
                    if (out.length > 160) {
                      acc = acc.slice(0, at) + top + out.trimStart();
                      schedule();
                    }
                    if (round >= 0 || out.length > PART_MOST) {
                      break;
                    }
                  }
                } catch (e) {
                  if (signal.aborted || e instanceof TypeError) {
                    throw e;
                  }
                  out = toLastSentence(out);
                }
                // (it writes the heading as well now and then)
                out = out.trim().replace(/^(?:#{1,4} [^\n]*|\*\*[^*\n]{2,80}\*\*:?)\n+/, "");
                if (part.title && out.toLowerCase().startsWith(part.title.toLowerCase() + ".")) {
                  out = out.slice(part.title.length + 1).trimStart();
                }
                const own = withoutRepeats(toLastSentence(out), before);
                if (out.length > 200 && own.length < 200) {
                  unsay(at);
                  return false;
                } // the parts before it have said all of this
                out = own;
                if (out.length < 40 || isRefusal(out)) {
                  unsay(at);
                  continue;
                }
                if (effort() >= 3 && req.evidence && !noCheck && groundAnswer(out, req.evidence).unsupported.length) {
                  out = (await checkAndFix(req, out, signal, setStatus, true)) || out;
                  if (flow.active?.state === "active") {
                    flow.active.done();
                  }
                }
                if (acc.slice(at) !== top + out) {
                  acc = acc.slice(0, at) + top + out;
                  unsay(acc.length);
                }
                evidenceNow = req.evidence || evidenceNow;
                return true;
              }
              return false;
            };
            const opened = await write({ kind: "open" });
            for (const title of heads) {
              written += await write({ kind: "part", title, heads });
              // the filter objects to the subject itself: no use asking three more times
              if (!opened && !written) {
                break;
              }
            }
            if (written < 2) {
              unsay(start);
              return false;
            }
            return true;
          };
          if (inParts && !handled) {
            handled = await writeInParts();
          }
          let revived = false,
            sightless = "", // what it said before it was shown the page
            blind = false; // it wouldn't take the picture
          const mayLook = pageOn && !lastU?.pageSkipped && lastU?.pageContext !== false && !prior && !direct && !handled && !puzzle && !writing && !picsNote;
          if (mayLook && !webCtx && needsEyes(askText, page)) {
            await lookAtPage(flow);
          }
          for (let attempt = 0; !direct && !handled; attempt++) {
            const at = acc.length; // where this attempt's text starts
            try {
              let reqNow =
                verdict && !soft && !tight && !webCtx
                  ? verdict
                  : buildRequest(!!prior, webCtx, deep, lead, queryHint, soft, tight);
              if (plain) {
                reqNow = {
                  ...reqNow,
                  messages: reqNow.messages.map((m, i, all) =>
                    i === all.length - 1 && typeof m.content === "string"
                      ? { ...m, content: m.content + PLAIN_TEXT_NUDGE }
                      : m
                  ),
                };
              }
              evidenceNow = reqNow.evidence || null;
              if (reqNow.web && reqNow.forceWeb) {
                flow.begin("Searching the web", { kind: "search", ico: "globe", done: "Searched the web" });
              } else if (soft || tight) {
                flow.begin("Trying again", { kind: "misc", quiet: true });
              } else {
                flow.wait();
              }
              let calledTool = false,
                looked = at; // how far the answer has been checked for going round in circles
              cut = "";
              for await (const ev of streamLLM(reqNow, signal)) {
                if (ev.t === "tool") {
                  calledTool = true;
                  continue;
                } // the placeholder tool: never run, never shown
                if (ev.t === "think") {
                  onThink(ev.d);
                  continue;
                }
                if (ev.t === "status") {
                  const isSearch = /search/i.test(ev.d);
                  if (answerStarted && isSearch) {
                    newPhase();
                  } // the model already said something, then went to search
                  if (answerStarted) {
                    flow.note(ev.d, { kind: "misc" });
                  } else {
                    flow.begin(
                      ev.d,
                      isSearch
                        ? { kind: "search", ico: "globe", pill: "Searching the web", done: "Searched the web" }
                        : { kind: "misc" }
                    );
                  }
                  continue;
                }
                if (ev.t === "end") {
                  cut = ev.d;
                  continue;
                }
                if (ev.t === "query") {
                  qset.add(ev.d);
                  const a = flow.active;
                  if (a && a.kind === "search" && a.state === "active" && !answerStarted) {
                    a.set(`Searching “${ev.d}”`);
                    a.doneText = `Searched “${ev.d}”`;
                  } else {
                    flow.note(`Searched “${ev.d}”`, { kind: "search" });
                  }
                  continue;
                }
                if (ev.t === "sources") {
                  for (const s of ev.d) {
                    srcMap.set(s.url, s);
                  }
                  const st = [...flow.steps].reverse().find((s) => s.kind === "search");
                  if (st && !st.chipped) {
                    st.chipped = true;
                    for (const s of ev.d.slice(0, 4)) {
                      const redirect = /vertexaisearch|googleusercontent/.test(hostOf(s.url));
                      st.chip({
                        web: "named",
                        url: s.url,
                        label: (redirect ? s.title : hostOf(s.url)) || hostOf(s.url) || "source",
                        icon: redirect
                          ? /^[\w.-]+\.[a-z]{2,}$/i.test(s.title || "")
                            ? "page-icon:https://" + s.title
                            : ""
                          : "",
                      }).done();
                    }
                  }
                  continue;
                }
                endThink();
                if (prior?.cut && acc === prior.content && /^[\p{L}\p{N}"“(*]/u.test(ev.d)) {
                  acc += " ";
                } // carried on after a whole word
                acc = acc.length > 20 && ev.d.startsWith(acc) ? ev.d : acc + ev.d; // tolerate cumulative streams
                if (provider() === "apple" && !writing && acc.length - looked > 240) {
                  looked = acc.length;
                  const round = loopStart(acc.slice(at));
                  if (round >= 0) {
                    acc = acc.slice(0, at + round).trimEnd();
                    unsay(acc.length);
                    break;
                  }
                }
                if (!flaggedWeb && acc.includes("[[")) {
                  flaggedWeb = /\[\[\s*suggest-web\s*\]\]/i.test(acc);
                }
                schedule();
              }
              const said = acc.slice(at).trim();
              if (cut === "none" || (!cut && provider() === "apple")) {
                cut = looksCut(said, cut === "none" ? 80 : 400) ? (cut === "none" ? "dropped" : "length") : "";
              }
              // It couldn't find the answer in the text of the page: it's asked once more with a picture of it
              if (mayLook && !webCtx && !sightless && !shotNow() && cameUpEmpty(askText, said) && (await lookAtPage(flow))) {
                sightless = said;
                flaggedWeb = false;
                unsay(at);
                continue;
              }
              if (provider() === "apple" && !prior) {
                // it called the placeholder tool instead of writing: ask once more, for plain text
                if (!said && calledTool && !plain) {
                  plain = true;
                  continue;
                }
                // Apple's safety filter refused: try once more with a leaner, neutral request
                if (!soft && isRefusal(said)) {
                  unsay(at);
                  soft = true;
                  continue;
                }
                // High and Max: what you just watched stream is the draft; check it, and replace it only if something was wrong
                // (not when there's nothing to check against, nor for writing and explaining: a draft, an analogy or a flashcard isn't
                // meant to be in the page, and the checker used to strip them out)
                if (effort() >= 3 && said && !isRefusal(said) && reqNow.evidence && reqNow !== verdict && !noCheck && !reqNow.open) {
                  clearTimeout(paintTimer);
                  paintTimer = null;
                  if (acc.length > shown) {
                    paint();
                  }
                  // ("the prime minister is the prime minister": the pages didn't have it, and that's what to say)
                  const asked = new Set(qterms(askText).map(wordStem));
                  const empty =
                    plainFact &&
                    /^\s*(?:who|what|when|where|which)\b/i.test(askText) &&
                    !/\d/.test(said.replace(/\[[\d, ]+\]/g, "")) &&
                    qterms(said.replace(/\[[\d, ]+\]/g, "")).every((w) => asked.has(wordStem(w)));
                  // (nor is a name that's in none of what it was given: "the prime minister is Liz Truss", from its own old knowledge)
                  const given = `${reqNow.messages[0].content}`.toLowerCase();
                  const invented =
                    plainFact &&
                    /^\s*(?:and\s+)?who\b/i.test(askText) &&
                    [...said.matchAll(/(?<=\S\s+)\p{Lu}[\p{L}'’-]+/gu)].some((m) => !given.includes(m[0].replace(/['’]s$/, "").toLowerCase()));
                  const fixed = empty || invented ? "I couldn't find that in the pages I read." : await checkAndFix(
                    reqNow,
                    said,
                    signal,
                    setStatus,
                    // (in a chat with no page an answer is only checked in code, for names and figures that aren't in the sources: a second
                    // look by the small model took longer than the answer, "corrected" right ones as often as wrong, and what it
                    // wrote instead was about the sources)
                    JUDGING.test(askText) || plainFact || !!reqNow.evidence.noPage
                  );
                  if (flow.active?.state === "active") {
                    flow.active.done();
                  }
                  if (fixed && fixed !== said) {
                    cut = "";
                    acc = acc.slice(0, at) + fixed;
                    renderMd(answerEl, view(acc.slice(segStart)), seek, Infinity, cites);
                    shown = acc.length;
                  }
                }
              }
              break;
            } catch (e) {
              // the picture may be what it couldn't take: what it said without one stands, or it's asked without
              if (shotNow() && mayLook && !signal.aborted && e.name !== "AbortError" && !(e instanceof TypeError) && !isGuardrailError(e) && ![401, 403, 429].includes(responseStatus(e)) && !blind) {
                dropShot();
                blind = true;
                unsay(at);
                if (sightless) {
                  acc = acc.slice(0, at) + sightless;
                  cut = "";
                  break;
                }
                continue;
              }
              // the built-in search tool was refused before any answer: remember it and search from the browser instead
              if (e.webUnavailable && attempt === 0 && !acc && !prior && canWeb) {
                searchBroken.add(provider());
                await runFallback();
                continue;
              }
              // automatic search was refused (plan, region, model): answer without it, and don't offer that tool again
              if (e.webUnavailable && attempt === 0 && !acc && !prior) {
                searchBroken.add(provider());
                continue;
              }
              if (
                provider() === "apple" &&
                !soft &&
                !signal.aborted &&
                e.name !== "AbortError" &&
                isGuardrailError(e)
              ) {
                unsay(at);
                soft = true;
                continue;
              }
              // the local server went away since it was last checked (it was quit, or the Mac slept): start it again and ask once more
              if (provider() === "apple" && e instanceof TypeError && !revived && !signal.aborted) {
                revived = true;
                afmOkAt = 0;
                unsay(at);
                if (/^(?:ok|started)$/.test(await ensureAfm())) {
                  continue;
                }
              }
              if (activeModel().pcc && e instanceof TypeError && !revived && !signal.aborted) {
                revived = true;
                unsay(at);
                if (/^(?:ok|started)$/.test((await ensurePcc()).state)) {
                  continue;
                }
              } // (its window was closed, or it had just closed itself)
              if (e.afmStandIn && !tight && !signal.aborted) {
                // AFM Server gave up: once more, shorter, and from notes on the page if it's long
                unsay(at);
                tight = true;
                if (!deep && canDeep()) {
                  await readInParts(lastU === firstU ? undefined : 4);
                }
                continue;
              }
              // it failed part of the way through: what's there is kept, and can be carried on with
              if (!signal.aborted && e.name !== "AbortError" && (prior || acc.slice(at).trim().length > 200)) {
                cut = TOO_LONG.test(String(e.message || "")) ? "length" : "dropped";
                problem = e;
                break;
              }
              throw e;
            }
          }
          if (cut) {
            acc = toLastSentence(acc);
          }
          if (!acc.trim() && !signal.aborted) {
            throw new Error(
              cut === "length"
                ? `${activeModel().name} ran out of room before it wrote anything.`
                : `${activeModel().name} stopped without writing anything.`
            );
          }
          clearTimeout(paintTimer);
          paintTimer = null;
          endThink();
          acc = acc.replace(WEB_MARK, "").replace(/\s+$/, ""); // the model's search flag has been noted; it's not part of the answer
          if (plainChat && !prior && evidenceNow?.noPage && webCtx && !(askedNow?.refs || []).length && acc.length > segStart) {
            acc = acc.slice(0, segStart) + tidyAnswer(acc.slice(segStart));
          }
          if (evidenceNow && !evidenceNow.own && effort() >= 2 && !prior && acc.length > segStart) {
            // figures, dates and quotes must be in the sources; citations are checked
            const seg = acc.slice(segStart),
              g = groundAnswer(seg, evidenceNow);
            if (g.text !== seg) {
              acc = acc.slice(0, segStart) + g.text;
            }
          }
          paint();
          const lastSeg = view(clean(acc.slice(segStart)));
          acc = acc.slice(0, segStart) + lastSeg;
          finalRender(lastSeg);
          if (segStart && !lastSeg.trim()) {
            answerEl.remove();
          }
        }
      } catch (e) {
        clearTimeout(paintTimer);
        paintTimer = null;
        endThink();
        if (e.name === "AbortError") {
          if (stopped) {
            if (acc) {
              const seg = view(acc.slice(segStart));
              acc = acc.slice(0, segStart) + seg;
              finalRender(seg);
            }
          } else if (my === gen) {
            failed = true;
            block.append(
              h("p", { className: "zia-ai-error", textContent: "That took too long and was cancelled. Try again." }),
              switchOffer(block, "failed")
            );
          }
        } else {
          failed = true;
          const unreachable = e instanceof TypeError;
          if (unreachable && provider() === "apple") {
            afmOkAt = 0;
          } // check it again next time instead of trusting the last check
          if (!e.setup) {
            block.append(
              h("p", {
                className: "zia-ai-error",
                textContent: unreachable
                  ? activeModel().pcc
                    ? `Lost touch with ${activeModel().name}. Was its Terminal window closed? Try again to start it.`
                    : `Couldn't reach ${activeModel().name} at ${baseUrl()}. Is it running?`
                  : `Couldn't answer: ${userFacingError(e)}`,
              })
            );
          }
          const lastU = [...convo].reverse().find((m) => m.role === "user");
          const errRow = h(
            "div",
            { className: "zia-ai-actions" },
            h("button", {
              className: "zia-ai-mini",
              textContent: "Retry",
              onclick: () => {
                if (busy) {
                  return;
                }
                block.remove();
                generate();
              },
            })
          );
          if (responseStatus(e) === 429 && provider() === "gemini") {
            errRow.append(
              h("button", {
                className: "zia-ai-mini",
                textContent: "Check Gemini limits",
                onclick: () => openLink(GEMINI_USAGE_URL),
              })
            );
          }
          if (lastU?.refs?.length && !e.setup) {
            errRow.append(
              h("button", {
                className: "zia-ai-mini",
                textContent: "Retry without attachments",
                onclick: () => {
                  if (busy) {
                    return;
                  }
                  lastU.refs = [];
                  block.remove();
                  generate();
                },
              })
            );
          }
          block.append(errRow);
          // (setting Apple Intelligence up has its own note, with what to do)
          if (!e.setup || otherModels().length) {
            block.append(switchOffer(block, "failed"));
          }
          if (unreachable && !acc && page?.text && convo.length === 1) {
            const fb = h("div");
            renderMd(fb, extractive(page.text), seek);
            block.append(fb);
          }
        }
      }
      flow.end(failed ? "failed" : stopped ? "stopped" : "done");
      generating = false;
      if (closed || my !== gen) {
        return;
      }
      if (acc && !failed) {
        let entry = prior;
        if (prior) {
          prior.content = acc;
          prior.partial = stopped || !!cut;
          prior.cut = !!cut;
        } else {
          entry = { role: "assistant", content: acc, partial: stopped || !!cut, cut: !!cut };
          const u = [...convo].reverse().find((m) => m.role === "user");
          if ((isWriting(u) || u?.formats?.includes("email")) && !partsJob(u, page, convo)?.page) {
            entry.writing = true;
          } // gets an Insert button
          convo.push(entry);
        }
        const sources = searchInfo ? searchInfo.sources : [...srcMap.values()];
        const queries = searchInfo ? [searchInfo.query] : [...qset];
        if (sources.length) {
          entry.sources = sources;
          entry.numbered = !!searchInfo;
        }
        if (queries.length) {
          entry.queries = queries;
        }
        if (shownPics) {
          entry.pics = shownPics;
          entry.picsTop = true;
        }
        if (webCtx) {
          entry.webText = (webCtx.full || webCtx.bare || webCtx.text).slice(0, 24000);
        } // kept in memory so Resume doesn't search again, and for questions about what was found
        // what Memory brought to this answer: the facts it drew on and the pages it found (kept with the chat, so the notice stays)
        if (!prior) {
          const askedNow = [...convo].reverse().find((m) => m.role === "user");
          const facts = memFactsUsed(memSent, askedNow?.label || askedNow?.content || "", acc).map((f) => ({
            id: f.id,
            text: f.text,
          }));
          const pages = memFound.slice(0, 6).map((p) => ({ url: p.url, title: p.title }));
          if (facts.length || pages.length || memJustSaved?.length) {
            entry.memUsed = { facts, pages, saved: memJustSaved || [] };
          }
        }
        blockEntry.set(block, entry);
      }
      block.classList.remove("zia-ai-streaming");
      if (acc && !failed) {
        const srow = sourcesRow(blockEntry.get(block));
        if (srow) {
          block.append(srow);
        }
        const mu = blockEntry.get(block)?.memUsed;
        if (mu) {
          block.append(memNotice(block, mu));
        }
        block.append(actionsRow(block, stopped || !!cut));
        // pictures that fit the answer come in under it, a moment later
        const asker = [...convo].reverse().find((m) => m.role === "user"),
          told = blockEntry.get(block);
        if (!stopped && !cut && !prior && !shownPics && !told.memUsed?.pages?.length && (asker?.web || searchesAlone())) {
          fittingPictures(asker, told.content)
            .then((pics) => {
              if (closed || !pics.length || !block.isConnected || blockEntry.get(block) !== told) {
                return;
              }
              told.pics = keptPictures(pics);
              showPictures(block, told.pics, false);
              fitRoom();
              saveChat();
            })
            .catch((e) => console.warn("[Zia] AI sidebar: no pictures for this answer", e));
        }
        const refused = !stopped && !prior && isRefusal(acc);
        if (!stopped && (cut || refused)) {
          block.append(switchOffer(block, refused ? "refused" : cut, problem));
        }
        const askedU = [...convo].reverse().find((m) => m.role === "user");
        if (cut || refused) {
          // one offer at a time
        } else if (!stopped && !prior && askedU && !askedU.web && !searchesAlone() && offerWeb(askedU, acc, flaggedWeb)) {
          block.append(webOffer(block, askedU));
        } else if (!stopped && !prior && askedU && offersMemory(askedU)) {
          block.append(memOffer(block, askedU));
        }
      }
      setBusy(false);
      fitRoom();
      saveChat();
      if (acc && !failed && !stopped && !cut && !prior) {
        learnFrom(
          [...convo].reverse().find((m) => m.role === "user"),
          block
        );
      } // in the background
      // (what's queued waits when this one fell short: sent now, it would take the place of carrying on)
      if ((!stopped && !failed && !cut) || drainAfter) {
        drainAfter = false;
        drainQueue();
      }
    }

