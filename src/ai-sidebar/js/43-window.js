  // ---------- window-level wiring ----------
  const paneVisible = (t) => {
    const b = t?.linkedBrowser;
    if (!b) {
      return false;
    }
    if (t === gBrowser.selectedTab) {
      return true;
    }
    const box = b.closest(".browserSidebarContainer") || b;
    const cs = getComputedStyle(box);
    const r = box.getBoundingClientRect();
    return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 100 && r.height > 100;
  };
  const current = () => [...sessions.values()].find((x) => x.has(gBrowser.selectedTab));

  // open (or reveal) the sidebar on the current tab; returns its session
  function ensureSession() {
    const tab = gBrowser.selectedTab;
    if (!tabHasPage(tab)) {
      return null;
    } // no page, no sidebar
    let s = sessions.get(tab) || current();
    if (s) {
      if (!s.visible) {
        s.restore();
      }
      return s;
    }
    s = makeSession(tab);
    sessions.set(tab, s);
    s.open();
    return s;
  }
  function toggle() {
    if (stale()) {
      return;
    } // an older copy — the newest one handles the shortcut
    animateDock = true; // opening or closing on purpose: the page eases instead of snapping
    try {
      const tab = gBrowser.selectedTab;
      const s = sessions.get(tab) || current();
      if (s && s.visible) {
        popButton("close");
        return s.dismiss();
      }
      if (!tabHasPage(tab)) {
        nudgeButton();
        return;
      } // new tab, blank or internal page: nothing to chat about
      popButton("open");
      if (s) {
        return s.restore();
      } // hidden chats come back as they were
      ensureSession();
    } catch (e) {
      console.error("[Zia] AI sidebar: couldn't open the sidebar:", e);
    } finally {
      animateDock = false;
    } // only this open/close animates, never a later tab switch
  }
  // "Ask Chat about selection" from the page's context menu
  function askAbout(text) {
    if (stale() || !text) {
      return;
    }
    const s = ensureSession();
    s?.addRef(text.slice(0, 8000));
  }

  // a question typed in the address bar, about the page (Zia's "This site" button)
  function askPage(text) {
    if (stale() || !text) {
      return;
    }
    animateDock = true;
    try {
      if (!current()?.visible) {
        popButton("open");
      }
      ensureSession()?.askPage(text);
    } catch (e) {
      console.error("[Zia] AI sidebar: couldn't ask about the page:", e);
    } finally {
      animateDock = false;
    }
  }

  const onKey = (e) => {
    if (stale()) {
      return;
    }
    if (isToggleKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) {
        toggle();
      } // holding the shortcut auto-repeats — only act on the first press
    }
  };
  const syncAll = () => {
    sessions.forEach((x) => x.sync());
    syncFullChats();
    syncButton();
    updateDock();
  }; // the button reflects "is there a page?" even before any sidebar exists
  // "Run the setup guide again" in the settings. It deletes the models you added and their keys, so it asks first. Sine ticks the box
  // itself and never looks at the pref again, so the box is cleared here: left ticked, the next click would do nothing.
  function askResetSetup() {
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      for (const t of win.gBrowser?.tabs || []) {
        try {
          const b = t.linkedBrowser;
          if (!b.currentURI?.spec.startsWith("about:preferences")) {
            continue;
          }
          const row = b.contentDocument?.getElementById((PREF + "rerunsetup").replaceAll(".", "-"));
          if (row) {
            row.removeAttribute("checked");
            const box = row.querySelector("checkbox");
            if (box) {
              box.checked = false;
            }
          }
        } catch {}
      }
    }
    const at = Services.wm.getMostRecentWindow("navigator:browser") || window;
    if (
      Services.prompt.confirm(
        at,
        "Run the setup guide again?",
        "This removes the models you added, along with their API keys. Your chats and Skills stay."
      )
    ) {
      resetSetup();
    }
  }
  // forget the models you added and show the setup guide again
  async function resetSetup() {
    if (stale()) {
      return;
    }
    try {
      await store.saveModels([]);
      setPref("activemodel", HAS_APPLE ? "apple" : "");
      Services.prefs.setBoolPref(PREF + "setupdone", false);
      everyChat().forEach((x) => x.refreshModel());
      if (window === Services.wm.getMostRecentWindow("navigator:browser")) {
        ensureSession()?.startOnboarding();
      } // shows at once when a page is open, else on the next open
    } catch (e) {
      console.warn("[Zia] AI sidebar: run setup again", e);
    }
  }
  const onSelect = () => {
    syncAll();
    setTimeout(syncAll, 120);
    setTimeout(syncAll, 450);
    memWatch();
  };
  const onTabClose = (e) => {
    sessions.get(e.target)?.close(true);
    fullChats.get(e.target)?.close(true);
  };
  const onResize = () => syncAll();

  window.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", onResize);
  window.addEventListener("fullscreen", onResize);
  gBrowser.tabContainer.addEventListener("TabSelect", onSelect);
  gBrowser.tabContainer.addEventListener("TabClose", onTabClose);
  gBrowser.tabContainer.addEventListener("TabOpen", onTabOpen);
  // settings take effect immediately (side, text size, colours, search mode, URL bar button…)
  const prefObserver = {
    observe(_s, _t, data) {
      try {
        if (data === PREF + "rerunsetup") {
          // only when the box is ticked, not when it is cleared again (that used to run the reset a second time)
          if (bool("rerunsetup", false)) {
            try {
              Services.prefs.setBoolPref(PREF + "rerunsetup", false);
            } catch {}
            setTimeout(askResetSetup, 0);
          } // after Sine has finished with the click
          return;
        }
        if (/\.(?:appleengine|openafm|server|apikey)$/.test(data)) {
          afmOkAt = 0;
        } // how Apple Intelligence is reached has changed: look again
        if (data === PREF + "pcc" && !usesPcc()) {
          stopPcc();
        }
        syncAll();
        everyChat().forEach((s) => {
          s.refreshAttach();
          s.refreshModel();
        });
        applyUrlbarPref();
        if (data === PREF + "attachpage") {
          sessions.forEach((s) => s.applyAttachPref());
        }
        if (data === PREF + "memory" || data === PREF + "memorypages") {
          memWatch();
        }
        if (data === PREF + "deleteoldchats") {
          store.sweep();
        }
      } catch (e) {
        console.warn("[Zia] AI sidebar: settings", e);
      }
    },
  };
  try {
    Services.prefs.addObserver(PREF, prefObserver);
  } catch (e) {
    console.warn("[Zia] AI sidebar: settings observer", e);
  }
  try {
    Services.prefs.addObserver("zen.tabs.vertical", prefObserver);
  } catch (e) {
    console.warn("[Zia] AI sidebar: tab sidebar observer", e);
  } // follow the tab sidebar when it switches sides

  const progressListener = {
    onLocationChange(browser, webProgress) {
      try {
        if (!webProgress.isTopLevel) {
          return;
        }
        const tab = gBrowser.getTabForBrowser(browser);
        leaveFullChat(tab);
        sessions.get(tab)?.onNav(); // includes YouTube's in-page (same-document) video switches
        if (tab === gBrowser.selectedTab) {
          syncAll();
          memWatch();
        } // leaving for a new tab / internal page hides the sidebar
      } catch (e) {
        console.warn("[Zia] AI sidebar: location listener", e);
      }
    },
    onStateChange(browser, webProgress, _request, flags) {
      const { STATE_STOP, STATE_IS_NETWORK } = Ci.nsIWebProgressListener;
      if (webProgress.isTopLevel && flags & STATE_STOP && flags & STATE_IS_NETWORK && isChatPage(browser.currentURI)) {
        mountFullChat(gBrowser.getTabForBrowser(browser))?.nameTab();
      }
    },
  };
  gBrowser.addTabsProgressListener(progressListener);

