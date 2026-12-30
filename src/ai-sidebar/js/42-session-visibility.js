    // ----- visibility: the sidebar shows only while its tab (or a split sibling) is on screen -----
    function sync() {
      if (!panel || closed) {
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
      closePop();
      closePicker();
      closeHMenu();
      try {
        mm?.removeMessageListener(SEL_MSG, onSelection);
      } catch {}
      sessions.delete(src);
      panel?.remove();
      updateDock();
      animateDock = false;
    }

    // a question from outside the panel (Zia's address bar). Before the chat is set up, it waits in the box
    function ask(text) {
      if (!bool("setupdone", false) || activeModel().noModel) {
        if (!input.value.trim()) {
          input.value = text;
          autosize();
        }
        return;
      }
      submit({ text });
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

