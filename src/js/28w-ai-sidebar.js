  // ---------- AI sidebar: a chat beside the page, opened with Cmd/Ctrl+E. It began as Zen AI
  // Sidebar (by Kibben) and is Zia's own part now: its script and stylesheet are built from
  // src/ai-sidebar/ into ai-sidebar/, and loaded from here, only while it's on, so its switch
  // in Zia's settings starts and stops it straight away. Its settings and files keep the names
  // they have in the mod on its own (mod.dia-sidebar.*), so models, chats and memory carry over.
  const AI_SIDEBAR_PREF = "zia.features.ai-sidebar";
  const AI_SIDEBAR_URL = "chrome://sine/content/zia/ai-sidebar/ai-sidebar";

  // A chat with a tab to itself, from the address bar's Chat row (src/ai-sidebar/js/43b-full-chat.js).
  // The address bar, split panes and hover cards show it by name, as they do an easel.
  const AI_CHAT_PAGE = "chrome://sine/content/zia/ai-sidebar/chat.html";
  function isChatURI(uri) {
    try {
      return !!uri?.spec?.startsWith(AI_CHAT_PAGE);
    } catch (err) {
      return false;
    }
  }
  // its address as it's shown: chat/ and its name
  function chatAddress(spec) {
    if (!spec.startsWith(AI_CHAT_PAGE) || !window.gBrowser) {
      return null;
    }
    const tab = gBrowser.tabs.find((one) => one.linkedBrowser?.currentURI?.spec === spec);
    const name = (tab?.linkedBrowser.contentTitle || "").trim();
    return name ? `chat/${name}` : "chat";
  }

  // The mod installed on its own as well: both would answer Cmd+E, side by side, so with Zia's
  // on that one is stopped, now or as soon as it starts (either may load first). It's back
  // after a restart with Zia's off.
  function replaceAiSidebarMod() {
    const stop = (api) => {
      try {
        api?.destroy?.();
      } catch (err) {
        noteError("ai sidebar: the mod", err);
      }
    };
    const hold = () => {
      let there = null;
      Object.defineProperty(window, "__diaSidebar", {
        configurable: true,
        get: () => there,
        set: (api) => {
          there = api;
          // (once it has finished starting; stopping, it deletes this property too)
          setTimeout(() => {
            stop(api);
            if (replacing && !Object.getOwnPropertyDescriptor(window, "__diaSidebar")) {
              hold();
            }
          });
        },
      });
    };
    let replacing = true;
    stop(window.__diaSidebar);
    hold();
    return () => {
      replacing = false;
      delete window.__diaSidebar;
    };
  }

  function watchAiSidebar() {
    let letModBack = null;
    const { AUTHOR_SHEET } = Ci.nsIDOMWindowUtils;
    const sync = () => {
      const on = featureOn("ai-sidebar");
      if (on === !!letModBack) {
        return;
      }
      if (!on) {
        safely("ai sidebar: library", () => syncChatLibrary(false));
        window.ziaAiSidebar?.destroy();
        window.windowUtils.removeSheetUsingURIString(`${AI_SIDEBAR_URL}.css`, AUTHOR_SHEET);
        delete window.ziaAiOrb;
        letModBack();
        letModBack = null;
        return;
      }
      letModBack = replaceAiSidebarMod();
      // (its web button and its steps have the loading tab's orb: 27c-orb.js there. None with Ultra off)
      window.ziaAiOrb = (canvas, options) => (ultraOn() ? ziaOrb(canvas, options) : null);
      try {
        // (an author sheet, not the user sheet chrome.css is: its plain rules have to win over
        // the browser's own, as any part of the window's do)
        window.windowUtils.loadSheetUsingURIString(`${AI_SIDEBAR_URL}.css`, AUTHOR_SHEET);
        Services.scriptloader.loadSubScript(`${AI_SIDEBAR_URL}.js`, window);
      } catch (err) {
        console.error("[Zia] Couldn't load the AI sidebar:", err);
      }
      safely("ai sidebar: library", () => syncChatLibrary(chatLibrary.wanted()));
    };
    watchPrefs(AI_SIDEBAR_PREF, sync);
    sync();
  }

