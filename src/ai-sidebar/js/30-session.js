  // ---------- per-tab session ----------
  // host: where the chat goes when it has the whole tab (43b-full-chat.js). Without one it's in the sidebar, beside the page.
  function makeSession(src, host = null) {
    const full = !!host;
    let panel,
      logEl,
      input,
      sendBtn,
      pillsEl,
      cardsEl,
      webBtnEl,
      composerEl,
      glow = null, // the light round it while there are words in it
      titleEl,
      modelBtnEl,
      sheetEl = null,
      hmenuEl = null,
      hmenuKind = "";
    let reopening = false; // a tab's chat being fetched from the saved ones
    const openedAt = performance.now();
    let started = false,
      busy = false,
      generating = false,
      stopped = false,
      closed = false,
      userHidden = false,
      wantFocus = false;
    let page = null,
      convo = [],
      refs = [],
      ctrl = null,
      gen = 0,
      refSeq = 0,
      chatId = null,
      chatTitle = "",
      pageRefPromoted = false;
    // links found on Notion pages opened during this chat ("open the Hiring plan page" works after a page that lists it was read)
    let trail = [];
    // NYT games: what code worked out for this answer (a safe hint, or the answers already given, for a question about them)
    let puzzleFacts = "",
      toldAnswers = "";
    let translating = null; // the last thing translated in parts, for "carry on"
    let webDown = false; // this answer was meant to use the web, and the search didn't work
    let foundNothing = false; // it did work, and none of what it found was about the question
    let aboutYou = false; // they're asking about themselves: Memory has it, or nobody does
    let plainFact = false; // a short question, and one of the pages found has all of it
    let onPageBefore = false; // this answer is about the page you came from: the one that's open now stays out of it
    let tableNote = "",
      compareNote = ""; // for this answer: a sum worked out from a table, and the comparison already shown above it
    const pagePills = new WeakMap(); // user message -> its page pill in the log (dimmed when the page was left out)
    let usePage = true,
      skill = null,
      formats = [],
      manage = false,
      webOn = false; // webOn: the globe button
    // Memory: memChat is the switch in the header (off: this chat neither uses nor adds to it), memAsk is @Memory for the next message,
    // and memFacts / memPages are what goes with the answer being written
    let memChat = true,
      memAsk = false,
      memFacts = "",
      memPages = "",
      memBtnEl = null;
    let memSent = [],
      memFound = [],
      memJustSaved = null; // for this answer: the facts sent, the pages found, what "remember…" saved
    const useMemory = () => memoryOn() && memChat;
    let lastAutoKey = ""; // the page that was last summarized automatically
    let queue = [],
      drainAfter = false,
      tabSnap = [],
      lastKey = "";
    const reading = new Set(); // tab / link reads still in flight
    let picker = null,
      linkCache = { key: "", links: [], pending: false }; // the tab & link picker, and the page's links read ahead of time
    let members = [src]; // all tabs this chat spans — >1 when opened over a split view
    let self = null,
      noteEl = null,
      noteTimer = null,
      pop = null,
      webStatusEl = null,
      webOffTimer = null,
      webOrb = null; // the button's dotted globe
    const isMember = (t) => t === src || members.includes(t);

    const srcUrl = () => {
      const uri = src.linkedBrowser?.currentURI;
      return uri && /^https?$/.test(uri.scheme) ? uri.spec : null;
    };
    // identity of the current page: the YouTube video id when on YouTube, else the URL minus its
    // #hash. Changes only when you actually move to a different page/video (not on seeks or #jumps).
    const srcKey = () => {
      const u = srcUrl();
      return u ? ytId(u) || u.split("#")[0] : "";
    };
    const isVid = () => !!ytId(srcUrl() || "");
    const hasContent = () => !!(input?.value.trim() || refs.some((r) => !r.pageSource) || skill); // the page card alone (it stays attached) isn't a message
    // The page card that the chat adds by itself after your first message, and the panes of a split view, are not something you are
    // about to send. Counting them made the button show "send" (and queue an empty message) instead of pause while an answer was being written.
    const hasNewContent = () => !!(input?.value.trim() || refs.some((r) => !r.pageSource && !r.locked) || skill);
    const nearBottom = () => logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 80;
    const scrollDown = (smooth) => logEl?.scrollTo({ top: logEl.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    // Like most chat apps now: when you send, your message moves to the top of the chat and the answer is written below it in
    // space kept free for it, so the view doesn't jerk down a line at a time while it streams. A long answer simply carries on below
    // the fold (the arrow brings you down), and you can read from its start.
    function placeTurn(block) {
      const ub = block.previousElementSibling;
      if (!logEl || !ub?.classList.contains("zia-ai-ug")) {
        scrollDown(true);
        return;
      }
      const cs = getComputedStyle(logEl);
      const padT = parseFloat(cs.paddingTop) || 0,
        padB = parseFloat(cs.paddingBottom) || 0,
        gap = parseFloat(cs.rowGap) || 0;
      block._room = Math.max(0, Math.floor(logEl.clientHeight - padT - padB - ub.getBoundingClientRect().height - gap));
      fitRoom();
      const top = logEl.scrollTop + ub.getBoundingClientRect().top - logEl.getBoundingClientRect().top - padT;
      logEl.scrollTo({ top: Math.max(0, top), behavior: motionOK() ? "smooth" : "auto" });
    }
    // the room kept for the newest answer leaves space for messages queued underneath it, so they stay in view
    function fitRoom() {
      const b = [...(logEl?.querySelectorAll(".zia-ai-ai") || [])].pop();
      if (!b || b._room == null) {
        return;
      }
      const gap = parseFloat(getComputedStyle(logEl).rowGap) || 0;
      let queued = 0;
      for (const q of logEl.querySelectorAll(".zia-ai-queued")) {
        queued += q.getBoundingClientRect().height + gap;
      }
      b.style.minHeight = Math.max(0, b._room - queued) + "px";
    }
    // an answer block joins the chat (after its question)
    function appendTurn(block) {
      logEl.querySelectorAll(".zia-ai-ai").forEach((b) => {
        if (b !== block) {
          b.style.minHeight = "";
          b._room = null;
        }
      }); // only the newest answer keeps room
      logEl.append(block);
      placeTurn(block);
    }
    // grows and shrinks with what you type, easing between heights instead of jumping a line at a time
    // (at once: no easing, for when it's the sidebar that changed and not the words)
    const autosize = (atOnce) => {
      if (!input) {
        return;
      }
      syncGlow();
      const h0 = input.getBoundingClientRect().height;
      input.style.transition = "none";
      input.style.height = "auto";
      const sh = input.scrollHeight;
      if (!(sh > 0)) {
        input.style.height = "";
        return;
      }
      const target = Math.min(sh, 140);
      if (!h0 || Math.abs(target - h0) < 1 || atOnce === true || !motionOK()) {
        input.style.height = target + "px";
        return;
      }
      input.style.height = h0 + "px";
      void input.offsetHeight;
      input.style.transition = `height 0.2s ${EASE}`;
      input.style.height = target + "px";
      input._settleAt = performance.now() + 220;
    };
    const pageIcon = () => (full ? "" : src.image);
    // (sent, the words are gone from the box, and the light with them: the pill has it next, 27-activity.js)
    function syncGlow() {
      const typed = !!input.value.trim();
      if (typed) {
        glow?.wear([pageIcon()]);
      }
      glow?.set(typed);
    }
    let lastSendMode = "";
    function updateSend() {
      if (!sendBtn) {
        return;
      }
      const pauseMode = busy && !hasNewContent();
      const mode = pauseMode ? "pause" : "send";
      sendBtn.replaceChildren(icon(mode));
      if (mode !== lastSendMode) {
        lastSendMode = mode;
        bump(
          sendBtn.firstChild,
          [
            { opacity: 0, transform: "scale(0.6)" },
            { opacity: 1, transform: "none" },
          ],
          200
        );
      }
      const pausing = busy && stopped; // clicked, waiting for the answer to wind down
      sendBtn.classList.toggle("zia-ai-pausing", pausing);
      sendBtn.title = pausing
        ? "Pausing…"
        : pauseMode
          ? "Pause. You can resume it afterwards"
          : busy
            ? "Queue this message"
            : "Send";
      sendBtn.disabled = !busy && !hasContent();
    }
    const setBusy = (b) => {
      busy = b;
      panel?.classList.toggle("zia-ai-working", b);
      updateSend();
      syncWebOrb();
    };
    const updateTitle = () => {
      if (titleEl) {
        titleEl.textContent = chatTitle || (isVid() ? "Video chat" : "Chat");
      }
      nameTab();
    };
    // Focus the textarea reliably: when the sidebar opens from a shortcut, keyboard focus is still in
    // the web content (a separate focus scope), so also blur the content browser and raise the window.
    function focusInput() {
      if (!input) {
        return;
      }
      wantFocus = true;
      const go = () => {
        if (closed || !panel || panel.hidden) {
          return;
        }
        if (full && (src !== gBrowser.selectedTab || (wantFocus === "later" && gURLBar?.focused))) {
          return;
        } // a chat in a tab behind this one, or you've gone on to the address bar meanwhile
        try {
          gBrowser.selectedBrowser?.blur?.();
        } catch (e) {}
        try {
          window.focus();
        } catch (e) {}
        try {
          input.focus({ preventScroll: true });
        } catch (e) {}
      };
      go();
      if (full) {
        wantFocus = "later";
      }
      requestAnimationFrame(go);
      for (const ms of [60, 200, 400]) {
        setTimeout(go, ms);
      }
    }

    // ----- text selected on the page becomes a pill in the composer -----
    let mm = null;
    const onSelection = (m) => {
      if (panel && !panel.hidden && !closed && bool("attachselection", true)) {
        addRef(m.data?.text);
      }
    };
    // (a tab that was asleep, or came from another window, has a new one: listening to the old one, selections never arrived)
    function watchSelection() {
      if (full) {
        return;
      } // no page to select anything on
      const now = src.linkedBrowser?.messageManager;
      if (!now || now === mm) {
        return;
      }
      try {
        mm?.removeMessageListener(SEL_MSG, onSelection);
      } catch {}
      mm = now;
      try {
        mm.loadFrameScript(
          "data:application/javascript;charset=utf-8," +
            encodeURIComponent(
              `if (typeof __ziaAiSel === "undefined") { var __ziaAiSel = true; (${selectionWatcher.toString()})(); }`
            ),
          true
        );
        mm.addMessageListener(SEL_MSG, onSelection);
      } catch (e) {
        console.warn("[Zia] AI sidebar: selection watcher failed", e);
      }
    }
    watchSelection();

    const pageData = () => {
      const url = srcUrl();
      if (!url) {
        return null;
      }
      let label = src.label || url;
      if (/youtube\.com$|youtu\.be$/.test(hostOf(url))) {
        label = label.replace(/\s*[-–—]\s*YouTube\s*$/, "");
      }
      return { url, label, image: src.image };
    };

    // The current page starts as a toggle card. Once the first send has captured the page,
    // it becomes an ordinary removable tab attachment for the next message.
    function currentPageCard(pd) {
      const el = card(
        { label: pd.label, sub: hostOf(pd.url) || "Current page", image: pd.image, ico: "page", tip: pd.url },
        null
      );
      el.classList.add("zia-ai-page-toggle");
      el.classList.toggle("zia-ai-off", !usePage);
      const toggle = () => {
        if (!started) {
          usePage = !usePage;
          renderPills();
        }
      };
      const minBtn = h(
        "button",
        {
          className: "zia-ai-page-min",
          type: "button",
          title: usePage
            ? "Minimise: leave this page out of the first message"
            : "Add this page back to the first message",
          onclick: (e) => {
            e.stopPropagation();
            toggle();
          },
        },
        icon(usePage ? "minus" : "plus")
      );
      minBtn.setAttribute(
        "aria-label",
        usePage ? "Page included. Click to leave it out." : "Page left out. Click to include it."
      );
      minBtn.setAttribute("aria-pressed", String(!usePage));
      el.append(minBtn);
      return el;
    }
    // Cards and pills are patched, not rebuilt: tabs report changes (title, icon, loading) many times a second while a page loads, and
    // rebuilding replayed every card's entrance animation and reloaded its picture each time.
    function renderPills() {
      if (!pillsEl) {
        return;
      }
      const pd = pageData();
      const cardItems = [];
      // before the first message, the page is a switch card (a new page is a new card; a title or icon that changes while the same
      // page loads is updated in place). After it, the page is one of the refs below, removable like any other tab.
      if (!started && pd) {
        cardItems.push({
          key: "page",
          sig: JSON.stringify([pd.url.split("#")[0], usePage]),
          make: () => currentPageCard(pd),
        });
      }
      for (const r of refs) {
        const meta = refMeta(r);
        cardItems.push({
          key: "r" + r.id,
          sig: JSON.stringify(meta),
          make: () =>
            card(
              meta,
              r.locked
                ? null
                : () => {
                    refs = refs.filter((x) => x.id !== r.id);
                    renderPills();
                  }
            ),
        });
      }
      patchList(cardsEl, cardItems);
      const pc = pd && cardsEl.querySelector(".zia-ai-page-toggle");
      if (pc) {
        pc.title = pd.url;
        const t = pc.querySelector(".zia-ai-card-title"),
          sub = pc.querySelector(".zia-ai-card-sub");
        if (t && t.textContent !== pd.label) {
          t.textContent = pd.label;
        }
        if (sub) {
          sub.textContent = hostOf(pd.url) || "Current page";
        }
        const th = pc.querySelector(".zia-ai-card-thumb");
        if (th && pd.image && th.firstElementChild?.getAttribute?.("src") !== pd.image) {
          th.replaceChildren(
            h("img", {
              className: "zia-ai-card-fav",
              src: pd.image,
              onerror: (e) => e.target.replaceWith(icon("page")),
            })
          );
        }
      }
      const pillItems = [];
      if (skill) {
        const sk = skill;
        pillItems.push({
          key: "skill",
          sig: sk.id + "|" + sk.name,
          make: () =>
            pill(
              { label: sk.name, ico: "spark" },
              () => {
                skill = null;
                renderPills();
              },
              "zia-ai-skillpill"
            ),
        });
      }
      for (const f of formats) {
        pillItems.push({
          key: "fmt-" + f.id,
          sig: f.id,
          make: () =>
            pill({ label: "@" + f.name, ico: "edit", tip: f.hint }, () => {
              formats = formats.filter((x) => x !== f);
              renderPills();
            }),
        });
      }
      if (manage) {
        pillItems.push({
          key: "manage",
          sig: "manage",
          make: () =>
            pill({ label: "Manage tabs", ico: "folder" }, () => {
              manage = false;
              renderPills();
            }),
        });
      }
      if (memAsk) {
        pillItems.push({
          key: "mem",
          sig: "mem",
          make: () =>
            pill({ label: "Memory", ico: "memory", tip: "Searches your memory for this message" }, () => {
              memAsk = false;
              renderPills();
            }),
        });
      }
      patchList(pillsEl, pillItems);
      const hasPageContext = started ? refs.some((r) => r.pageSource) : usePage;
      if (input) {
        input.placeholder =
          isVid() && hasPageContext
            ? "Ask a question about this video..."
            : hasPageContext && pd
              ? "Ask a question about this page..."
              : "Ask anything...";
      }
      updateSend();
      updateWebBtn();
      syncPicker();
    }

    function addRef(text) {
      if (!text || text.length < 2) {
        return;
      }
      // growing/shrinking the same selection replaces its pill instead of stacking
      const i = refs.findIndex(
        (r) => (r.kind || "text") === "text" && (r.text.includes(text) || text.includes(r.text))
      );
      if (i >= 0) {
        refs[i] = { id: refs[i].id, kind: "text", text };
      } else {
        refs.push({ id: ++refSeq, kind: "text", text });
      }
      while (refs.length > MAX_REFS) {
        const k = refs.findIndex((r) => !r.locked);
        if (k < 0) {
          break;
        }
        refs.splice(k, 1);
      }
      renderPills();
    }
    function addContext(item) {
      if (!item || !item.text || !item.text.trim()) {
        return;
      }
      refs.push({ id: ++refSeq, ...item });
      while (refs.length > MAX_REFS) {
        const i = refs.findIndex((r) => !r.locked);
        if (i < 0) {
          break;
        }
        refs.splice(i, 1);
      }
      renderPills();
    }

    // small transient line under the pills for add-context status
    function clearNote() {
      clearTimeout(noteTimer);
      if (noteEl) {
        settleAfter(foldOut(noteEl));
        noteEl = null;
      }
    }
    // the message box is on its way to a new height for this long: the chat above is put right once, at the end (41, measure)
    function settleAfter(ms) {
      if (input && ms) {
        input._settleAt = Math.max(input._settleAt || 0, performance.now() + ms + 20);
      }
    }
    function flashNote(msg, sticky) {
      if (!pillsEl) {
        return;
      }
      clearTimeout(noteTimer);
      if (noteEl) {
        // ("Capturing…" to how it went: the words change where they are)
        noteEl.textContent = msg;
        bump(noteEl, [{ opacity: 0 }, { opacity: 1 }], 200);
      } else {
        noteEl = h("div", { className: "zia-ai-addnote", textContent: msg });
        pillsEl.after(noteEl);
        settleAfter(foldIn(noteEl));
      }
      if (!sticky) {
        noteTimer = setTimeout(clearNote, 3200);
      }
    }

