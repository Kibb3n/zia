    // ----- sending -----
    function snapshot(opts) {
      let q = opts.text !== undefined ? opts.text.trim() : input.value.trim();
      const sk = opts.text !== undefined ? null : skill;
      let label = opts.label || "";
      if (!q && !sk && !refs.some((r) => !r.pageSource)) {
        return null;
      }
      if (sk) {
        const base = sk.prompt || pref("prompt", DEFAULT_PROMPT);
        label = label || (q ? `${sk.name}: ${q}` : sk.name);
        q = q ? `${base}\n\nUser's additional input: ${q}` : base;
      } else if (!q) {
        q = "Explain this.";
      }
      return {
        q,
        label: label || q,
        raw: opts.text !== undefined ? "" : input.value.trim(),
        skill: sk,
        fromSkill: !!sk || !!opts.label,
        refs,
        formats,
        manage,
        memory: memAsk,
        web: (webOn && !(full && nothingToLookUp(label || q))) || !!opts.web,
        usePage: usePage && !!srcUrl(),
        aboutPage: !!opts.aboutPage,
      };
    }
    function submit(opts = {}) {
      if (activeModel().noModel) {
        if (!sheetEl) {
          openOnboarding("pick");
        }
        return;
      } // nothing to chat with yet: set one up first
      if (reading.size) {
        // a tab or link card is still reading: send as soon as it is in
        flashNote("Finishing reading your tabs…", true);
        Promise.allSettled([...reading]).then(() => {
          clearNote();
          if (!closed) {
            submit(opts);
          }
        });
        return;
      }
      if (opts.text === undefined && !skill) {
        // typing a skill's name and pressing Return runs it, no slash needed
        const t = input.value.trim().toLowerCase();
        const m = t && skillsFor(isVid()).find((s) => s.name.toLowerCase() === t);
        if (m) {
          skill = m;
          input.value = "";
        }
      }
      // "compare this with my other tabs": the ones that are the same kind of page come along
      if (
        opts.text === undefined &&
        !opts.near &&
        !tabRefs().length &&
        /\b(?:my|the) other (?:open )?tabs?\b/i.test(input.value)
      ) {
        const near = similarTabs(
          whatIsThis(page && !page.none ? { url: page.url, title: page.title, text: page.text } : pageNow())
        );
        if (near.length) {
          near.forEach((t) => addTab(t));
          submit({ ...opts, near: true });
          return;
        }
      }
      const snap = snapshot(opts);
      if (!snap) {
        return;
      }
      bump(
        sendBtn,
        [{ transform: "scale(0.82)" }, { transform: "scale(1.12)", offset: 0.55 }, { transform: "none" }],
        280
      );
      if (opts.text === undefined) {
        input.value = "";
        autosize();
      }
      // the composer empties (snapshot keeps the old ones), except the page you're on: it stays attached until you remove it,
      // so a third or fourth question about the page (or a game you're playing) still sees it, re-read fresh each time
      refs = refs.filter((r) => r.pageSource);
      skill = null;
      formats = [];
      manage = false;
      memAsk = false;
      closePop();
      closePicker();
      if (busy) {
        queue.push(snap);
        renderQueue();
        renderPills();
        return;
      }
      dispatch(snap);
    }
    function dispatch(snap) {
      if (snap.aboutPage && !snap.refs.some((r) => r.pageSource)) {
        snap.refs = [...refs.filter((r) => r.pageSource), ...snap.refs]; // (asked while the page was still being read)
      }
      const settle = full ? composerGlide() : null;
      logEl.querySelector(".zia-ai-empty")?.remove();
      const firstMessage = !started;
      const pageAtt = firstMessage && snap.usePage ? pageData() : null;
      started = true;
      const entry = {
        role: "user",
        content: snap.q,
        label: snap.label,
        refs: snap.refs,
        formats: snap.formats.map((f) => f.id),
        manage: snap.manage,
        memory: snap.memory,
        web: snap.web,
        fromSkill: snap.fromSkill,
        pageContext: firstMessage ? !!snap.usePage : undefined,
      };
      // a follow-up that plainly isn't about the attached page is answered without it (the card stays attached for the next one).
      // Skills, selected text and the first message (which has its own page switch) always keep the page.
      if (
        !firstMessage &&
        page &&
        !page.none &&
        snap.refs.some((r) => r.pageSource) &&
        !snap.fromSkill &&
        !snap.aboutPage &&
        !snap.refs.some((r) => r.kind === "text")
      ) {
        const prevU = [...convo].reverse().find((m) => m.role === "user");
        const d = aboutPage(snap.label || snap.q, page, !!prevU?.pageSkipped);
        if (!d.about) {
          entry.pageSkipped = true;
          entry.pageWhy = d.why;
        }
        console.log("[Zia] AI sidebar: page relevance:", d.about ? "kept" : "left out", "—", d.why);
      }
      logEl.append(userMsg(entry, pageAtt));
      settle?.();
      if (!chatTitle) {
        chatTitle = snap.label.slice(0, 60);
        updateTitle();
      }
      if (snap.manage) {
        tabSnap = snapshotTabs();
      }
      renderPills(); // (the answer's block scrolls your message into place when it joins the chat)
      if (firstMessage && !page) {
        if (srcUrl() && snap.usePage) {
          startFirst(entry);
          return;
        } // the page is included: read it first
        // The page was left out on purpose (or there is none): don't read it, and don't slip it in later as an attachment
        // (it used to be read anyway and added as a card, so the next message carried the page you had excluded).
        page = { none: true, title: "", url: "", text: "" };
        pageRefPromoted = true;
        renderPills();
      }
      convo.push(entry);
      generate();
    }
    const runSkill = (s) => submit({ text: s.prompt || pref("prompt", DEFAULT_PROMPT), label: s.name });

    // ----- history -----
    function saveChat() {
      if (!keepHistory() || !convo.length) {
        return;
      }
      if (!chatId) {
        chatId = "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        nameTab();
      }
      const strip = (r) => ({
        kind: r.kind,
        label: r.label,
        url: r.url,
        text: r.kind === "image" || r.kind === "pdf" ? "" : (r.text || "").slice(0, 2500),
      });
      store.upsert({
        id: chatId,
        ts: Date.now(),
        title: chatTitle || "Chat",
        url: page?.url || srcUrl() || "",
        page:
          page && !page.none
            ? {
                title: page.title,
                url: page.url,
                text: page.text.slice(0, 20000),
                links: (page.links || []).slice(0, 60).map((l) => ({ ...l, ctx: (l.ctx || "").slice(0, 140) })),
                youtube: !!page.youtube,
                seconds: page.seconds,
                chapters: page.chapters,
              }
            : null,
        msgs: convo.map((m) =>
          m.role === "user"
            ? {
                role: "user",
                content: m.content,
                label: m.label,
                formats: m.formats,
                refs: (m.refs || []).map(strip),
                pageContext: m.pageContext,
                web: m.web,
              }
            : {
                role: "assistant",
                content: m.content,
                sources: m.sources,
                queries: m.queries,
                numbered: m.numbered,
                memUsed: m.memUsed,
                pics: m.pics,
                picsTop: m.picsTop,
              }
        ),
      });
    }
    // the old conversation fades out and the new one fades in, as one piece (its messages don't each animate in again)
    function swapLog(fill) {
      hideCite(true);
      if (!motionOK() || !logEl?.isConnected) {
        fill();
        return;
      }
      logEl.getAnimations?.().forEach((a) => a.cancel());
      logEl.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 110,
        easing: "ease-out",
        fill: "forwards",
      }).onfinish = () => {
        fill();
        const fade = logEl.animate(
          [
            { opacity: 0, transform: "translateY(6px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 260, easing: EASE }
        );
        fade.onfinish = () => logEl.getAnimations?.().forEach((a) => a.cancel());
      };
    }
    function loadChat(c) {
      swapLog(() => loadChatNow(c));
    }
    function loadChatNow(c) {
      newChat(false);
      logEl.replaceChildren();
      chatId = c.id;
      chatTitle = c.title || "Chat";
      updateTitle();
      // (saved: a chat from the history keeps the page it was about, unless that page is the one in front of you)
      page = c.page ? { ...c.page, saved: true } : { none: true, title: "", url: "", text: "" };
      if (page.text) {
        page.context = condense(page.text, chunkSize());
      }
      convo = c.msgs.map((m) => ({ ...m }));
      pageRefPromoted = convo.some((m) => m.role === "user" && m.pageContext !== undefined);
      if (pageRefPromoted && !page.none && convo.find((m) => m.role === "user")?.pageContext !== false) {
        refs.push({
          id: ++refSeq,
          kind: "tab",
          pageSource: true,
          label: page.title || hostOf(page.url),
          url: page.url,
          image: full ? "page-icon:" + page.url : src.image,
          text: page.text,
        });
      }
      started = true;
      const seek =
        page.youtube && ytId(page.url) === ytId(srcUrl() || "") ? (s) => seekVideo(src.linkedBrowser, s) : null;
      for (const m of convo) {
        if (m.role === "user") {
          const u = userMsg(m, null);
          u.classList.add("zia-ai-noanim");
          logEl.append(u);
          continue;
        }
        const block = h(
          "div",
          { className: "zia-ai-msg zia-ai-ai zia-ai-noanim" },
          h("div", { className: "zia-ai-answer" })
        );
        renderMd(block.firstChild, extractActions(m.content).text, seek, Infinity, citesOf(m));
        blockEntry.set(block, m);
        showPictures(block, m.pics, m.picsTop);
        const srow = sourcesRow(m);
        if (srow) {
          block.append(srow);
        }
        if (m.memUsed) {
          block.append(memNotice(block, m.memUsed));
        }
        block.append(actionsRow(block, !!m.partial));
        logEl.append(block);
      }
      lastKey = srcKey();
      renderPills();
      scrollDown(false);
      focusInput();
    }

    // ----- sheets (history, skills) laid over the conversation -----
    function closeSheet() {
      const wasSetup = sheetEl?.dataset.onb; // leaving the setup guide any way counts as done
      sheetEl?.remove();
      sheetEl = null;
      panel?.classList.remove("zia-ai-sheeted");
      if (wasSetup) {
        try {
          Services.prefs.setBoolPref(PREF + "setupdone", true);
        } catch {}
      }
    }
    function openSheet(title, ...body) {
      closeSheet();
      closeHMenu();
      closePicker();
      sheetEl = h(
        "div",
        { className: "zia-ai-sheet" },
        h(
          "div",
          { className: "zia-ai-sheet-head" },
          h("span", { textContent: title }),
          h("button", { className: "zia-ai-icon", title: "Close", onclick: closeSheet }, icon("close"))
        ),
        ...body
      );
      panel.classList.add("zia-ai-sheeted");
      panel.append(sheetEl);
      return sheetEl;
    }
    // (asked as the Library asks, before anything goes for good)
    function sureToDelete(title, text, button = "Delete") {
      const { prompt } = Services;
      const at = Services.wm.getMostRecentWindow("navigator:browser") || window;
      const buttons = prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING + prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_CANCEL;
      return prompt.confirmEx(at, title, text, buttons, button, null, null, null, {}) === 0;
    }
    async function openHistory() {
      const q = h("input", { type: "text", placeholder: "Search chats" });
      const listEl = h("div", { className: "zia-ai-sheet-body" });
      openSheet("Chat history", h("div", { className: "zia-ai-search" }, icon("search"), q), listEl);
      let chats = IS_PRIVATE ? [] : await store.chats();
      const row = (c) =>
        h(
          "div",
          {
            className: "zia-ai-row-item",
            onclick: () => {
              closeSheet();
              loadChat(c);
            },
          },
          h(
            "div",
            { className: "zia-ai-row-main" },
            h("div", { className: "zia-ai-row-title", textContent: c.title || "Chat" }),
            h("div", { className: "zia-ai-row-sub", textContent: [hostOf(c.url), timeAgo(c.ts)].filter(Boolean).join(" · ") })
          ),
          h(
            "button",
            {
              className: "zia-ai-icon",
              title: "Delete chat",
              onclick: (e) => {
                e.stopPropagation();
                if (!sureToDelete("Delete Chat", `Delete “${c.title || "Chat"}”? It can't be brought back.`)) {
                  return;
                }
                chats = chats.filter((x) => x.id !== c.id);
                store.remove(c.id);
                paint();
              },
            },
            icon("trash")
          )
        );
      const paint = () => {
        const t = q.value.trim().toLowerCase();
        const rows = chats.filter(
          (c) =>
            !t ||
            (c.title || "").toLowerCase().includes(t) ||
            (c.url || "").toLowerCase().includes(t) ||
            c.msgs.some((m) => (m.content || "").toLowerCase().includes(t))
        );
        listEl.replaceChildren(
          ...(rows.length
            ? rows.map(row)
            : [
                h("div", {
                  className: "zia-ai-empty-note",
                  textContent: t
                    ? "No chats match."
                    : IS_PRIVATE
                      ? "Chats aren't saved in private windows."
                      : keepHistory()
                        ? "No saved chats yet."
                        : "Chat history is turned off in Zia's settings.",
                }),
              ])
        );
        if (chats.length && !t) {
          listEl.append(
            h("button", {
              className: "zia-ai-mini",
              textContent: "Clear all history",
              onclick: () => {
                if (!sureToDelete("Clear All History", "Delete every saved chat? They can't be brought back.", "Delete All")) {
                  return;
                }
                chats = [];
                store.clear();
                paint();
              },
            })
          );
        }
      };
      q.addEventListener("input", paint);
      q.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          closeSheet();
          focusInput();
        }
      });
      paint();
      q.focus();
    }
    function openSkills(startNew) {
      const body = h("div", { className: "zia-ai-sheet-body" });
      openSheet("Skills", body);
      const skillRow = (s, mine) =>
        h(
          "div",
          {
            className: "zia-ai-row-item",
            onclick: () => {
              closeSheet();
              pickSkill(s);
            },
          },
          h(
            "div",
            { className: "zia-ai-row-main" },
            h("div", { className: "zia-ai-row-title", textContent: s.name }),
            h("div", {
              className: "zia-ai-row-sub",
              textContent: (s.prompt || pref("prompt", DEFAULT_PROMPT)).slice(0, 90),
            })
          ),
          ...(mine
            ? [
                h(
                  "button",
                  {
                    className: "zia-ai-icon",
                    title: "Edit",
                    onclick: (e) => {
                      e.stopPropagation();
                      form(s);
                    },
                  },
                  icon("edit")
                ),
                h(
                  "button",
                  {
                    className: "zia-ai-icon",
                    title: "Delete",
                    onclick: (e) => {
                      e.stopPropagation();
                      if (!sureToDelete("Delete Skill", `Delete “${s.name}”? It can't be brought back.`)) {
                        return;
                      }
                      store.saveSkills(store.skills().filter((x) => x.id !== s.id)).then(paint);
                    },
                  },
                  icon("trash")
                ),
              ]
            : [])
        );
      const paint = () => {
        const mine = store.skills();
        body.replaceChildren(
          h("button", { className: "zia-ai-btn", textContent: "＋ New skill", onclick: () => form(null) }),
          h("div", { className: "zia-ai-menu-sep", textContent: "Your skills" }),
          ...(mine.length
            ? mine.map((s) => skillRow(s, true))
            : [
                h("div", {
                  className: "zia-ai-note",
                  textContent: "Nothing yet. A skill is a saved prompt you can run on any page with /.",
                }),
              ]),
          h("div", { className: "zia-ai-menu-sep", textContent: "Built in" }),
          ...(isVid() ? YT_SKILLS : SKILLS).map((s) => skillRow(s, false))
        );
      };
      const form = (s) => {
        const name = h("input", { type: "text", value: s?.name || "", placeholder: "e.g. Draft a reply" });
        const prompt = h("textarea", {
          value: s?.prompt || "",
          placeholder: "What should it do? e.g. Write a friendly, concise reply to this email in my voice.",
        });
        const draft = h("button", {
          className: "zia-ai-btn",
          textContent: "✦ Write it for me",
          title: "Describe what you want in a sentence, then let the model write the skill",
          onclick: async () => {
            const d = prompt.value.trim() || name.value.trim();
            if (!d) {
              prompt.focus();
              return;
            }
            if (!llmReady()) {
              prompt.placeholder = "Check that the AI server is running, then try again.";
              return;
            }
            draft.disabled = true;
            draft.textContent = "Writing…";
            try {
              const out = await askOnce(
                'You turn a user\'s one-line idea into a reusable AI skill for a browser sidebar that can see the current page. Reply with ONLY JSON: {"name": "2-3 word title", "prompt": "clear instructions for the assistant, second person, under 80 words"}.',
                d
              );
              const j = JSON.parse(out.replace(/```json|```/g, "").trim());
              if (j.name) {
                name.value = String(j.name).slice(0, 40);
              }
              if (j.prompt) {
                prompt.value = String(j.prompt);
              }
            } catch (e) {
              prompt.placeholder = "Couldn't draft that. Write the instructions yourself.";
            }
            draft.disabled = false;
            draft.textContent = "✦ Write it for me";
          },
        });
        const save = h("button", {
          className: "zia-ai-btn zia-ai-primary",
          textContent: "Save skill",
          onclick: async () => {
            const n = name.value.trim(),
              p = prompt.value.trim();
            if (!n || !p) {
              name.focus();
              return;
            }
            const list = store.skills().filter((x) => x.id !== s?.id);
            list.push({ id: s?.id || "u" + Date.now().toString(36), name: n.slice(0, 40), prompt: p });
            await store.saveSkills(list);
            paint();
          },
        });
        body.replaceChildren(
          h(
            "div",
            { className: "zia-ai-form" },
            h("label", { textContent: "Name" }),
            name,
            h("label", { textContent: "Instructions" }),
            prompt,
            h(
              "div",
              { className: "zia-ai-edit-row" },
              draft,
              h("button", { className: "zia-ai-btn", textContent: "Cancel", onclick: paint }),
              save
            )
          )
        );
        name.focus();
      };
      if (startNew === true) {
        form(null);
      } else {
        paint();
      }
    }

