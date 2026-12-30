  // ---------- The pop-up's foot and Chat row, as in Dia's command bar
  // Unless "Longer pop-up list" is on, the list ends in a bar of its own: + (Zen's menu of new things), the
  // folders last used in this space, and a button that says what Return will do with the row
  // picked. What's typed can go to the AI sidebar too, from a row of its own under the first, or
  // with the keys it shows. The look is in 18b-simple-pop-up.css.
  // Used elsewhere: watchPopUpFoot, registerChatRow, popUpFoot.
  const POP_FOOT_FOLDERS = 2;
  const CHAT_ICON = "chrome://sine/content/zia/icons/chat.svg";
  const POP_MAC = Services.appinfo.OS === "Darwin";

  // the foot, when it's showing
  function popUpFoot(urlbar) {
    const foot = urlbar.querySelector(".zia-pop-foot");
    return foot?.getBoundingClientRect().height ? foot : null;
  }

  // What Return does with a result, in a word
  function returnWord(result) {
    if (!result) {
      return defaultEngineName() || "Search";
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

  // The space's folders and tab groups, the one used last first
  function recentFolders() {
    const space = window.gZenWorkspaces?.activeWorkspaceElement;
    return [...(space?.querySelectorAll("zen-folder, tab-group:not([split-view-group])") || [])]
      .map((folder) => ({
        name: folder.label || folder.name || "",
        tabs: [...folder.querySelectorAll(".tabbrowser-tab:not([zen-empty-tab], [zen-glance-tab])")].sort((a, b) => b.lastAccessed - a.lastAccessed),
      }))
      .filter(({ name, tabs }) => name && tabs.length)
      .sort((a, b) => b.tabs[0].lastAccessed - a.tabs[0].lastAccessed)
      .slice(0, POP_FOOT_FOLDERS);
  }

  function closePopUp() {
    gURLBar.view.close();
    gURLBar.handleRevert?.();
    gURLBar.blur();
  }

  function makePopUpFoot() {
    const make = (tag, className, props = {}) => Object.assign(document.createElementNS(XHTML_NS, tag), { className, ...props });
    const foot = make("div", "zia-pop-foot");

    const add = make("button", "zia-pop-add", { title: "New…" });
    add.setAttribute("aria-label", "New…");
    add.addEventListener("click", (event) => {
      const at = add.getBoundingClientRect();
      const x = window.mozInnerScreenX + at.left;
      const y = window.mozInnerScreenY + at.bottom + 6;
      closePopUp();
      document.getElementById("zenCreateNewPopup")?.openPopupAtScreen(x, y, false, event);
    });

    const folders = make("div", "zia-pop-folders");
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

    foot.append(add, folders, go);
    for (const button of [add, go]) {
      button.tabIndex = -1;
    }
    // (a press on the foot leaves the typing where it is: losing it closes the pop-up)
    foot.addEventListener("mousedown", (event) => event.preventDefault());

    foot.ziaFolders = () => {
      folders.replaceChildren(
        ...recentFolders().map(({ name, tabs }) => {
          const chip = make("button", "zia-pop-folder", { title: name, tabIndex: -1 });
          const icons = make("span", "zia-pop-stack");
          for (const tab of tabs.slice(0, 3)) {
            icons.append(make("img", "", { src: tab.getAttribute("image") || "chrome://global/skin/icons/defaultFavicon.svg", alt: "" }));
          }
          chip.append(icons, make("span", "zia-pop-folder-name", { textContent: name }));
          chip.addEventListener("click", () => {
            closePopUp();
            if (tabs[0].isConnected) {
              gBrowser.selectedTab = tabs[0];
            }
          });
          return chip;
        })
      );
    };
    foot.ziaWord = () => {
      const word = returnWord(gURLBar.view.selectedResult);
      if (go.firstChild.textContent !== word) {
        go.firstChild.textContent = word;
      }
    };
    return foot;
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
    const refresh = () => foot && safely("pop-up foot", foot.ziaWord);
    new MutationObserver(refresh).observe(results, { childList: true, subtree: true, attributes: true, attributeFilter: ["selected", "type"] });
    new MutationObserver(() => {
      if (foot && urlbar.hasAttribute("breakout-extend")) {
        safely("pop-up foot: folders", foot.ziaFolders);
        refresh();
      }
    }).observe(urlbar, { attributes: true, attributeFilter: ["breakout-extend"] });

    // the Chat row's keys, whichever row is picked
    urlbar.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Enter" || !event.ctrlKey || event.shiftKey || !(POP_MAC ? event.metaKey && !event.altKey : event.altKey && !event.metaKey)) {
          return;
        }
        const row = results.querySelector('.urlbarView-row[dynamicType="ziaChat"]');
        const chat = row?.getBoundingClientRect().height && (row.querySelector("[selectable]") || row);
        if (chat) {
          event.preventDefault();
          event.stopPropagation();
          gURLBar.pickElement(chat, event);
        }
      },
      true
    );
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
          keys: { textContent: POP_MAC ? "⌃⌘⏎" : "Ctrl+Alt+Enter" },
        };
      }

      startQuery(queryContext, addCallback) {
        addCallback(
          this,
          new UrlbarResult({
            type: UrlbarShared.RESULT_TYPE.DYNAMIC,
            source: UrlbarShared.RESULT_SOURCE.OTHER_LOCAL,
            suggestedIndex: 1,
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
