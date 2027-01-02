  // ---------- Zia switched off in Sine Mods
  // Sine takes a mod's stylesheet away as it's switched off, but its script runs until Zen
  // restarts: the window was left with everything Zia had built and nothing to style it
  // (the space's name twice, no window buttons). So:
  // - the window keeps Zia's look until Zen restarts, and Zia offers to restart it;
  // - what Zia changed in Zen itself, which a restart doesn't undo, goes back to Zen's own
  //   (its sidebar button's place, a few settings, folders' and spaces' icons);
  // - and how those were is kept (KEPT_PREF), and put back when Zia's on again. Zia's own
  //   settings are left where they are, as nothing else reads them.
  // Used elsewhere: switchedOff, putZiaBack, ZIA_KEPT_ICONS.
  const KEPT_PREF = "zia.off.kept";
  const SINE_OFF_PREF = "sine.mods.disable-all";
  const ZIA_SHEET = "chrome://sine/content/zia/chrome.css";
  const UNTRIM_PREF = "browser.urlbar.untrimOnUserInteraction";
  const ACRYLIC_PREF = "zen.theme.acrylic-elements";
  const PIP_SWITCH_PREF = "media.videocontrols.picture-in-picture.enable-when-switching-tabs.enabled";
  const ZIA_PIP_SWITCH_PREF = "zia.pip.auto-on-tab-switch";
  let switchedOff = Services.prefs.getBoolPref(SINE_OFF_PREF, false);
  let holdingLook = false;

  function holdLook(hold) {
    if (hold === holdingLook) {
      return;
    }
    const { windowUtils } = window;
    try {
      if (hold) {
        windowUtils.loadSheetUsingURIString(ZIA_SHEET, windowUtils.USER_SHEET);
      } else {
        windowUtils.removeSheetUsingURIString(ZIA_SHEET, windowUtils.USER_SHEET);
      }
      holdingLook = hold;
    } catch (err) {
      // (removed rather than switched off: the stylesheet's file has gone too)
      noteError("switched off: look", err);
    }
  }

  // Zen's own again, with how it was kept. Once, whichever window gets here first.
  function putZenBack() {
    const { prefs } = Services;
    if (prefs.prefHasUserValue(KEPT_PREF)) {
      return;
    }
    const kept = {};
    prefs.clearUserPref(UNTRIM_PREF);
    if (prefs.prefHasUserValue(ACRYLIC_PREF) && !prefs.getBoolPref(ACRYLIC_PREF, true)) {
      kept.acrylic = false;
      prefs.clearUserPref(ACRYLIC_PREF);
    }
    // (only as set in Zia's settings: one set in Firefox's own is yours)
    if (prefs.prefHasUserValue(ZIA_PIP_SWITCH_PREF) && prefs.prefHasUserValue(PIP_SWITCH_PREF)) {
      kept.pip = prefs.getBoolPref(PIP_SWITCH_PREF);
      prefs.clearUserPref(PIP_SWITCH_PREF);
    }
    const toggle = CustomizableUI.getPlacementOfWidget(SIDEBAR_TOGGLE_ID);
    if (prefs.getBoolPref(SIDEBAR_TOGGLE_MOVED_PREF, false) && toggle?.area === CustomizableUI.AREA_NAVBAR) {
      kept.toggle = toggle.position;
      CustomizableUI.addWidgetToArea(SIDEBAR_TOGGLE_ID, SIDEBAR_TOGGLE_ZEN_AREA, 0);
      prefs.setBoolPref(SIDEBAR_TOGGLE_MOVED_PREF, false);
    }
    prefs.setStringPref(KEPT_PREF, JSON.stringify(kept));
  }

  function putZiaBack() {
    const { prefs } = Services;
    if (switchedOff || !prefs.prefHasUserValue(KEPT_PREF)) {
      return;
    }
    let kept = {};
    try {
      kept = JSON.parse(prefs.getStringPref(KEPT_PREF)) || {};
    } catch (err) {
      noteError("switched off: kept", err);
    }
    prefs.clearUserPref(KEPT_PREF);
    prefs.setBoolPref(UNTRIM_PREF, false);
    if ("acrylic" in kept) {
      prefs.setBoolPref(ACRYLIC_PREF, kept.acrylic);
    }
    if ("pip" in kept) {
      prefs.setBoolPref(PIP_SWITCH_PREF, kept.pip);
    }
    // (from Zen's own place only: one you've moved since is left where you put it)
    if (
      "toggle" in kept &&
      !prefs.getBoolPref(SINGLE_TOOLBAR_PREF, true) &&
      CustomizableUI.getPlacementOfWidget(SIDEBAR_TOGGLE_ID)?.area === SIDEBAR_TOGGLE_ZEN_AREA
    ) {
      CustomizableUI.addWidgetToArea(SIDEBAR_TOGGLE_ID, CustomizableUI.AREA_NAVBAR, kept.toggle);
      prefs.setBoolPref(SIDEBAR_TOGGLE_MOVED_PREF, true);
    }
  }

  // Zia's icons on folders and spaces are at addresses only Zia's script sets up, so they'd
  // be blank without it. The ones in use are saved as files beside the mods, which Sine
  // serves with Zia off (or removed), and the folders and spaces pointed at those. With Zia
  // on again they go back to its own (tablerFor, 20-icon-picker).
  async function keepIcon(url) {
    const from = [
      [`${ICON_DIR}/`, ""],
      [OWN_ICON_PREFIX, "own/"],
    ].find(([prefix]) => url?.startsWith(prefix));
    if (!from) {
      return null;
    }
    const path = from[1] + url.slice(from[0].length);
    const parts = path.split("/").map(decodeURIComponent);
    if (parts.some((part) => !part || part === ".." || /[\\/]/.test(part))) {
      return null;
    }
    const file = PathUtils.join(PathUtils.profileDir, "chrome", "sine-mods", "zia-icons", ...parts);
    const response = await fetch(url);
    await IOUtils.makeDirectory(PathUtils.parent(file), { ignoreExisting: true });
    // (a grey for where no colour's handed over: on a folder, Firefox 162 hands none, and an
    // outline drew nothing there, or a filled one black on black)
    const svg = (await response.text()).replace(/="context-(fill|stroke)"/g, '="context-$1 #9a9aa0"');
    await IOUtils.writeUTF8(file, svg);
    return `${ZIA_KEPT_ICONS}${path}`;
  }

  async function keepIcons() {
    const { folder: folders, space: spaces } = iconTargets();
    const all = [
      ...[...document.querySelectorAll("zen-folder")].map((folder) => [folders, folder]),
      ...(window.gZenWorkspaces?.getWorkspaces?.() || []).map((space) => [spaces, space.uuid]),
    ];
    for (const [target, item] of all) {
      try {
        const kept = await keepIcon(target.icon(item));
        if (kept && switchedOff) {
          await target.set(item, kept);
        }
      } catch (err) {
        noteError("switched off: icon", err);
      }
    }
  }

  async function offerRestart() {
    const { prompt, startup, obs } = Services;
    const title = prompt.BUTTON_TITLE_IS_STRING;
    const answer = await prompt.asyncConfirmEx(
      window.browsingContext,
      prompt.MODAL_TYPE_INTERNAL_WINDOW,
      "Restart Zen to finish switching Zia off",
      "Zen has its own look back once it restarts. Your tabs open again, and your Zia settings are kept for when you switch it back on.",
      prompt.BUTTON_POS_0 * title + prompt.BUTTON_POS_1 * title,
      "Restart",
      "Later",
      null,
      null,
      false
    );
    if (answer.getProperty("buttonNumClicked") !== 0 || !switchedOff) {
      return;
    }
    // (asked first, as Firefox does, so a download or an open form can still stop it)
    const cancel = Cc["@mozilla.org/supports-PRBool;1"].createInstance(Ci.nsISupportsPRBool);
    obs.notifyObservers(cancel, "quit-application-requested", "restart");
    if (!cancel.data) {
      startup.quit(Ci.nsIAppStartup.eAttemptQuit | Ci.nsIAppStartup.eRestart);
    }
  }

  async function ziaIsOff() {
    if (Services.prefs.getBoolPref(SINE_OFF_PREF, false)) {
      return true;
    }
    const mods = await IOUtils.readJSON(PathUtils.join(PathUtils.profileDir, "chrome", "sine-mods", "mods.json"));
    return !mods.zia?.enabled;
  }

  async function checkSwitchedOff() {
    // (Sine's stylesheet gone: Zia's is put straight back, before the window's drawn without it)
    if (!getComputedStyle(root).getPropertyValue("--zia-spring-time")) {
      holdLook(true);
    }
    let off = switchedOff;
    try {
      off = await ziaIsOff();
    } catch (err) {
      noteError("switched off: mods", err);
    }
    holdLook(off);
    if (off === switchedOff) {
      return;
    }
    switchedOff = off;
    if (isLittleZenWindow()) {
      return;
    }
    if (!off) {
      safely("putZiaBack", putZiaBack);
      moveOffOldIcons();
      return;
    }
    safely("putZenBack", putZenBack);
    await keepIcons();
    // (asked in one window only)
    const first = [...Services.wm.getEnumerator("navigator:browser")].find(
      (win) => win.__ziaLoaded && win.document.documentElement.getAttribute("zen-little-window") !== "true"
    );
    if (switchedOff && first === window) {
      await offerRestart();
    }
  }

  // Sine puts each mod's settings in the window afresh (.sine-theme-strings) as any mod is
  // switched on or off, updated or removed. Its switch for all of them only sets a setting.
  function watchSwitchedOff() {
    const check = () => checkSwitchedOff().catch((err) => noteError("switched off", err));
    const isSines = (node) => node.classList?.contains("sine-theme-strings");
    const observer = new MutationObserver((records) => {
      if (records.some((record) => [...record.addedNodes, ...record.removedNodes].some(isSines))) {
        check();
      }
    });
    observer.observe(document.body, { childList: true });
    window.addEventListener("unload", () => observer.disconnect(), { once: true });
    watchPrefs(SINE_OFF_PREF, check);
  }

