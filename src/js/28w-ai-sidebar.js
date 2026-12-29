  // ---------- AI sidebar: a chat beside the page, opened with Cmd/Ctrl+E. It began as Zen AI
  // Sidebar (by Kibben) and is Zia's own part now: its script and stylesheet are built from
  // src/ai-sidebar/ into ai-sidebar/, and loaded from here, only while it's on, so its switch
  // in Zia's settings starts and stops it straight away. Its settings and files keep the names
  // they have in the mod on its own (mod.dia-sidebar.*), so models, chats and memory carry over.
  const AI_SIDEBAR_PREF = "zia.features.ai-sidebar";
  const AI_SIDEBAR_URL = "chrome://sine/content/zia/ai-sidebar/ai-sidebar";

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

  // A loading tab's orb (28r-ultra-orb-engine.js) for the sidebar, which is a script of its own and
  // can't see it. With Ultra's effects off there is none, and the sidebar's words shimmer alone.
  // One taken out of the window is let go of by the engine itself.
  function makeAiSidebarOrbs() {
    const orbs = new Set();
    const dark = () => !root.hasAttribute("zia-light");
    const watcher = new MutationObserver(() => {
      for (const orb of orbs) {
        if (orb.canvas.isConnected) {
          orb.setDark(dark());
        } else {
          orbs.delete(orb);
        }
      }
    });
    watcher.observe(root, { attributes: true, attributeFilter: ["zia-light"] });
    return {
      orb(state, size) {
        if (!ultraOn()) {
          return null;
        }
        for (const old of orbs) {
          if (!old.canvas.isConnected) {
            orbs.delete(old);
          }
        }
        const canvas = document.createElementNS(XHTML_NS, "canvas");
        canvas.className = "zia-ai-orb";
        // (the words beside it say what's going on)
        canvas.setAttribute("aria-hidden", "true");
        const orb = ziaOrb(canvas, { state, size, dark: dark() });
        orbs.add(orb);
        return orb;
      },
      stop() {
        watcher.disconnect();
        orbs.forEach((orb) => orb.destroy());
        orbs.clear();
      },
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
        window.ziaAiSidebar?.destroy();
        window.windowUtils.removeSheetUsingURIString(`${AI_SIDEBAR_URL}.css`, AUTHOR_SHEET);
        window.ziaAiMotion?.stop();
        delete window.ziaAiMotion;
        letModBack();
        letModBack = null;
        return;
      }
      letModBack = replaceAiSidebarMod();
      window.ziaAiMotion = makeAiSidebarOrbs();
      try {
        // (an author sheet, not the user sheet chrome.css is: its plain rules have to win over
        // the browser's own, as any part of the window's do)
        window.windowUtils.loadSheetUsingURIString(`${AI_SIDEBAR_URL}.css`, AUTHOR_SHEET);
        Services.scriptloader.loadSubScript(`${AI_SIDEBAR_URL}.js`, window);
      } catch (err) {
        console.error("[Zia] Couldn't load the AI sidebar:", err);
      }
    };
    watchPrefs(AI_SIDEBAR_PREF, sync);
    sync();
  }

