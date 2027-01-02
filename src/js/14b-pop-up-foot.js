  // ---------- The pop-up's foot and Chat row, as in Dia's command bar
  // Unless "Longer pop-up list" is on, the list ends in a bar of its own: a few buttons
  // for what you're doing (footActions), and one that says what Return will do with the row picked.
  // What's typed can start a chat too, in a tab of its own (the AI sidebar's, 28w-ai-sidebar.js), from the last row, or with the keys it shows; the row that searches for it has keys too. The look is in 18b-simple-pop-up.css.
  // Used elsewhere: watchPopUpFoot, registerChatRow, popUpFoot, popUpRowFor.
  const CHAT_ICON = "chrome://sine/content/zia/icons/chat.svg";
  const POP_MAC = Services.appinfo.OS === "Darwin";
  // (Dia's own on a Mac)
  const SEARCH_KEYS = POP_MAC ? "⇧⌘⏎" : "Ctrl+Shift+Enter";
  const CHAT_KEYS = POP_MAC ? "⌃⌘⏎" : "Ctrl+Alt+Enter";
  // The foot's buttons have a letter each, with these held. (Not Option alone, or Ctrl+Alt
  // elsewhere, which is AltGr: some keyboards type letters with them. Nor F, Q or D, which
  // macOS and Firefox have with ⌃⌘.)
  const footKeys = (letter) => (letter === "⏎" ? CHAT_KEYS : (POP_MAC ? "⌃⌘" : "Alt+") + letter);
  const footKeysHeld = ({ metaKey, ctrlKey, altKey, shiftKey }) => !shiftKey && (POP_MAC ? metaKey && ctrlKey && !altKey : altKey && !metaKey && !ctrlKey);

  // the foot, when it's showing
  function popUpFoot(urlbar) {
    const foot = urlbar.querySelector(".zia-pop-foot");
    return foot?.getBoundingClientRect().height ? foot : null;
  }

  // What Return does with a result, in a word
  function returnWord(result) {
    if (!result) {
      // (a keyword search's engine, or in your bookmarks, tabs or history, none)
      const { searchMode } = gURLBar;
      return (searchMode ? searchMode.engineName : defaultEngineName()) || "Search";
    }
    const { payload } = result;
    if (payload.dynamicType === "ziaChat") {
      return "Chat";
    }
    if (payload.dynamicType === "ziaColour" || payload.dynamicType === "calculator" || payload.dynamicType === "unitConversion") {
      return "Copy";
    }
    if (payload.zenAction) {
      return payload.prettyName === "Easel" ? "Open" : "Run";
    }
    if (payload.engine) {
      return payload.engine;
    }
    const type = gURLBar.view.selectedElement?.closest(".urlbarView-row")?.getAttribute("type");
    return type === "switchtab" ? "Switch" : "Open";
  }

  // Pictures and maps in the search engine you use, where it has them
  const SEARCH_PLACES = {
    google: { images: "https://www.google.com/search?udm=2&q=", maps: "https://www.google.com/maps/search/?api=1&query=" },
    duckduckgo: { images: "https://duckduckgo.com/?iax=images&ia=images&q=", maps: "https://duckduckgo.com/?iaxm=maps&q=" },
    bing: { images: "https://www.bing.com/images/search?q=", maps: "https://www.bing.com/maps?q=" },
  };

  function defaultEngine() {
    try {
      const search = Services.search || ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
      return search.defaultEngine;
    } catch (err) {
      return null;
    }
  }

  const engineAddress = (text) => defaultEngine()?.getSubmission(text)?.uri || null;

  // The page in front, if it's a website
  function pageInFront() {
    const tab = gBrowser.selectedTab;
    const uri = tab.linkedBrowser?.currentURI;
    return !tab.hasAttribute("zen-empty-tab") && uri && /^https?$/.test(uri.scheme) ? uri : null;
  }

  // The foot's buttons, for what's going on: a page picked, words to search for, or nothing yet.
  // Each is { icon, label, key, tip, run }, run given the click (or Return, when it's the keys
  // that were pressed) and called with the pop-up closed. No two shown together share a key.
  function footActions() {
    const { view } = gURLBar;
    const result = view.selectedResult;
    const typed = (gURLBar.userTypedValue || "").trim();
    const url = result?.payload.url;
    if (url && /^https?:/.test(url) && (typed || view.selectedElementIndex > 0)) {
      return pageActions(url);
    }
    if (!typed) {
      return homeActions();
    }
    // (a suggestion that's picked is what gets searched for, not what was typed to find it)
    return searchActions((result?.payload.engine && result.payload.suggestion) || typed);
  }

  // A chat with the AI (28w-ai-sidebar.js), about what's typed if anything is
  function chatAction(text) {
    const chat = window.ziaAiSidebar;
    if (!chat?.canAsk()) {
      return [];
    }
    return [{ icon: "message-circle", label: "Chat", key: "⏎", tip: text ? `Ask the AI “${text}”` : "Start a chat with the AI", run: () => (text ? chat.ask(text) : chat.openChat()) }];
  }

  function homeActions() {
    const actions = chatAction();
    const closed = window.SessionStore?.getClosedTabCount?.(window) && window.SessionStore.getClosedTabData(window)[0];
    if (closed) {
      const title = closed.title || "tab";
      actions.push({ icon: "arrow-back-up", label: `Reopen ${title}`, key: "R", tip: `Reopen what you closed last: ${title}`, run: reopenLastClose });
    }
    const split = document.getElementById("cmd_zenNewEmptySplit");
    if (pageInFront() && split && window.gZenViewSplitter?.canOpenLinkInSplitView()) {
      actions.push({ icon: "layout-columns", label: "New split", key: "S", tip: "Open another page beside this one", run: () => split.doCommand() });
    }
    if (document.getElementById("cmd_zenToggleLibrary") && Services.prefs.getBoolPref("zen.library.enabled", false) && !window.gZenVerticalTabsManager?.hidesTabsToolbar) {
      actions.push({ icon: "history", label: "History", key: "H", tip: "Show your history in the Library", run: showLibraryHistory });
    }
    return actions;
  }

  function searchActions(text) {
    const words = encodeURIComponent(text);
    const engine = engineAddress("x")?.host || "";
    const places = Object.entries(SEARCH_PLACES).find(([name]) => engine.split(".").includes(name))?.[1];
    const to = (address) => (event) => openFromFoot(address, event);
    // (straight to the first result, as Arc's Instant Links: DuckDuckGo's, whichever engine you
    // use, as Google's I'm Feeling Lucky stops to ask on the way)
    // (searching comes first, here as in the list: Chat is after the ways to search)
    const actions = [
      { icon: "bolt", label: "Top result", key: "T", tip: `Go straight to the first result for “${text}”, found by DuckDuckGo`, run: to(`https://duckduckgo.com/?q=${encodeURIComponent("\\")}${words}`) },
    ];
    // (the AI sidebar opens beside the page, and answers from it)
    if (pageInFront() && window.ziaAiSidebar?.canAsk()) {
      actions.push({ icon: "world-search", label: "This site", key: "A", tip: `Ask the AI sidebar about this page: “${text}”`, run: () => window.ziaAiSidebar.askPage(text) });
    }
    // (unless that's where Return searches already, in a keyword search)
    if (gURLBar.searchMode?.engineName !== "YouTube") {
      actions.push({ icon: "brand-youtube", label: "YouTube", key: "Y", tip: `Search YouTube for “${text}”`, run: to(`https://www.youtube.com/results?search_query=${words}`) });
    }
    actions.push(...chatAction(text));
    if (places) {
      actions.push(
        { icon: "photo", label: "Images", key: "I", tip: `Find pictures of “${text}”`, run: to(places.images + words) },
        { icon: "map-pin", label: "Maps", key: "M", tip: `Find “${text}” on the map`, run: to(places.maps + words) }
      );
    }
    return actions;
  }

  function pageActions(url) {
    const actions = [];
    const front = pageInFront();
    if (front && front.spec !== url && window.gZenViewSplitter?.canOpenLinkInSplitView()) {
      actions.push({ icon: "layout-columns", label: "Open beside", key: "S", tip: "Open it beside the page you're on", run: () => openBeside(url) });
    }
    if (!window.PrivateBrowsingUtils?.isWindowPrivate(window)) {
      actions.push({ icon: "spy", label: "Private window", key: "P", tip: "Open it in a private window", run: () => openTrustedLinkIn(url, "window", { private: true }) });
    }
    actions.push({ icon: "link", label: "Copy link", key: "C", tip: url, run: () => copyText(url) });
    return actions;
  }

  // (Zen only loads its Library the first time it's opened, on the section used last)
  async function showLibraryHistory() {
    if (!customElements.get("zen-library")) {
      document.getElementById("cmd_zenToggleLibrary").doCommand();
      for (let i = 0; i < 40 && !document.querySelector("zen-library")?.hasAttribute("open"); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    const ZenLibrary = customElements.get("zen-library");
    if (ZenLibrary && !ZenLibrary.isLibraryOpen) {
      ZenLibrary.toggle("history");
    }
    const library = document.querySelector("zen-library");
    if (library) {
      library.activeTab = "history";
    }
  }

  // Where Return would have opened it: a new tab from the new tab's bar, this tab from the toolbar's
  let footOpensTab = false;
  function openFromFoot(address, event) {
    const where = window.BrowserUtils.whereToOpenLink(event, false, true);
    openTrustedLinkIn(address, where === "current" && footOpensTab ? "tab" : where);
  }

  // (a page that's open already moves in beside this one, rather than opening twice)
  function openBeside(url) {
    const front = gBrowser.selectedTab;
    const open = gBrowser.visibleTabs.find((tab) => tab !== front && !tab.pinned && !tab.splitView && tab.linkedBrowser?.currentURI?.spec === url);
    if (open) {
      window.gZenViewSplitter.splitTabs([front, open], undefined, 1);
    } else {
      window.gZenViewSplitter.splitLink({ url, triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    }
  }

  // Zen's new tab bar puts the page's address back by itself, after keeping what was in it for the
  // next time it opens (closed by mistake, you carry on): emptied first, as one of these buttons
  // has done what it was for
  function closePopUp() {
    if (urlbarInNewTab()) {
      gURLBar.value = "";
    } else {
      gURLBar.handleRevert?.();
    }
    gURLBar.view.close({ elementPicked: true });
    gURLBar.blur();
  }

  const urlbarInNewTab = () => (gURLBar.textbox || document.getElementById("urlbar")).hasAttribute("zen-newtab");

  function makePopUpFoot() {
    const make = (tag, className, props = {}) => Object.assign(document.createElementNS(XHTML_NS, tag), { className, ...props });
    const foot = make("div", "zia-pop-foot");

    const chips = make("div", "zia-pop-chips");
    const go = make("button", "zia-pop-go");
    go.append(make("span", ""), make("span", "zia-pop-return"));
    go.addEventListener("click", (event) => {
      const picked = gURLBar.view.selectedElement;
      if (picked) {
        gURLBar.pickElement(picked, event);
      } else {
        gURLBar.handleCommand(event);
      }
    });

    foot.append(chips, go);
    go.tabIndex = -1;
    // (a press on the foot leaves the typing where it is: losing it closes the pop-up)
    foot.addEventListener("mousedown", (event) => event.preventDefault());

    // The keys are on the buttons where that costs none of them its place. Where it would, a
    // button's letter takes its icon's place while the keys are held (zia-keys-held, below).
    const showKeys = () => {
      const fit = () => [...chips.children].filter((chip) => chip.offsetTop === chips.firstChild.offsetTop).length;
      foot.removeAttribute("zia-foot-keys");
      const most = fit();
      foot.setAttribute("zia-foot-keys", "true");
      if (fit() < most) {
        foot.removeAttribute("zia-foot-keys");
      }
    };
    new ResizeObserver(showKeys).observe(chips);

    foot.ziaRun = ({ label, run }, event) => {
      footOpensTab = urlbarInNewTab() || gBrowser.selectedTab.hasAttribute("zen-empty-tab");
      closePopUp();
      safely(`pop-up foot: ${label}`, () => run(event));
    };

    let shown = "";
    foot.ziaActions = () => {
      const actions = footActions();
      // (redrawn only when they change: the list calls for this at every row that comes and goes)
      const now = JSON.stringify(actions.map(({ label, tip }) => [label, tip]));
      if (now === shown) {
        return;
      }
      shown = now;
      chips.replaceChildren(
        ...actions.map((action) => {
          const { icon, label, key, tip } = action;
          const chip = make("button", "zia-pop-chip", { title: `${tip} (${footKeys(key)})`, tabIndex: -1 });
          const picture = make("span", "zia-pop-chip-icon");
          picture.style.backgroundImage = `url("chrome://sine/content/zia/icons/ui/${icon}.svg")`;
          const letter = make("span", "zia-pop-chip-letter", { textContent: key });
          const keys = make("span", "zia-pop-chip-keys", { textContent: footKeys(key) });
          chip.append(picture, letter, make("span", "zia-pop-chip-name", { textContent: label }), keys);
          chip.addEventListener("click", (event) => foot.ziaRun(action, event));
          return chip;
        })
      );
      showKeys();
    };
    foot.ziaWord = () => {
      const word = returnWord(gURLBar.view.selectedResult);
      if (go.firstChild.textContent !== word) {
        go.firstChild.textContent = word;
      }
    };
    return foot;
  }

  // Which row's keys these are, whichever row is picked: "search", "chat" or ""
  function popUpKeys(event) {
    if (event.key !== "Enter" || !(POP_MAC ? event.metaKey : event.ctrlKey)) {
      return "";
    }
    const { shiftKey: shift, altKey: alt } = event;
    const other = POP_MAC ? event.ctrlKey : event.metaKey;
    if (shift && !alt && !other) {
      return "search";
    }
    return !shift && (POP_MAC ? other && !alt : alt && !other) ? "chat" : "";
  }

  // The foot's button these keys press, if any. (By the key's place too, for a keyboard whose
  // letters aren't Latin ones.)
  function footActionFor(event) {
    if (popUpKeys(event) === "chat") {
      return footActions().find(({ key }) => key === "⏎");
    }
    if (!footKeysHeld(event)) {
      return null;
    }
    const letter = /^[a-z]$/i.test(event.key) ? event.key.toUpperCase() : event.code.replace(/^Key/, "");
    return footActions().find(({ key }) => key === letter);
  }

  // The list's rows have a number each with the same keys, from the top
  const popUpRows = () => [...document.querySelectorAll("#urlbar-results .urlbarView-row")].filter((row) => row.getBoundingClientRect().height);

  // The row these keys open, if any
  function popUpRowFor(event) {
    if (!footKeysHeld(event) || !simplePopUp() || !gURLBar.view.isOpen) {
      return null;
    }
    const number = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
    return (number && popUpRows()[number - 1]) || null;
  }

  // Return pressed by itself: with the keys that were really held, a page would open in a tab
  // in the background
  const plainReturn = () => new KeyboardEvent("keydown", { key: "Enter", keyCode: KeyEvent.DOM_VK_RETURN });

  // The row that searches for what's typed itself, not a suggestion: the first, or under an address
  const searchRow = (results) =>
    [...results.querySelectorAll('.urlbarView-row[type="search"]')].find(({ result }) => result?.payload.engine && !result.payload.suggestion);

  function searchForTyped(results) {
    const typed = (gURLBar.userTypedValue || "").trim();
    if (!typed) {
      return false;
    }
    const enter = plainReturn();
    const row = searchRow(results);
    const { keyword, query } = row?.result.payload || {};
    // (typed fast, the list can be a letter or two behind)
    if (row && [keyword, query].filter(Boolean).join(" ").trim() === typed) {
      gURLBar.pickElement(row.querySelector("[selectable]") || row, enter);
      return true;
    }
    const address = engineAddress(typed);
    if (!address) {
      return false;
    }
    footOpensTab = urlbarInNewTab() || gBrowser.selectedTab.hasAttribute("zen-empty-tab");
    closePopUp();
    openFromFoot(address.spec, enter);
    return true;
  }

  function watchPopUpFoot() {
    const urlbar = gURLBar.textbox || document.getElementById("urlbar");
    const results = document.getElementById("urlbar-results");
    if (!urlbar || !results) {
      return;
    }
    let foot = null;
    const sync = () => {
      if (!simplePopUp()) {
        foot?.remove();
        foot = null;
        return;
      }
      if (!foot) {
        foot = makePopUpFoot();
        results.after(foot);
      }
    };
    const refresh = () => {
      if (foot && urlbar.hasAttribute("breakout-extend")) {
        safely("pop-up foot", foot.ziaWord);
        safely("pop-up foot: buttons", foot.ziaActions);
        const search = searchRow(results)?.querySelector(".urlbarView-row-inner");
        for (const inner of results.querySelectorAll("[zia-keys]")) {
          if (inner !== search) {
            inner.removeAttribute("zia-keys");
          }
        }
        search?.setAttribute("zia-keys", SEARCH_KEYS);
        if (foot.hasAttribute("zia-keys-held")) {
          numberRows(true);
        }
      }
    };
    // While the keys are held, a row's number has its icon's place
    const numberRows = (on) => {
      const rows = on && gURLBar.view.isOpen ? popUpRows().slice(0, 9) : [];
      const inners = rows.map((row) => row.querySelector(".urlbarView-row-inner"));
      for (const inner of results.querySelectorAll("[zia-row-key]")) {
        if (!inners.includes(inner)) {
          inner.removeAttribute("zia-row-key");
        }
      }
      inners.forEach((inner, i) => inner?.setAttribute("zia-row-key", i + 1));
    };
    new MutationObserver(refresh).observe(results, { childList: true, subtree: true, attributes: true, attributeFilter: ["selected", "type"] });
    new MutationObserver(refresh).observe(urlbar, { attributes: true, attributeFilter: ["breakout-extend"] });

    urlbar.addEventListener(
      "keydown",
      (event) => {
        if (!simplePopUp()) {
          return;
        }
        const keys = popUpKeys(event);
        let done = false;
        if (keys === "search") {
          done = event.repeat || searchForTyped(results);
        } else if (keys === "chat") {
          const row = results.querySelector('.urlbarView-row[dynamicType="ziaChat"]');
          const chat = row?.getBoundingClientRect().height && (row.querySelector("[selectable]") || row);
          if (chat) {
            done = true;
            gURLBar.pickElement(chat, event);
          }
        }
        const numbered = !done && popUpRowFor(event);
        if (numbered) {
          done = true;
          if (!event.repeat) {
            gURLBar.pickElement(numbered.querySelector("[selectable]") || numbered, plainReturn());
          }
        }
        // (only while the buttons are there to be seen)
        const action = !done && foot && popUpFoot(urlbar) && footActionFor(event);
        if (action) {
          done = true;
          if (!event.repeat) {
            foot.ziaRun(action, plainReturn());
          }
        }
        if (done) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      true
    );
    const held = (event) => {
      const on = event.type !== "blur" && footKeysHeld(event);
      if (foot && foot.hasAttribute("zia-keys-held") !== on) {
        foot.toggleAttribute("zia-keys-held", on);
        numberRows(on);
      }
    };
    for (const type of ["keydown", "keyup", "blur"]) {
      window.addEventListener(type, held, true);
    }
    watchPrefs([LONGER_POP_UP_PREF, "zia.urlbar.dia-style", "zia.urlbar.zia-look"], sync);
    sync();
  }

  // Something to ask rather than an address to go to
  const looksLikeAddress = (text) => /^[a-z][a-z\d+.-]*:\S/i.test(text) || /^[^\s/]+\.[^\s/.]{2,}(?:[/:?#]\S*)?$/.test(text) || /^localhost\b/i.test(text);

  // The Chat row: one shared by every window, like the colour answer (28p-address-bar-commands.js)
  function registerChatRow({ manager, UrlbarProvider, UrlbarResult, UrlbarShared }) {
    const existing = manager.getProvider("ProviderZiaChat");
    if (existing) {
      manager.unregisterProvider(existing);
    }
    class ProviderZiaChat extends UrlbarProvider {
      get type() {
        return UrlbarShared.PROVIDER_TYPE.PROFILE;
      }

      async isActive({ searchString, searchMode }) {
        const text = (searchString || "").trim();
        const win = Services.wm.getMostRecentWindow("navigator:browser");
        return !!text && !searchMode && simplePopUp() && !looksLikeAddress(text) && !!win?.ziaAiSidebar?.canAsk?.();
      }

      getViewTemplate() {
        return {
          attributes: { selectable: true },
          children: [
            { name: "icon", tag: "img", classList: ["urlbarView-favicon"], attributes: { src: CHAT_ICON } },
            { name: "asked", tag: "span", classList: ["urlbarView-title"] },
            { name: "where", tag: "span" },
            { name: "keys", tag: "span" },
          ],
        };
      }

      getViewUpdate(result) {
        return {
          asked: { textContent: result.payload.asked },
          where: { textContent: "— Chat" },
          keys: { textContent: CHAT_KEYS },
        };
      }

      startQuery(queryContext, addCallback) {
        addCallback(
          this,
          new UrlbarResult({
            type: UrlbarShared.RESULT_TYPE.DYNAMIC,
            source: UrlbarShared.RESULT_SOURCE.OTHER_LOCAL,
            suggestedIndex: -1, // (the last row: what you're most likely after is a page or a search)
            payload: { dynamicType: "ziaChat", asked: queryContext.searchString.trim() },
          })
        );
      }

      onEngagement(queryContext, controller, details) {
        const win = details.element.documentGlobal || details.element.ownerGlobal;
        const { asked } = details.result.payload;
        // (once the pop-up has closed and handed the keyboard back)
        win.setTimeout(() => win.ziaAiSidebar?.ask(asked));
      }
    }
    const provider = new ProviderZiaChat();
    manager.registerProvider(provider);
    return provider;
  }
