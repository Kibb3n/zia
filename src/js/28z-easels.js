  // ---------- Easels: Arc's whiteboards. A button on the line under the pinned tabs, by Clear,
  // opens a new one in a tab: easel/index.html, which runs by itself (easel/easel.js) and keeps
  // its easels in the profile (easel/EaselStore.sys.mjs). Here is what the window adds: the
  // button and its menu, the shortcuts, "New Easel" in the + menu, and what the page asks of the
  // window. Screenshots are in 28za-easel-screenshots.js, the Library's Easels in 28zb-easel-library.js.
  const EASELS_PREF = "zia.features.easels";
  const EASEL_ICON = "chrome://sine/content/zia/easel/icons/easel.svg";
  // (the same ?v= as easel/easel.js has, or it'd be another store)
  const easelStore = () => ChromeUtils.importESModule("chrome://sine/content/zia/easel/EaselStore.sys.mjs?v=3").EaselStore;
  const EASEL_PAGE = "chrome://sine/content/zia/easel/index.html";
  // (not in private windows: an easel, and the address of what's captured onto it, are kept)
  const easelsOn = () => featureOn("easels") && !window.PrivateBrowsingUtils?.isWindowPrivate(window);
  const EASEL_MAC = AppConstants.platform === "macosx";

  // Zia's own pages, which the address bar, split panes and hover cards show by name
  function isEaselURI(uri) {
    try {
      return !!uri?.spec?.startsWith(EASEL_PAGE);
    } catch (err) {
      return false;
    }
  }

  // An easel's address as it's shown: easel/ and its name, not the file it is. (Only shown: what's
  // copied, and opened with Return, is the address itself.)
  function easelAddress(spec) {
    if (!spec.startsWith(EASEL_PAGE) || !window.gBrowser) {
      return null;
    }
    const tab = gBrowser.tabs.find((one) => one.linkedBrowser?.currentURI?.spec === spec);
    const name = (tab?.linkedBrowser.contentTitle || tab?.label || "").trim();
    return name && !name.startsWith("chrome://") ? `easel/${name}` : "easel";
  }
  // (written before the page had its name, or it has another since)
  function renewEaselAddress(spec) {
    if (!gURLBar.focused && gURLBar.inputField.value !== plainAddress(spec)) {
      gURLBar.setURI();
    }
  }
  // the same in the rows under it
  function watchEaselRows() {
    const rows = gURLBar.view?.panel?.querySelector(".urlbarView-results") || document.querySelector("#urlbar .urlbarView-results");
    if (!rows) {
      return;
    }
    new MutationObserver(() => {
      for (const url of rows.querySelectorAll(".urlbarView-url")) {
        if (url.textContent.startsWith(EASEL_PAGE)) {
          url.textContent = "easel";
        } else if (url.textContent.startsWith(AI_CHAT_PAGE)) {
          url.textContent = "chat";
        }
      }
    }).observe(rows, { childList: true, subtree: true, characterData: true });
  }

  // Easels in the address bar's results, by name, or the latest for "easel": rows like Zen's
  // actions, found as the commands are (28p-address-bar-commands.js). One that's open is gone to.
  // Under them, a couple by what's written on them.
  const EASEL_ROWS = 4;
  const EASEL_ROWS_WITHIN = 2;
  function easelsFor(easels, typed) {
    const named = easels.filter((easel) => namesCommand(typed, { payload: { title: easel.title, prettyName: "Easel" } })).slice(0, EASEL_ROWS);
    // (a word or more: a letter or two is on every easel)
    const within = typed.trim().length < 3 ? [] : easels
      .filter((easel) => !named.includes(easel))
      .map((easel) => ({ ...easel, line: easelStore().lineWith(easel, typed) }))
      .filter((easel) => easel.line !== null)
      .slice(0, EASEL_ROWS_WITHIN);
    return [...named, ...within].slice(0, EASEL_ROWS);
  }
  async function easelResults({ searchString, isPrivate }, firstIndex) {
    if (isPrivate || !featureOn("easels")) {
      return [];
    }
    try {
      const { makeActionResult } = ChromeUtils.importESModule("resource:///modules/ZenUBActionsProvider.sys.mjs");
      return easelsFor(await easelStore().list(), searchString || "")
        .map((easel, i) => {
          const label = easel.line ? `${easel.title}: ${easel.line.length > 60 ? `${easel.line.slice(0, 60).trim()}…` : easel.line}` : easel.title;
          const action = { label, icon: EASEL_ICON, command: (win) => win.ZiaEasels.open(easel.id), extraPayload: { prettyName: "Easel" } };
          return makeActionResult(window, action, { query: searchString, suggestedIndex: firstIndex + i });
        });
    } catch (err) {
      noteError("easels: address bar results", err);
      return [];
    }
  }

  // when the easel in front was last drawn on, if it's one that's in front
  function easelChangedAt() {
    const uri = gBrowser.selectedBrowser?.currentURI;
    return (isEaselURI(uri) && easelStore().open.get(easelStore().idOf(uri.spec))?.changedAt) || 0;
  }

  function openEasel(id) {
    const url = easelStore().urlOf(id);
    const open = gBrowser.tabs.find((tab) => tab.linkedBrowser?.currentURI?.spec === url && !tab.closing);
    gBrowser.selectedTab = open || gBrowser.addTrustedTab(url);
    return gBrowser.selectedTab;
  }

  async function newEasel() {
    try {
      openEasel((await easelStore().create()).id);
    } catch (err) {
      console.error("[Zia] Couldn't make an easel:", err);
    }
  }

  async function renameEasel({ id, title }) {
    const answer = { value: title };
    if (!Services.prompt.prompt(window, "Rename Easel", "Name", answer, null, {}) || !answer.value.trim()) {
      return;
    }
    const store = easelStore();
    const page = store.open.get(id);
    if (page) {
      page.rename(answer.value.trim());
      return;
    }
    const easel = await store.load(id);
    easel.title = answer.value.trim();
    await store.save(easel);
  }

  async function deleteEasel({ id, title }) {
    const { prompt } = Services;
    const buttons = prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING + prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_CANCEL;
    if (prompt.confirmEx(window, "Delete Easel", `Delete “${title}”? It can't be brought back.`, buttons, "Delete", null, null, null, {}) === 0) {
      await easelStore().remove(id);
    }
  }

  // ---------- A menu from rows: { label, run, off, checked, radio, icon, rows }, null a line
  function fillEaselMenu(popup, rows) {
    popup.replaceChildren(
      ...rows.map((row) => {
        if (!row) {
          return document.createXULElement("menuseparator");
        }
        const item = document.createXULElement(row.rows ? "menu" : "menuitem");
        item.setAttribute("label", row.label);
        if (row.icon) {
          item.setAttribute("image", row.icon);
          item.classList.add(row.rows ? "menu-iconic" : "menuitem-iconic");
        }
        if (row.key) {
          item.setAttribute("key", row.key);
        }
        if (row.off) {
          item.setAttribute("disabled", "true");
        }
        for (const [kind, on] of [["checkbox", row.checked], ["radio", row.radio]]) {
          if (on !== undefined) {
            item.setAttribute("type", kind);
            item.toggleAttribute("checked", on);
            if (on) {
              item.setAttribute("checked", "true");
            }
          }
        }
        if (row.rows) {
          const inner = document.createXULElement("menupopup");
          fillEaselMenu(inner, row.rows);
          item.append(inner);
        } else {
          item.addEventListener("command", (event) => {
            event.stopPropagation();
            row.run();
          });
        }
        return item;
      })
    );
  }

  function openEaselMenu(rows, x, y) {
    let popup = document.getElementById("zia-easel-menu");
    if (!popup) {
      popup = document.createXULElement("menupopup");
      popup.id = "zia-easel-menu";
      document.getElementById("mainPopupSet").append(popup);
    }
    fillEaselMenu(popup, rows);
    popup.openPopupAtScreen(x, y, true);
  }

  // The button's right-click: the easels last worked on, and the rest of what there is to do
  async function openEaselButtonMenu(event) {
    const { screenX, screenY } = event;
    const easels = (await easelStore().list()).slice(0, 8);
    openEaselMenu(
      [
        { label: "New Easel", icon: EASEL_ICON, key: "zia-key-new-easel", run: newEasel },
        { label: "Take Screenshot", icon: EASEL_ICON.replace("easel.svg", "camera.svg"), key: "key_screenshot", run: startEaselCapture },
        ...(easels.length ? [null] : []),
        ...easels.map((easel) => ({ label: easel.title, icon: EASEL_ICON, run: () => openEasel(easel.id) })),
        null,
        ...(easelLibraryReady() ? [{ label: "View Easels…", run: showEaselLibrary }] : []),
        { label: "Open Easel File…", run: () => openEaselFile() },
        { label: "Back Up All Easels…", run: backUpEasels, off: !easels.length },
      ],
      screenX,
      screenY
    );
  }

  // ---------- What an easel's page asks the window for (it runs with the browser's rights, in
  // this process, so it calls these itself)
  const easelWindow = {
    menu: openEaselMenu,
    copy: (text) => Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text),
    // (an address off an easel is a page's: opened with no rights of ours)
    link: (url, container) => ({ triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}), userContextId: Number(container) || 0 }),
    openLink(url, container) {
      if (/^https?:/i.test(url)) {
        window.openLinkIn(url, "tab", { ...this.link(url, container), relatedToCurrent: true });
      }
    },
    peek(url, container, event) {
      if (!/^https?:/i.test(url)) {
        return;
      }
      if (!window.gZenGlanceManager || !Services.prefs.getBoolPref("zen.glance.enabled", true)) {
        this.openLink(url, container);
        return;
      }
      const page = gBrowser.selectedBrowser.getBoundingClientRect();
      window.gZenGlanceManager.openGlance({ url, clientX: page.left + event.clientX, clientY: page.top + event.clientY, width: 1, height: 1, ...this.link(url, container) });
    },
    saveImage: saveEaselImage,
    saveFile: saveEaselFile,
    openFile: openEaselFile,
  };

  // ---------- Easels as files (.easel): one to send, or all of them to keep
  function pickEaselFile(title, mode, name = "") {
    const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
    picker.init(window.browsingContext, title, Ci.nsIFilePicker[mode]);
    picker.appendFilter("Easels", "*.easel");
    picker.defaultExtension = "easel";
    if (name) {
      picker.defaultString = `${easelFileName(name)}.easel`;
    }
    return new Promise((resolve) => picker.open((answer) => resolve(answer === Ci.nsIFilePicker.returnCancel ? null : picker.file.path)));
  }
  async function saveEaselFile(ids, name, title = "Export Easel") {
    const path = await pickEaselFile(title, "modeSave", name);
    if (!path) {
      return;
    }
    try {
      await IOUtils.writeUTF8(path, await easelStore().pack(ids), { tmpPath: `${path}.tmp` });
    } catch (err) {
      console.error("[Zia] Couldn't export the easel:", err);
      Services.prompt.alert(window, title, "The file couldn't be written. Nothing was saved.");
    }
  }
  async function backUpEasels() {
    // (oldest first, so they're in the same order once they're opened again)
    const ids = (await easelStore().list()).map((easel) => easel.id).reverse();
    if (ids.length) {
      const today = new Date();
      const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
      await saveEaselFile(ids, `Easels ${day}`, "Back Up All Easels");
    }
  }
  // `file` is one dropped on an easel; without it, one's asked for
  async function openEaselFile(file = null) {
    const path = file ? null : await pickEaselFile("Open Easel File", "modeOpen");
    if (!file && !path) {
      return;
    }
    try {
      const ids = await easelStore().unpack(file ? await file.text() : await IOUtils.readUTF8(path));
      if (ids.length === 1) {
        openEasel(ids[0]);
      } else if (ids.length) {
        Services.prompt.alert(window, "Open Easel File", `${ids.length} easels were added. They're in the Library, under Easels.`);
      }
    } catch (err) {
      console.error("[Zia] Couldn't open the easel file:", err);
      Services.prompt.alert(window, "Open Easel File", "This file couldn't be opened. It may be damaged, or not a file of easels.");
    }
  }

  async function saveEaselImage(blob, name) {
    const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
    picker.init(window.browsingContext, "Save Image", Ci.nsIFilePicker.modeSave);
    picker.appendFilters(Ci.nsIFilePicker.filterImages);
    picker.defaultString = `${easelFileName(name)}.png`;
    picker.defaultExtension = "png";
    const answer = await new Promise((resolve) => picker.open(resolve));
    if (answer !== Ci.nsIFilePicker.returnCancel) {
      await IOUtils.write(picker.file.path, new Uint8Array(await blob.arrayBuffer()));
    }
  }
  const easelFileName = (name) => (name || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 80) || "Easel";

  // ---------- The button, on every space's line. Tidy Tabs' broom goes there as well, whichever
  // of the two comes first: the order is 33-easels.css's (line, broom, easel, Clear).
  function addEaselButtons() {
    for (const line of document.querySelectorAll(".pinned-tabs-container-separator")) {
      if (line.closest("zen-library") || line.querySelector(":scope > .zia-easel-button")) {
        continue;
      }
      const button = document.createXULElement("toolbarbutton");
      button.className = "zia-easel-button";
      button.setAttribute("image", EASEL_ICON);
      button.setAttribute("aria-label", "New Easel");
      button.setAttribute("tooltiptext", `New Easel (${EASEL_MAC ? "⌃⇧E" : "Alt+Shift+E"})`);
      button.addEventListener("command", (event) => {
        event.stopPropagation();
        newEasel();
      });
      button.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        openEaselButtonMenu(event);
      });
      const clear = line.querySelector(":scope > .zen-workspace-close-unpinned-tabs-button");
      line.insertBefore(button, clear);
    }
  }

  function addEaselCommands() {
    const keys = document.createXULElement("keyset");
    keys.id = "zia-easel-keys";
    const key = (id, letter, modifiers, run) => {
      const el = document.createXULElement("key");
      el.id = id;
      el.setAttribute("key", letter);
      el.setAttribute("modifiers", modifiers);
      el.addEventListener("command", run);
      keys.append(el);
    };
    // Arc's own on a Mac. Elsewhere Ctrl+Shift+E is the developer tools'.
    key("zia-key-new-easel", "E", EASEL_MAC ? "control,shift" : "alt,shift", newEasel);
    document.documentElement.append(keys);

    const popup = document.getElementById("zenCreateNewPopup");
    if (popup) {
      const item = document.createXULElement("menuitem");
      item.id = "zia-new-easel-item";
      item.setAttribute("label", "New Easel");
      item.setAttribute("image", EASEL_ICON);
      item.setAttribute("key", "zia-key-new-easel");
      item.addEventListener("command", (event) => {
        event.stopPropagation();
        newEasel();
      });
      popup.querySelector("menuseparator")?.after(item);
    }
  }

  function watchEasels() {
    let on = false;
    const spaces = new MutationObserver(addEaselButtons);
    // an easel that's deleted takes its tabs with it
    const changed = {
      observe(subject) {
        const { id } = subject.wrappedJSObject;
        const store = easelStore();
        if (store.removed.has(id)) {
          for (const tab of gBrowser.tabs.filter((one) => one.linkedBrowser?.currentURI?.spec === store.urlOf(id))) {
            gBrowser.removeTab(tab);
          }
        }
      },
    };
    const sync = () => {
      if (easelsOn() === on) {
        return;
      }
      on = !on;
      if (on) {
        registerActor("ZiaEasel", { "Screenshots:OverlaySelection": {} }, "easel helper", { version: `?v=${Date.now()}`, groups: ["browsers", "zia-easel"] });
        addEaselButtons();
        addEaselCommands();
        // (at startup the spaces aren't made yet)
        const list = document.getElementById("tabbrowser-arrowscrollbox");
        if (list) {
          spaces.observe(list, { childList: true });
        }
        Services.obs.addObserver(changed, "zia-easel-changed");
      } else {
        spaces.disconnect();
        Services.obs.removeObserver(changed, "zia-easel-changed");
        for (const el of document.querySelectorAll(".zia-easel-button, #zia-easel-keys, #zia-new-easel-item, #zia-easel-menu")) {
          el.remove();
        }
      }
      safely("easels: library", () => syncEaselLibrary(on));
    };
    // (there whether they're on or not: an easel already open in a tab goes on working)
    window.ZiaEasels = { ...easelWindow, available: () => on, create: newEasel, capture: startEaselCapture, shot: takeEaselShot, show: showEaselLibrary, open: openEasel, backUp: backUpEasels };
    safely("easels: screenshots", watchEaselPreviews);
    safely("easels: address bar", watchEaselRows);
    watchPrefs(EASELS_PREF, sync);
    sync();
    window.addEventListener("unload", () => on && Services.obs.removeObserver(changed, "zia-easel-changed"));
  }

