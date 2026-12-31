    // ----- offering a web search, sparingly -----
    // At most once every 4 messages; "Not now" backs off for 8 more, and twice ends it for this chat; never once you've turned
    // the globe off yourself in this chat, and never for skills.
    let webOfferAt = -99,
      webNoThanks = 0,
      webTurnedOff = false;
    function offerWeb(u, answer, flagged) {
      if (u.fromSkill || webTurnedOff || webNoThanks >= 2) {
        return false;
      }
      const turn = convo.filter((m) => m.role === "user").length;
      if (turn - webOfferAt < (webNoThanks ? 8 : 4)) {
        return false;
      }
      if (!webWouldHelp(u.label || u.content, answer, flagged)) {
        return false;
      }
      webOfferAt = turn;
      return true;
    }
    function webOffer(block, u) {
      const row = h(
        "div",
        { className: "zia-ai-weboffer" },
        icon("globe"),
        h("span", { className: "zia-ai-weboffer-text", textContent: "Might need the web" }),
        h("button", {
          className: "zia-ai-weboffer-go",
          type: "button",
          textContent: "Search the web",
          title: "Answer this again with a web search (just for this message)",
          onclick: () => {
            if (busy) {
              return;
            }
            u.web = true; // this message only: the globe stays as it was
            regenerate();
          },
        }),
        h("button", {
          className: "zia-ai-mini",
          type: "button",
          textContent: "Not now",
          onclick: () => {
            webNoThanks++;
            row.remove();
          },
        })
      );
      return row;
    }

    // ----- offering another model, when the one in use failed or stopped short -----
    // Never switched by itself: another model may be somebody else's computer, and it's yours to say what goes there.
    const otherModels = () => allModels().filter((m) => m.id !== activeModel().id && llmReady(m));
    // why: "failed" or "refused" (nothing to keep: the question is asked again), or how the answer was cut off (it's carried on with)
    function switchOffer(block, why, problem) {
      const now = activeModel(),
        again = why === "failed" || why === "refused",
        others = otherModels();
      const row = h("div", { className: "zia-ai-switch", role: "group", ariaLabel: "Switch models" });
      const go = (m) => {
        if (busy) {
          return;
        }
        pickModel(m);
        if (why === "failed") {
          block.remove();
          generate();
        } else if (why === "refused") {
          regenerate();
        } else {
          resume(block);
        }
      };
      const away = others.filter((m) => !staysHere(m));
      row.append(
        h("span", {
          className: "zia-ai-switch-text",
          textContent:
            why === "failed"
              ? "Switch models and try again?"
              : why === "refused"
                ? `${now.name} wouldn't answer this. Another model might.`
                : (why === "length"
                    ? `${now.name} ran out of room, so this answer is cut off.`
                    : why === "filter"
                      ? `${now.name} was stopped partway by its provider's filter.`
                      : `${now.name} stopped partway${problem && !(problem instanceof TypeError) ? `: ${userFacingError(problem).replace(/[.\s]+$/, "")}` : ""}.`) +
                  (others.length ? " Carry on with another model?" : ""),
        }),
        h(
          "div",
          { className: "zia-ai-switch-row" },
          ...others.slice(0, 3).map((m) =>
            h("button", {
              className: "zia-ai-weboffer-go",
              type: "button",
              textContent: (again ? "Try " : "Continue with ") + m.name,
              title: `${modelSub(m)}. It stays your model until you change it.`,
              onclick: () => go(m),
            })
          ),
          h("button", {
            className: others.length ? "zia-ai-mini" : "zia-ai-weboffer-go",
            type: "button",
            textContent: others.length > 3 ? "More models…" : "Add a model…",
            onclick: () => openModels(),
          }),
          h("button", {
            className: "zia-ai-mini",
            type: "button",
            textContent: "Not now",
            onclick: () => row.remove(),
          })
        )
      );
      if (away.length && staysHere(now)) {
        row.append(
          h("span", {
            className: "zia-ai-switch-note",
            textContent: `${now.name} runs on your computer. ${away.length === others.length ? (away.length === 1 ? away[0].name + " doesn't" : "These don't") : away.map((m) => m.name).join(" and ") + (away.length === 1 ? " doesn't" : " don't")}: this chat, and the page or files with it, would be sent there.`,
          })
        );
      }
      return row;
    }

    // ----- request building -----
    // what to look for in a long page or attachment: the request, and for a short follow-up ("and for kids?") the question before it too
    const focusOf = (m) => {
      const q = m?.content || "";
      if (m?.fromSkill || ftokens(q).length >= 4) {
        return q;
      }
      const i = convo.indexOf(m),
        prev = i > 0 ? [...convo.slice(0, i)].reverse().find((x) => x.role === "user" && !x.fromSkill) : null;
      return prev ? q + " " + prev.content.slice(0, 300) : q;
    };
    // The question a message leans on when it has no subject of its own ("can you send me some?", "any more?"), or ""
    const leansOn = (m) => {
      const own = (t) => qterms(t).filter((w) => !GIVE_WORDS.has(w)).length;
      const t = m?.content || "",
        i = convo.indexOf(m);
      if (i < 1 || m.fromSkill || t.split(/\s+/).length > 9 || own(t) || !(GIVE_ASK.test(t) || /\b(?:some|any|more|another|others?)\b/i.test(t))) {
        return "";
      }
      return convo.slice(0, i).findLast((x) => x.role === "user" && !x.fromSkill && own(x.content || "") && !picksOne(x.content))?.content || "";
    };
    // the page text fitted to the model in use, around what was asked (cached per size and question)
    function pageCtx(query = "") {
      const size = chunkSize(),
        key = size + "|" + query;
      if (page.text.length <= size) {
        return page.text;
      }
      page.ctx = page.ctx || {};
      try {
        return (page.ctx[key] ??= fitPage(page.text, size, query));
      } catch {
        return page.text.slice(0, size);
      }
    }
    const hasText = (r) => r.kind !== "image" && !sendsRaw(r) && !r.loading && !r.pageSource && !!(r.text || "").trim();
    // What's attached to this message. Apple's model only gets the newest message (the rest as a short transcript), so a follow-up about
    // tabs or files sent a message or two ago ("which one is lighter?") has to bring them along again.
    function attachedTo(m) {
      const own = (m?.refs || []).filter((r) => hasText(r) || (r.kind === "image" && canSeeFiles()));
      if (own.length || provider() !== "apple" || !m || m.manage) {
        return own;
      }
      const i = convo.indexOf(m),
        before = convo
          .slice(Math.max(0, (i < 0 ? convo.length : i) - 4), i < 0 ? undefined : i)
          .reverse()
          .filter((x) => x.role === "user");
      for (const [k, u] of before.entries()) {
        const had = (u.refs || []).filter((r) => hasText(r) || (k === 0 && r.kind === "image" && canSeeFiles()));
        if (!had.length) {
          continue;
        }
        const texts = had.filter(hasText);
        if (
          !texts.length ||
          aboutPage(
            m.label || m.content,
            { url: "", title: texts.map((r) => r.label || "").join(" "), text: texts.map((r) => r.text).join("\n") },
            false
          ).about
        ) {
          return had;
        }
        return [];
      }
      return [];
    }
    const refHead = (r) =>
      r.kind === "tab"
        ? `ANOTHER TAB THE USER ATTACHED (${r.label || "tab"})`
        : r.kind === "clip"
          ? "TEXT THE USER PASTED IN"
          : r.kind === "file" || r.kind === "pdf"
            ? `FILE THE USER ATTACHED (${r.label})`
            : "TEXT THE USER SELECTED ON THE PAGE";
    const sendsRaw = (r) => (r.kind === "image" && canSeeFiles()) || (r.kind === "pdf" && rawPdf()); // sent as image/document blocks
    // the text a user turn carries: the request, @format hints, attached tabs/files/selections, tab list
    // newest: this is the message being answered (earlier ones are history)
    function userText(m, newest, fitCap = 3600) {
      const apple = provider() === "apple";
      let t =
        apple && (m.fromSkill || m.content === DEFAULT_PROMPT || m.content === pref("prompt", DEFAULT_PROMPT))
          ? chatty(m.content)
          : m.content;
      const fm = (m.formats || []).map((id) => FORMATS.find((f) => f.id === id)?.prompt).filter(Boolean);
      if (fm.length) {
        t += "\n\n" + fm.join(" ");
      }
      // The page you're on (re-read just before this message) goes with the newest message only, and on Apple in a block of its own.
      // Tabs and files share the room, and one that's longer than its share is cut to the passages about the question: each used to be
      // cut to its first 2,000 characters on Apple (8,000 elsewhere), and with three attached the last one could vanish.
      const whole = wholePageTask(m),
        rewrite = isWriting(m),
        look =
          focusOf(m) +
          (newest ? "" : " " + ([...convo].reverse().find((x) => x.role === "user")?.content || "").slice(0, 300));
      const fitDoc = (r, cap) => {
        const text = r.text || "";
        if (text.length <= cap) {
          return text;
        }
        if (rewrite && !r.pageSource) {
          return text.slice(0, cap) + "\n[…the rest was too long to include]";
        } // text to translate or rewrite stays in one piece
        const notes =
          newest && r.notes?.q === m.content
            ? `Notes from reading all of it: ${r.notes.text}\n\nPassages from it:\n`
            : "";
        return notes + fitPage(text, Math.max(200, cap - notes.length), whole ? "" : look);
      };
      if (!apple && newest && !m.pageSkipped) {
        for (const r of (m.refs || []).filter((x) => x.pageSource && !x.loading)) {
          t += `\n\n=== THE PAGE THE USER IS VIEWING, AS IT IS RIGHT NOW (${r.label || "page"}) ===\n${fitDoc(r, chunkSize())}`;
        }
      }
      const docs = newest ? attachedTo(m).filter(hasText) : (m.refs || []).filter(hasText);
      const room = apple ? fitCap - t.length - docs.length * 90 : isNative() ? 160000 : 28000,
        share = shareOut(
          docs.map((r) => r.text.length),
          room
        );
      docs.forEach((r, i) => {
        t += `\n\n=== ${refHead(r)} ===\n${fitDoc(r, share[i])}`;
      });
      if (m.manage && newest) {
        t += `\n\n=== OPEN TABS ===\n${tabListText(tabSnap)}\n\n${TABS_PROTOCOL}`;
      }
      // Keep a pile of attachments from overwhelming the small on-device context window.
      return apple && t.length > fitCap
        ? t.slice(0, fitCap - 40) + "\n[…additional request or attachment text omitted]"
        : t;
    }
    // What Memory knows about you goes with the instructions: used when it matters to the request, never brought up for its own sake.
    // (The on-device model gets the short version: its window is small.)
    // mine: they're asking about themselves, so it's the answer
    const memNote = (apple, req = "") =>
      !memFacts
        ? aboutYou
          ? "\n\nThe user is asking about themselves. If they said it earlier in this conversation, answer from that. Otherwise reply exactly: I don't know that yet."
          : ""
        : aboutYou
          ? `\n\nWhat you know about the user, in their own words, so "I" and "my" mean the user ("My name is Sam" means the user is called Sam):\n${memFacts}\nThey are asking about themselves: answer from this and from the conversation, in one short sentence, speaking to them as "you". (Asked "do I eat meat", with "I am vegetarian" above: "No, you're vegetarian.") If it isn't there, reply exactly: I don't know that yet. Tell me and I'll remember it.`
        : apple && (MEM_ADVICE.test(req) || MEM_MINE.test(req) || MEM_FOOD_ASK.test(req) || MEM_PLACE_ASK.test(req))
          ? `\n\nAbout the user, in their own words, so "I" is the user:\n${memFacts}\nYour answer has to suit them: never suggest something that goes against this (no meat for a vegetarian, even if a result has it). Leave out what has nothing to do with the request, and don't list what you know about them.`
        : apple
          ? `\n\nAbout the user, from Memory (in their own words, so "I" is the user):\n${memFacts}\nFollow what it says about how they like answers. The rest is only background: use it if the request depends on it, otherwise ignore it. Never mention it, and never say the user did, read or looked at something.`
          : `\n\nWHAT YOU REMEMBER ABOUT THE USER (Memory is on; these are in the user's own words, so "I" means the user):\n${memFacts}\n` +
            "Always follow what they say about how the user wants to be answered or addressed. The others are background: use one only when the answer depends on it (a vegetarian recipe, their own city for the weather), and otherwise answer as if you didn't have them. Don't bring them up, list them or say that you remember things unless they ask. If the request says otherwise, follow the request.";
    const memWork = () =>
      memPages ? " The pages from the user's memory listed above are material you can use too." : "";
    // Every request is rebuilt from scratch. Cloud/large models get real multi-turn history, with the page (as it is right now) in the
    // newest message. Apple's tiny on-device model ignores history, so it gets one flattened turn.
    // soft: a second try after Apple's safety filter refused a harmless request. The same request goes out with less around it
    // (no earlier chat, only the passages of the page that matter, a neutral framing), since what trips the filter is usually
    // something on the page (a news story, a crime novel) rather than the question.
    // part: on Apple, one part of a long answer, or its plan (see 17b-long-answers.js)
    function buildRequest(resuming, webCtx, deep, lead, queryHint = "", soft = false, tight = false, part = null) {
      const lastU = [...convo].reverse().find((m) => m.role === "user");
      const firstU = convo.find((m) => m.role === "user");
      const firstTurn = lastU === firstU;
      const apple = provider() === "apple";
      // (on Apple the page has its own block with every message: follow-ups used to get a quarter of the room the first one had)
      const includePage = !!(
        !onPageBefore &&
        page &&
        !page.none &&
        !lastU?.pageSkipped &&
        (firstTurn
          ? lastU?.pageContext !== false
          : !pageRefPromoted || (apple && (lastU?.refs || []).some((r) => r.pageSource)))
      );
      const one = part?.kind === "part"; // (a part about one thing: the passages about that, even when it's a summary)
      const whole = !one && wholePageTask(lastU || { content: "" }),
        look = one ? `${part.title} ${focusOf(lastU)}` : focusOf(lastU);
      const req = lastU?.content || pref("prompt", DEFAULT_PROMPT);
      const noWebNote =
        (full
          ? "\n\nWeb search is off for this message, so you can't look anything up. Answer from what the user attached and from what you know, and say so when you aren't sure. Never claim to have looked anything up online. "
          : "\n\nYou cannot search or browse the internet in this chat. Work only from the page, what the user attached, and the page's own links listed above (if any). If the answer isn't there, say so plainly in one short sentence and answer what you can. Never claim to have looked anything up online. ") +
        "Only when a good answer really depends on information from the web (current events, prices, dates or facts that aren't in the material above), add [[suggest-web]] on its own line at the very end; the user will be offered a web search. Don't add it when the page, the attachments or general knowledge answer the question, or for summaries, rewrites, translations or explanations of the page.";
      // (the on-device model gets it in half the words: its window is small, and told to work only from the page it wouldn't say what the
      // capital of Peru is)
      const noWebShort = full
        ? "\n\nNothing was looked up for this message, so never say you looked something up. If a good answer really needs current information from the web (news, today's prices), say what you can and add [[suggest-web]] on its own line at the very end. Don't add it otherwise."
        : "\n\nYou can't browse the internet here, so never say you looked something up. If a good answer really needs current information from the web that isn't in the material (news, today's prices), say what you can and add [[suggest-web]] on its own line at the very end. Don't add it otherwise.";
      const webDownNote = full
        ? "\n\nThe web search didn't work this time, so you have nothing from the web. The user has been told. Answer from what you know. If it's about something recent, or you aren't sure, say you couldn't look it up instead of guessing. Never give a score, a quote or anything else as if you had found it."
        : "\n\nThe web search didn't work this time, so you have nothing from the web. The user has been told. Answer from the page and what's attached, and say which part of the question you couldn't look up. Never give a score, a quote or anything else as if you had found it.";
      const foundNothingNote =
        "\n\nYou searched the web for this and found nothing useful. If the answer is common knowledge you're certain of, just give it. If it's about something recent, or you aren't certain, say in a sentence that you couldn't find it, and don't guess.";
      // when a sentence was already said before researching, the answer carries on from it
      const leadNote = lead
        ? `\n\nYou have already started this reply by telling the user: “${lead}” Carry straight on from there with what you found. Don't repeat that sentence or greet them again.`
        : "";
      // On YouTube every transcript line is prefixed with its [mm:ss] stamp (so "Key moments" can cite
      // times). For anything not about timing, strip them so the model doesn't echo them.
      const unstamp = (t) =>
        includePage && page?.youtube && !/\btimestamp|\bmoment|\bchapter|time ?code|mm:ss|\bjump to\b/i.test(req)
          ? t
              .replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/gm, "")
              .replace(/ \(each line is prefixed with its \[mm:ss\] timestamp\)/, "")
          : t;
      const ctx = includePage && !apple ? unstamp(pageCtx(whole ? "" : look)) : "";
      const pageOn = !!(
        page &&
        !onPageBefore &&
        !page.none &&
        !lastU?.pageSkipped &&
        (includePage || (lastU?.refs || []).some((r) => r.pageSource))
      );
      const kind = pageOn ? pageKind(page) : "",
        puzzle = kind === "puzzle";
      const writing = isWriting(lastU);
      // a game board on the page, worked out in code (letters placed, ruled out, still possible)
      // (only on a puzzle: any page with "Game 85" or "#1204" on it was said to show a puzzle by that number)
      const game = !resuming && puzzle ? gameHints(page.text) : "";
      // and which game it is (the Midi, not the Mini), said next to the page: the on-device model has it in its instructions instead
      const which = !resuming && puzzle && !apple ? gameLine(page) : "";
      const gameNote = game || which || puzzleFacts ? `(${[which, game, puzzleFacts].filter(Boolean).join(" ")})` : "";
      // the page's links, most relevant to this request first. On the small model the links get their own share of the
      // window: they used to sit after the page text and were cut off by its limit, so the model never saw them.
      // (follow-up turns carry the page as its removable card instead, so the links stay for as long as the page does)
      // (on the small model, the links of a puzzle, an inbox, a shop, a recipe or a job board are menus and other listings: noise in a
      // small window; and a writing task doesn't need them)
      const linksOn = !!(
        pageOn &&
        page.links?.length &&
        !(
          apple &&
          (writing ||
            (["puzzle", "mail", "product", "recipe", "job", "pdf", "album", "terms", "pr", "gdoc", "gsheet"].includes(
              kind
            ) && !(kind !== "puzzle" && FINDS_LINK.test(req))))
        )
      );
      const linkTxt = linksOn
        ? linksPrompt(
            page.links,
            req,
            apple ? (webCtx ? 420 : FINDS_LINK.test(req) || linkIntent(req).wants ? 2000 : 620) : 9000,
            apple ? (FINDS_LINK.test(req) || linkIntent(req).wants ? 26 : 6) : 60,
            apple
          )
        : "";
      // the search or the page that led here
      const came = pageOn && !resuming && !soft ? cameFrom(src, apple ? 260 : 600) : "",
        cameLine = came ? `\nHow the user got here: they ${came}` : "";
      // sums from a table, a table of the pages being compared, the clauses of a long document: worked out or found in code (see generate)
      const workedOut = resuming
        ? ""
        : [
            tableNote && `(${tableNote}. Use this result exactly as it is.)`,
            compareNote &&
              `(This comparison was made from each site's own data, and the user can already see it:\n${compareNote}\nDon't repeat it or make another table. Answer the question from it in a few sentences: how they differ in ways that matter, and who each one suits.)`,
          ]
            .filter(Boolean)
            .join("\n\n");
      const pageBlock =
        (includePage
          ? `=== PAGE THE USER IS VIEWING ===\nTitle: ${page.title}\nURL: ${page.url}${cameLine}\n\n${ctx}${linkTxt}`
          : (cameLine + linkTxt).trim()) +
        (gameNote ? "\n\n" + gameNote : "") +
        (!apple && kind === "terms" && page.text.length > chunkSize() ? "\n\n" + finePrint(page.text, 9000) : "") +
        (!apple && workedOut ? "\n\n" + workedOut : "");
      if (apple) {
        const piece = resuming || webCtx || deep || part ? null : textToWorkOn(lastU, convo);
        if (piece && piece.text.length <= 6000) {
          const how = (lastU.formats || [])
            .map((id) => FORMATS.find((f) => f.id === id)?.prompt)
            .filter(Boolean)
            .join(" ");
          return {
            system: EDIT_SYSTEM + EDIT_PLAIN,
            pageBlock: "",
            web: false,
            evidence: null,
            messages: [
              { role: "user", content: `What to do: ${req}${how ? " " + how : ""}\n\nThe text:\n${piece.text}` },
            ],
          };
        }
        const upto = resuming ? convo : convo.slice(0, convo.lastIndexOf(lastU));
        // (pictures of a fox have nothing to do with the page: given it, the model told of that instead)
        if (picsAsk && !resuming) {
          return {
            system: "You tell people what things are and what they look like, in plain, friendly sentences, from what you know. Leave out anything you're not sure of." + replyRules(),
            pageBlock: "",
            web: false,
            evidence: null,
            messages: [{ role: "user", content: picsAsk }],
          };
        }
        // (in a chat with nothing to go by but the question, instructions about pages and material had the small model talk of a page
        // that isn't there)
        const bare =
          full &&
          !pageOn &&
          !webCtx &&
          !memPages &&
          !attachedTo(lastU).length &&
          (webDown || foundNothing || !convo.some((m) => m.role === "assistant" && m.webText));
        // something they tell it ("I like jazz") gets a word back, and nothing else around it
        if (full && !pageOn && !webCtx && !memPages && !resuming && !attachedTo(lastU).length && isTelling(req)) {
          const said = upto
            .slice(-4)
            .map((m) => `${m.role === "user" ? "User" : "You"}: ${(m.label || m.content).slice(0, 220)}`)
            .join("\n");
          return {
            system: TELL_SYSTEM + (pref("language", "").trim() ? `\n\nAlways reply in ${pref("language", "").trim()}.` : ""),
            pageBlock: "",
            web: false,
            evidence: null,
            messages: [{ role: "user", content: (said ? `Earlier in the chat:\n${said}\n\nNow they say:\n` : "") + req }],
          };
        }
        // (what they don't eat, said right beside the request: from the instructions alone a vegetarian got chicken in the jambalaya)
        const diet = memSent
          .filter((f) => MEM_FOOD.test(f.text))
          .map((f) => `“${f.text}”`)
          .join(", ");
        const before = resuming || pageOn ? "" : leansOn(lastU),
          asks = before ? `${before} ${req}` : req,
          things = !resuming && !part && !picsNote && !pageOn && !attachedTo(lastU).length && (wantsThings(req) || isFoodAsk(asks) || (!!before && wantsThings(before)));
        const picked = resuming || part ? "" : pickedOne(lastU);
        const open = full && !pageOn && !!webCtx && !memPages && !attachedTo(lastU).length && (isOpenAsk(req) || isFoodAsk(asks));
        const big = longAsk(lastU, { page: includePage ? page.text : "", kind }).big;
        const given = !!(pageOn || webCtx || memPages || attachedTo(lastU).length);
        const system =
          (part?.kind === "plan"
            ? PLAN_SYSTEM(part.n) + replyRules()
            : part
              ? PART_SYSTEM + (open ? PART_KNOWN + PART_OPEN : given ? PART_GIVEN : PART_KNOWN).trim() + replyRules()
              : systemPrompt(full, open ? "open" : bare, things ? "things" : big)) +
          memNote(true, req) +
          (part && part.kind !== "open" ? "" : leadNote) +
          (webDown && !webCtx
            ? webDownNote
            : foundNothing && !webCtx
              ? foundNothingNote
              : lastU?.web
                ? ""
                : (part ? "" : noWebShort) + memWork()) +
          (part ? "" : appleKindNote(kind, page, lastU)) +
          (soft
            ? `\n\nThis is an ordinary, harmless request${pageOn ? " about a web page the user is reading" : ""}. If ${pageOn ? "the page" : "it"} touches on sensitive subjects, stay factual and neutral and simply help with what was asked.`
            : "");
        const calc = resuming ? "" : calcHints(req);
        const attached = attachedTo(lastU),
          docs = attached.filter(hasText),
          look1 = !resuming && !part && pageOn ? shotNow() : null,
          images = [...attached.filter((r) => r.kind === "image"), ...(look1 ? [look1] : [])];
        const units = resuming
          ? ""
          : unitHints(req, [pageOn ? page.text : "", ...docs.map((r) => r.text)].filter(Boolean)[0] || ""); // "in grams", "in km"
        const scaled = resuming || !pageOn ? "" : recipeHints(req, page.text); // a recipe doubled, halved or made for N people
        const fit = (text, limit) =>
          text.length <= limit
            ? text
            : text.slice(0, Math.max(0, limit - 44)) + "\n[…context shortened for the on-device model]";
        // A long earlier answer in the prompt gets said all over again before the new one. Only a request about that answer ("make it shorter",
        // "what was the second point?") needs all of it; for anything else its opening is enough to know what was talked about.
        const reworks = resuming || writing || ABOUT_ANSWER.test(req),
          keep = (m, i, all) =>
            m.role === "user" ? 300 : (reworks || before) && i === all.length - 1 ? 900 : reworks ? 500 : 220;
        // (a long answer has no room for a chat it doesn't lean on)
        const tfull = soft || (part && !LEANS_BACK.test(req) && !ABOUT_ANSWER.test(req))
          ? ""
          : upto
              .slice(-4)
              .map((m, i, all) => {
                const t = m.label || m.content,
                  n = keep(m, i, all);
                // (one that stopped short is carried on from its end, not from where it began)
                if (resuming && i === all.length - 1 && t.length > n) {
                  return `Assistant: […] ${t.slice(-n).replace(/^\S*\s+/, "")}`;
                }
                return `${m.role === "user" ? "User" : "Assistant"}: ${t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "") + " […]" : t}`;
              })
              .join("\n");
        // ONE budget for the whole prompt. Each part used to have its own character cap, and together they could fill most of
        // the 4,096-token window and leave the answer no room. Now the parts start at their usual size and, if the total is
        // still too big, the earlier chat shrinks first, then the search results, then the page, then the attachments.
        // Tokens are counted with estTokens, which is fitted to Apple's own tokenizer. After a request turned out too long after all
        // (tight), the retry is given a lot more room. A picture takes about 140 tokens, whatever its size.
        const LIMIT = (tight ? 2100 : 2950) - images.length * 140;
        // many linked pages: they are the material now, so they get most of the room and the page (mostly a list of links) less
        let cap = webCtx?.many
          ? { chat: 800, web: 5600, page: 1000, ask: 3600 }
          : { chat: webCtx ? 1000 : 1600, web: 3400, page: (webCtx ? 2600 : 5600) * (soft ? 0.6 : 1), ask: 3600 };
        const FLOOR = { chat: 300, web: webCtx?.many ? 3000 : 1200, page: webCtx?.many ? 600 : 900, ask: 1500 };
        const docLen = docs.reduce((a, r) => a + r.text.length, 0);
        if (docLen > 2000 && !webCtx?.many) {
          // attached tabs and files: they and the page are equals, and share the room
          const room = (webCtx ? 4200 : 8000) * (soft ? 0.6 : 1),
            n = docs.length + (includePage ? 1 : 0),
            each = room / n;
          cap.page = includePage ? Math.max(1000, Math.round(each)) : 0;
          cap.ask = Math.round(room - cap.page) + Math.min(1200, req.length);
          FLOOR.ask = Math.min(cap.ask, 2400);
        }
        // what was found on the web for the last answer is still there for a question about it ("how did they record it?")
        const lastSaid = upto.filter((m) => m.role === "assistant").at(-1),
          earlierWeb =
            // (nor when this one was searched for and nothing came of it: "Germany isn't in the document", which was about France)
            webCtx || resuming || soft || writing || (full && (webDown || foundNothing)) || !lastSaid?.webText
              ? ""
              : lastSaid.content + "\n" + lastSaid.webText;
        const pageText = !includePage
          ? ""
          : unstamp(puzzle ? leanBoard(page.text) : kind === "album" ? voiceOf(page.text, req) : page.text);
        const head = (what) =>
          `=== PAGE THE USER IS VIEWING${what} ===\nTitle: ${page.title}\nURL: ${page.url}${tight ? "" : cameLine}\n\n`;
        const outline = (whole && !part) || puzzle ? "" : outlineOf(pageText);
        const here = !includePage || answerIsHere(look || req, page.text);
        const make = () => {
          const transcript = tfull.length <= cap.chat ? tfull : "…" + tfull.slice(-cap.chat);
          const limit = Math.max(FLOOR.page, cap.page - linkTxt.length);
          let body = "";
          if (includePage && deep) {
            body = head(kind === "terms" ? "" : " (notes from reading all of it)") + deep;
            const left = limit - body.length - 40; // room to spare: the passages about the question as well, word for word
            if (!whole && kind !== "terms" && left > 700) {
              body += "\n\nFrom the page itself:\n" + fitPage(pageText, left, look);
            }
          } else if (includePage) {
            // a follow-up on a page that was read in full for an earlier question: those notes still help
            const notes =
              !soft && page.notes && page.notes.q !== req && pageText.length > limit
                ? "\n\nNotes from reading the whole page for an earlier question:\n" +
                  page.notes.text.slice(0, Math.round(limit * 0.22))
                : "";
            const room = Math.max(600, limit - 140 - notes.length);
            body =
              head("") +
              fitPage(pageText, room, whole ? "" : look) +
              (pageText.length > room && part?.kind === "plan" && outline
                ? `\n(It's a long page, shortened here. Its sections: ${outline}.)`
                : pageText.length > room && !whole && !puzzle && !part
                ? "\n(It's a long page: these are the parts that match the question." +
                  (outline ? " Its sections: " + outline + "." : "") +
                  ")"
                : "") +
              notes;
          }
          const pageContext = includePage ? fit(body, limit + 120) + linkTxt : linkTxt.trim();
          const webContext = webCtx
            ? one && webCtx.sources?.length && !webCtx.many
              ? "=== WEB SEARCH RESULTS ===\n" +
                webCtx.sources
                  .map((s, i) => `[${i + 1}] ${focusText(s, look, Math.floor(cap.web / webCtx.sources.length))}`)
                  .join("\n\n") +
                "\n\nPut the number of a result, like [1], right after a fact taken from it."
              : fit(webCtx.text, cap.web)
            : earlierWeb
              ? "=== FOUND ON THE WEB FOR THE QUESTION BEFORE ===\n" +
                fitPage(earlierWeb, Math.min(2200, cap.web), look)
              : "";
          const ask = resuming
            ? "Continue your previous answer exactly where it stopped, without repeating it."
            : userText(lastU || { content: req }, true, cap.ask);
          const content =
            (pageContext
              ? (includePage
                  ? "Use the web page below to respond to the user's request." +
                    (effort() <= 1 ? " Be concise." : "") +
                    "\n\n"
                  : "") +
                pageContext +
                "\n\n"
              : "") +
            (memPages ? memPages + "\n\n" : "") +
            (webContext ? webContext + "\n\n" : "") +
            (transcript ? `=== CONVERSATION SO FAR ===\n${transcript}\n\n` : "") +
            `=== REQUEST ===\n${ask}` +
            (calc ? `\n\n(Worked out exactly in code, so use these results as they are: ${calc})` : "") +
            (units ? `\n\n(${units}. Use these results as they are.)` : "") +
            (workedOut ? "\n\n" + workedOut : "") +
            (scaled ? `\n\n(${scaled})` : "") +
            (gameNote ? "\n\n" + gameNote : "") +
            (transcript && pageOn && page.changedAt - 1 > Math.max(0, upto.length - 4) // some of what's quoted above was said before the page changed
              ? "\n\n(The page is a different one now than for the conversation above, or has changed a lot since. Answer from the page as it is above, not from those earlier answers.)"
              : "") +
            (transcript && !reworks
              ? "\n\n(Answer only this newest request, and start with the answer itself. The user has already read the conversation above: don't repeat or sum up any of it.)"
              : "") +
            (part ? partTell(part) : "") +
            (look1 ? SHOT_NOTE : "") +
            (picked ? `\n\n(The one they mean is “${picked}”, from the list above.)` : "") +
            (things ? thingsTell(asks, { before, web: !!webContext, diet, more: !!before, picked }) : "") +
            (!resuming && !part && !things && effort() >= 2 && (pageContext || webContext)
              ? JUDGING.test(req)
                ? "\n\n(Give your own view and the reasons for it. Take the facts only from the material above, and copy names and numbers exactly.)"
                : !webContext && !here && ASKS_ANYTHING.test(req.trim())
                  ? "\n\n(If this is a general question that has nothing to do with the page, answer it from what you know and don't mention the page. If it's about the page, take the facts only from the material above, and if they aren't in it, say so.)"
                  : open
                    ? "\n\n(Answer as someone who knows the subject well would. Start with a direct answer in one sentence; if it depends, say on what rather than a flat yes or no. Then " +
                      (effort() >= 3 ? "four or five full paragraphs" : "two or three paragraphs") +
                      ", each with one of the main reasons or facts and what's behind it, the most important first. Use a result only where it's about exactly this, with its number after the fact. Don't mention the results. Write " +
                      (effort() >= 3 ? "about 400 words.)" : "200 to 250 words.)")
                  : full && !pageOn && !docs.length && webContext && /^\s*who(?:'s|’s|s| is| are)\s+the\b/i.test(req)
                    ? // (it took the first name it saw: "the prime minister is Clement Attlee", from a line about 1942)
                      `\n\n(Today is ${todayLong()}. Name whoever it is now, not someone from the past or with a different post, in a short sentence. Take it from the web results above; if they don't name them, say you couldn't find it.)`
                  : full && !pageOn && !docs.length
                    ? "\n\n(Give the plain answer to the question in your first sentence, the way anyone would say it. Take the facts from the web results above and copy names and numbers exactly. If they don't answer it, say so and add only what you're sure of. Don't mention the results, the sources or the material, or say what they do or don't cover: just answer, in good order, and stop.)"
                    : "\n\n(Facts about the page or sources come only from the material above: copy names and numbers exactly. If something asked about the page isn't in it, say just that; if it is, don't add what else it leaves out.)"
              : "");
          return { content, transcript, ask };
        };
        let built = make();
        const sysTokens = estTokens(system);
        for (let i = 0; i < 8; i++) {
          const n = estTokens(built.content),
            over = Math.ceil((sysTokens + n - LIMIT) * (built.content.length / Math.max(1, n))); // characters to lose
          if (over <= 0) {
            break;
          }
          const part = ["chat", "web", "page", "ask"].find(
            (k) =>
              cap[k] > FLOOR[k] &&
              (k !== "web" || webCtx) &&
              (k !== "chat" || built.transcript) &&
              (k !== "page" || includePage)
          );
          if (!part) {
            break;
          } // everything is at its floor: send it as it is
          if (docs.length && includePage && (part === "page" || part === "ask")) {
            // the page and the attachments give up room in step
            const sum = cap.page + cap.ask;
            for (const k of ["page", "ask"]) {
              cap[k] = Math.max(FLOOR[k], Math.floor(cap[k] - ((over + 40) * cap[k]) / sum));
            }
          } else {
            cap[part] = Math.max(FLOOR[part], cap[part] - over - 40);
          }
          built = make();
        }
        // Room to spare goes to the page: it was held to one size however short the rest was, so a plain question left a quarter of the
        // window empty while the page was cut to fit
        if (includePage && !deep && !webCtx?.many && !soft) {
          for (let i = 0; i < 3; i++) {
            const n = estTokens(built.content),
              spare = Math.floor((LIMIT - 60 - sysTokens - n) * (built.content.length / Math.max(1, n)) * 0.92);
            if (spare < 300 || pageText.length <= cap.page - linkTxt.length - 140) {
              break;
            }
            const was = cap.page;
            cap.page += spare;
            const more = make();
            if (sysTokens + estTokens(more.content) > LIMIT) {
              cap.page = was;
              break;
            }
            built = more;
          }
        }
        return {
          system,
          open,
          pageBlock: "",
          web: false,
          // everything the answer may legitimately draw on, kept whole (not cut to the window) so the answer can be checked against it
          // (nothing to check a puzzle hint or a draft against: neither is meant to be in the page)
          // (nor with a picture attached: what it shows isn't in any text)
          evidence:
            (puzzle && !webCtx) || writing || images.length
              ? null
              : (pageOn && page.text) || deep || docs.length || webCtx?.sources?.length || memPages
                ? {
                    noPage: full && !pageOn,
                    own: things && isFoodAsk(asks), // (a recipe's from what it knows: its amounts and times aren't in the results)
                    base: [
                      pageOn ? (page.title || "") + "\n" + page.url + "\n" + page.text : "",
                      cameLine,
                      deep || "",
                      linkTxt,
                      built.ask,
                      ...docs.map((r) => r.text),
                      built.transcript,
                      calc,
                      units,
                      workedOut,
                      scaled,
                      game,
                      earlierWeb,
                      memPages,
                      memFacts,
                    ].join("\n"),
                    sources: webCtx?.sources || [],
                  }
                : null,
          messages: [{ role: "user", content: apiContent(built.content, images) }],
        };
      }
      // Only the newest message carries the page and what was found on the web. Each message used to carry its own copy of the page,
      // so a long page went out again with every message of a chat. Keeping it out of the history also keeps the history the same from
      // one message to the next, so Claude's prompt cache can reuse it.
      const context = [pageBlock, memPages, webCtx?.text].filter(Boolean).join("\n\n");
      const seen = !resuming && pageOn ? shotNow() : null;
      const msgs = convo.slice(-24).map((m) => {
        if (m.role === "assistant") {
          return { role: "assistant", content: m.content };
        }
        const own = userText(m, m === lastU) + (m === lastU && !resuming ? picsNote + (seen ? SHOT_NOTE : "") : "");
        const text = m === lastU && context ? `${context}\n\n=== THE USER'S MESSAGE ===\n${own}` : own;
        return { role: "user", content: apiContent(text, [...(m.refs || []).filter(sendsRaw), ...(seen && m === lastU ? [seen] : [])]) };
      });
      while (msgs[0]?.role === "assistant") {
        msgs.shift();
      }
      if (resuming) {
        msgs.push({
          role: "user",
          content: "Continue exactly where you stopped. Do not repeat what you already wrote.",
        });
      }
      const linkSearch = WANTS_PAGE_LINKS.test(lastU?.label || lastU?.content || "");
      const forced = !!lastU?.web; // the globe: search for this message whatever happens
      // Without the globe the internet is off, unless automatic search is turned on in the settings: then Gemini and Claude get their
      // own search tool with every message and decide for themselves when the web is needed. (Page-link requests use the page's own links.)
      const nativeWeb =
        isNative() && !searchBroken.has(provider()) && !linkSearch && !webCtx && (forced ? !ownSearch() : autoSearch());
      return {
        system: systemPrompt(full) + memNote(false, req) + leadNote + (forced || nativeWeb ? "" : noWebNote + memWork()),
        pageBlock: "",
        messages: msgs,
        web: nativeWeb,
        forceWeb: forced,
        queryHint: nativeWeb ? queryHint : "",
      };
    }

