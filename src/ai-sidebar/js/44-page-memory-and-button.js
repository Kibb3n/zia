  // ---------- Memory: the pages you spend time on ----------
  // A page counts once it has been the tab in front for a few seconds, not on the way past it. Its title, its own description and its
  // opening lines are read here, and nothing is sent anywhere. Pages with a password box are left out, like sign-in pages.
  const MEMO_MSG = "zia-ai:memo";
  function memoInContent() {
    const d = content.document,
      meta = (s) => d.querySelector(s)?.getAttribute("content")?.replace(/\s+/g, " ").trim() || "";
    let text = "",
      pw = false;
    try {
      const root = d.querySelector("article") || d.querySelector("main, [role=main]") || d.body;
      text = [...(root?.querySelectorAll("p") || [])]
        .slice(0, 60)
        .map((p) => p.textContent.replace(/\s+/g, " ").trim())
        .filter((t) => t.length > 60)
        .slice(0, 4)
        .join("\n")
        .slice(0, 1500);
    } catch {}
    try {
      pw = !!d.querySelector("input[type=password]");
    } catch {}
    sendAsyncMessage("zia-ai:memo", {
      url: d.location.href,
      title: d.title,
      pw,
      text,
      desc:
        meta('meta[name="description"]') ||
        meta('meta[property="og:description"]') ||
        meta('meta[name="twitter:description"]'),
      site: meta('meta[property="og:site_name"]'),
    });
  }
  function memRead(b) {
    return new Promise((resolve) => {
      let mm = null,
        timer = 0;
      try {
        mm = b.messageManager;
      } catch {}
      if (!mm) {
        resolve(null);
        return;
      }
      const done = (v) => {
        clearTimeout(timer);
        try {
          mm.removeMessageListener(MEMO_MSG, on);
        } catch {}
        resolve(v);
      };
      const on = (m) => done(m.data);
      timer = setTimeout(() => done(null), 3000);
      try {
        mm.addMessageListener(MEMO_MSG, on);
        mm.loadFrameScript(
          "data:application/javascript;charset=utf-8," + encodeURIComponent(`(${memoInContent.toString()})()`),
          false
        );
      } catch {
        done(null);
      }
    });
  }
  const memSummary = (d) => {
    const clean = (s) =>
      String(s || "")
        .replace(/\s+/g, " ")
        .trim();
    let s = clean(d.desc);
    if (s.length < 50) {
      const t = clean(d.text),
        sents = t.match(/[^.!?]+[.!?]+/g) || (t ? [t] : []);
      s = sents.slice(0, 2).join(" ").trim() || s;
    }
    return s.length > 280 ? s.slice(0, 280).replace(/\s+\S*$/, "") + "…" : s;
  };
  // The page in front and how long it has had your attention. A second only counts while this window is the active one and you've
  // used the keyboard or mouse in the last minute, so a tab left open while you're away earns nothing.
  let memCur = null; // { b, key, secs, done, savedAt, busy, timer }
  const memSeen = new Map(); // page -> when this window last kept it (coming back within 10 minutes isn't another visit)
  const memIdle = (() => {
    try {
      return Cc["@mozilla.org/widget/useridleservice;1"].getService(Ci.nsIUserIdleService);
    } catch {
      return null;
    }
  })();
  const memAttending = () => {
    try {
      return Services.focus.activeWindow === window && (!memIdle || memIdle.idleTime < 60000);
    } catch {
      return true;
    }
  };
  function memWatch() {
    try {
      const b = gBrowser.selectedBrowser,
        url = b?.currentURI?.spec || "",
        key = !stale() && memoryPages() && memWorthy(url) ? memKey(url) : "";
      if (memCur && memCur.b === b && memCur.key === key) {
        return;
      } // the same page (a #hash that changed): keep counting
      memLeave();
      if (!key) {
        return;
      }
      memCur = { b, key, secs: 0, done: false, savedAt: -1, busy: false, timer: setInterval(memTick, 1000) };
    } catch (e) {
      console.warn("[Zia] AI sidebar: memory", e);
    }
  }
  function memTick() {
    const c = memCur;
    if (!c) {
      return;
    }
    if (stale() || !memoryPages() || gBrowser.selectedBrowser !== c.b) {
      memLeave();
      return;
    }
    if (!memAttending()) {
      return;
    }
    c.secs++;
    if (!c.done && !c.busy && c.secs >= MEM_DWELL) {
      memKeep(c);
    }
  }
  // leaving a page that was kept: the time spent on it since is added (it decides how long the page is kept, and ranks it in searches)
  function memLeave() {
    const c = memCur;
    memCur = null;
    if (!c) {
      return;
    }
    clearInterval(c.timer);
    const extra = c.savedAt >= 0 ? c.secs - c.savedAt : 0;
    if (extra >= 5) {
      memory
        .change((m) => {
          const p = m.pages.find((x) => x.url === c.key);
          if (p) {
            p.secs = Math.min(36000, (p.secs || 0) + extra);
          }
        })
        .catch(() => {});
    }
  }
  async function memKeep(c) {
    c.busy = true;
    try {
      const b = c.b;
      if (memKey(b.currentURI?.spec || "") !== c.key) {
        c.done = true;
        return;
      }
      if (b.webProgress?.isLoadingDocument && c.secs < MEM_DWELL + 20) {
        return;
      } // still loading: looked at again next second
      const d = await memRead(b);
      c.done = true; // one look per visit, whatever it finds
      if (!d || d.pw || memKey(d.url || "") !== c.key) {
        return;
      }
      const title = shortName(tidyTitle(d.title || b.contentTitle || ""), 140),
        summary = memSummary(d);
      if (memThin(c.key, title, summary, d.text)) {
        return;
      } // a front page, a feed, an error page, or next to no text
      const now = Date.now(),
        again = now - (memSeen.get(c.key) || 0) < 10 * 60000,
        secs = c.secs;
      memSeen.set(c.key, now);
      await memory.change((m) => {
        if (!memWorthy(c.key, m.blocked)) {
          return;
        }
        const i = m.pages.findIndex((p) => p.url === c.key),
          old = i >= 0 ? m.pages.splice(i, 1)[0] : null;
        m.pages.unshift(
          old
            ? {
                ...old,
                title,
                summary: summary || old.summary,
                site: d.site || old.site || "",
                last: now,
                n: (old.n || 1) + (again ? 0 : 1),
                secs: (old.secs || 0) + secs,
              }
            : { url: c.key, title, site: d.site || "", summary, ts: now, last: now, n: 1, secs }
        );
      });
      c.savedAt = secs;
    } catch (e) {
      console.warn("[Zia] AI sidebar: memory: keeping a page", e);
    } finally {
      c.busy = false;
    }
  }
  memWatch(); // the page that is already open when the window starts
  const onTabAttr = (e) => sessions.get(e.target)?.refreshAttach();
  gBrowser.tabContainer.addEventListener("TabAttrModified", onTabAttr);

  // right-click selected text → "Ask Chat about selection"
  let ctxSel = "";
  const ctxMenu = document.getElementById("contentAreaContextMenu");
  let ctxItem = null;
  const onCtxShowing = (e) => {
    if (e.target !== ctxMenu || !ctxItem) {
      return;
    }
    try {
      ctxSel = (window.gContextMenu?.selectionInfo?.fullText || window.gContextMenu?.selectionInfo?.text || "").trim();
    } catch {
      ctxSel = "";
    }
    ctxItem.hidden = !ctxSel;
  };
  try {
    if (ctxMenu) {
      ctxItem = document.createXULElement("menuitem");
      ctxItem.id = "zia-ai-ask";
      ctxItem.setAttribute("label", "Ask Chat about selection");
      ctxItem.hidden = true;
      ctxItem.addEventListener("command", () => askAbout(ctxSel));
      const after = document.getElementById("context-searchselect") || document.getElementById("context-selectall");
      ctxMenu.insertBefore(ctxItem, after ? after.nextSibling : null);
      ctxMenu.addEventListener("popupshowing", onCtxShowing);
    }
  } catch (e) {
    console.warn("[Zia] AI sidebar: context menu item", e);
  }

  // Chat button inside the URL bar (Zen puts the URL bar at the top of the left sidebar). It also lights up
  // while the sidebar is open on this tab. If the URL bar can't be found, fall back to a toolbar button.
  let urlBtn = null,
    btnTimer = null;
  function syncButton() {
    try {
      // not "open": in compact mode Zen shows the tab sidebar while anything in it has an open attribute, and with the single toolbar
      // the URL bar (and this button) is in the tab sidebar, so opening the chat used to slide the tabs out too
      urlBtn?.toggleAttribute("zia-ai-on", !!current()?.visible);
      const ok = tabHasPage(gBrowser.selectedTab);
      urlBtn?.toggleAttribute("disabled", !ok);
      urlBtn?.setAttribute("tooltiptext", ok ? `Chat with this page (${SHORTCUT})` : "Open a web page to chat with it");
    } catch (e) {}
  }
  function nudgeButton() {
    try {
      urlBtn?.setAttribute("nudge", "");
      setTimeout(() => urlBtn?.removeAttribute("nudge"), 400);
    } catch {}
  }
  // the button's movement as the chat is opened or closed with it or the shortcut (not as you switch tabs)
  let popTimer = 0;
  function popButton(how) {
    if (!urlBtn) {
      return;
    }
    clearTimeout(popTimer);
    urlBtn.removeAttribute("zia-ai-pop");
    void urlBtn.getBoundingClientRect(); // so it plays again when pressed twice in a row
    urlBtn.setAttribute("zia-ai-pop", how);
    popTimer = setTimeout(() => urlBtn?.removeAttribute("zia-ai-pop"), 700);
  }
  function mountUrlbarButton() {
    if (urlBtn?.isConnected) {
      return true;
    }
    const host = document.getElementById("page-action-buttons") || document.getElementById("urlbar-input-container");
    if (!host) {
      return false;
    }
    urlBtn = document.createXULElement("hbox");
    urlBtn.id = "zia-ai-button";
    urlBtn.className = "urlbar-page-action urlbar-icon-wrapper";
    urlBtn.setAttribute("role", "button");
    urlBtn.setAttribute("tooltiptext", `Chat with this page (${SHORTCUT})`);
    const img = document.createXULElement("image");
    img.className = "urlbar-icon";
    // the bubble, and the three dots in it (15-url-bar-button.css)
    const bubble = document.createXULElement("hbox");
    bubble.className = "zia-ai-bubble";
    const dots = [1, 2, 3].map(() => {
      const dot = document.createXULElement("box");
      dot.className = "zia-ai-dot";
      return dot;
    });
    bubble.append(img, ...dots);
    urlBtn.append(bubble);
    urlBtn.addEventListener("click", (e) => {
      if (e.button === 0) {
        e.preventDefault();
        e.stopPropagation();
        toggle();
      }
    });
    const star = document.getElementById("star-button-box");
    if (star && star.parentNode === host) {
      host.insertBefore(urlBtn, star);
    } else {
      host.append(urlBtn);
    }
    syncButton();
    return true;
  }
  function applyUrlbarPref() {
    if (!bool("urlbarbutton", true)) {
      urlBtn?.remove();
      urlBtn = null;
      return;
    }
    if (!urlBtn?.isConnected) {
      try {
        mountUrlbarButton();
      } catch (e) {}
    }
  }
  try {
    if (bool("urlbarbutton", true) && !mountUrlbarButton()) {
      // the URL bar may not be built yet this early in startup
      let tries = 0;
      btnTimer = setInterval(() => {
        let done = false;
        try {
          done = mountUrlbarButton();
        } catch (e) {
          console.warn("[Zia] AI sidebar: url bar button", e);
        }
        if (done || ++tries >= 20) {
          clearInterval(btnTimer);
          btnTimer = null;
          if (!done) {
            console.warn(`[Zia] AI sidebar: no room for its button in the URL bar; ${SHORTCUT} still opens it`);
          }
        }
      }, 500);
    }
  } catch (e) {
    console.warn("[Zia] AI sidebar: url bar button", e);
  }

  // chats that have had their week: now, and each hour, as a window can stay open for days
  store.sweep();
  const sweepTimer = setInterval(() => store.sweep(), 36e5);

  gBrowser.tabs.forEach(mountIfLoaded); // chats already open in tabs, when the sidebar is turned back on
  window.ziaAiSidebar = {
    toggle,
    ask,
    askPage,
    canAsk: () => !stale(),
    askModel,
    modelChoices,
    chats: () => store.chats(),
    keepsChats: keepHistory,
    openChat,
    renameChat,
    deleteChat,
    chatRenamed,
    chatDeleted,
    destroy() {
      for (const s of everyChat()) {
        s.close(true);
      }
      try {
        Services.prefs.removeObserver(PREF, prefObserver);
      } catch {}
      try {
        Services.prefs.removeObserver("zen.tabs.vertical", prefObserver);
      } catch {}
      if (btnTimer) {
        clearInterval(btnTimer);
      }
      clearInterval(sweepTimer);
      backWatch.disconnect();
      orbWatch.disconnect();
      window.removeEventListener("activate", onWindowFront);
      window.removeEventListener("deactivate", onWindowFront);
      clearTimeout(orbWearTimer);
      [...chatOrbs].forEach((o) => o.destroy());
      memLeave();
      urlBtn?.remove();
      dock?.remove();
      ctxMenu?.removeEventListener("popupshowing", onCtxShowing);
      ctxItem?.remove();
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("fullscreen", onResize);
      gBrowser.tabContainer.removeEventListener("TabSelect", onSelect);
      gBrowser.tabContainer.removeEventListener("TabClose", onTabClose);
      gBrowser.tabContainer.removeEventListener("TabOpen", onTabOpen);
      gBrowser.tabContainer.removeEventListener("TabAttrModified", onTabAttr);
      gBrowser.removeTabsProgressListener(progressListener);
      delete window.ziaAiSidebar;
    },
  };
  console.log(
    `[Zia] AI sidebar: loaded · ${ownSearch() ? "writes its own search queries" : "built-in model search"} (copy #${COPY} in this window${COPY > 1 ? " — older copies disabled" : ""})`
  );
})();
