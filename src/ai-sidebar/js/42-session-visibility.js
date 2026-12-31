    // ----- visibility: the sidebar shows only while its tab (or a split sibling) is on screen -----
    function sync() {
      if (!panel || closed) {
        return;
      }
      if (full) {
        // it's in its tab, and comes and goes with it
        if (panel.hidden) {
          panel.hidden = false;
          autosize();
        }
        return;
      }
      watchSelection();
      const want = !userHidden && isMember(gBrowser.selectedTab) && tabHasPage(gBrowser.selectedTab);
      if (!want && userHidden && closingDock()) {
        updateDock();
        return;
      } // sliding out: it's hidden when the slide ends
      const was = panel.hidden;
      panel.hidden = !want;
      if (want && was) {
        autosize();
        if (wantFocus) {
          focusInput();
        }
      }
      updateDock();
    }
    // hiding on purpose (the shortcut, the button, the close button) slides the chat out
    function dismiss() {
      userHidden = true;
      hideCite(true);
      closePop();
      closePicker();
      closeHMenu();
      animateDock = false;
      if (!(motionOK() && dock && !dock.hidden && !dock.classList.contains("zia-ai-float"))) {
        sync();
        return;
      }
      animateDockOut(
        () => {
          if (userHidden && panel) {
            panel.hidden = true;
          }
        },
        () => !closed && !userHidden && isMember(gBrowser.selectedTab)
      );
      syncButton();
    }
    function restore() {
      userHidden = false;
      animateDock = true;
      sync();
      animateDock = false;
      focusInput();
      renderEmpty();
    }

    function close(immediate) {
      if (closed) {
        return;
      }
      closed = true;
      if (!immediate) {
        animateDock = true;
      }
      hideCite(true);
      gen++;
      ctrl?.abort();
      webOrb?.destroy();
      webOrb = null;
      closePop();
      closePicker();
      closeHMenu();
      try {
        mm?.removeMessageListener(SEL_MSG, onSelection);
      } catch {}
      (full ? fullChats : sessions).delete(src);
      panel?.remove();
      host?.remove();
      if (full) {
        try {
          src.linkedBrowser.contentDocument.documentElement.removeAttribute("chatting");
        } catch {} // (the tab has gone, or gone on to a web page)
      }
      updateDock();
      animateDock = false;
    }

    // ----- a chat with a tab to itself (43b-full-chat.js) -----
    // The tab goes by the chat's name, and its address says which saved chat it is, so it's the same one after a restart
    function nameTab() {
      if (!full || closed || reopening) {
        return;
      }
      try {
        const doc = src.linkedBrowser.contentDocument;
        if (!isChatPage(doc?.documentURIObject)) {
          return;
        }
        doc.documentElement.setAttribute("chatting", ""); // (its own words, for when there's no chat over it, are put away)
        doc.title = chatTitle || "New chat";
        const at = CHAT_PAGE + (chatId ? "#" + chatId : "");
        if (doc.documentURI !== at) {
          doc.defaultView.history.replaceState(null, "", at);
        }
      } catch (e) {
        console.warn("[Zia] AI sidebar: naming a chat's tab", e);
      }
    }
    // the saved chat this tab had before a restart, a reload or a move to another window
    async function reopen(id) {
      reopening = true;
      open();
      const saved = await store
        .chats()
        .then((list) => list.find((c) => c.id === id))
        .catch(() => null);
      reopening = false;
      if (closed || started) {
        nameTab();
        return;
      }
      if (saved) {
        loadChatNow(saved);
      } else {
        renderEmpty();
        nameTab();
      }
    }
    // An empty chat has its message box in the middle; the first message sends it to the foot. Call before, then after.
    function composerGlide() {
      const foot = composerEl.parentNode;
      if (!logEl.querySelector(".zia-ai-empty") || performance.now() - openedAt < 300 || !motionOK()) {
        return null;
      }
      const was = foot.getBoundingClientRect().top;
      return () => {
        const by = was - foot.getBoundingClientRect().top;
        foot.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 320, easing: EASE });
      };
    }

    // a question from outside the panel (Zia's address bar). Before the chat is set up, it waits in the box
    function ask(text, opts = {}) {
      if (!bool("setupdone", false) || activeModel().noModel) {
        if (!input.value.trim()) {
          input.value = text;
          autosize();
        }
        return;
      }
      submit({ ...opts, text });
    }
    // the same, about the page: it goes with the question whatever the settings say. A chat that has left the page out makes way
    // for a new one (it stays in History)
    function askPage(text) {
      if (started && !refs.some((r) => r.pageSource) && !(busy && !page)) {
        newChat();
      }
      usePage = true;
      renderPills();
      ask(text, { aboutPage: true });
    }

    self = {
      open,
      sync,
      dismiss,
      restore,
      close,
      onNav,
      refreshAttach,
      applyAttachPref,
      refreshModel,
      refreshMemory,
      addRef,
      ask,
      askPage,
      reopen,
      nameTab,
      focusInput,
      syncWebOrb,
      get id() {
        return chatId;
      },
      // renamed in the Library
      retitle(title) {
        chatTitle = title;
        updateTitle();
      },
      startOnboarding: () => openOnboarding(),
      has: (t) => isMember(t),
      get src() {
        return src;
      },
      get visible() {
        return !!panel && !panel.hidden && !userHidden;
      }, // (still on screen while sliding out, but not "open")
    };
    return self;
  }

