  const URLBAR_POSITION_PREF = "zia.urlbar.position";
  // (the bottom, chosen before the address bar went in the sidebar: back to it after. Not named
  // zia.urlbar.position-anything: whatever watches a setting hears of every one starting the same)
  const URLBAR_BOTTOM_PREF = "zia.urlbar.bottom-before";
  const SIDEBAR_EXPANDED_PREF = "zen.view.sidebar-expanded";

  // The address bar's place starts as Zen's layout has it, in the sidebar or along the top, and
  // the two stay in step: the layout changed in Zen's settings shows in Zia's, and the sidebar,
  // top or bottom picked in Zia's changes Zen's layout.
  function followZenLayout() {
    const { prefs } = Services;
    const inSidebar = () => prefs.getBoolPref(SINGLE_TOOLBAR_PREF, true) && prefs.getBoolPref(SIDEBAR_EXPANDED_PREF, true);
    const follow = () => {
      const sidebar = inSidebar();
      let bottom = prefs.getStringPref(URLBAR_POSITION_PREF, "top") === "bottom";
      if (sidebar && bottom) {
        prefs.setBoolPref(URLBAR_BOTTOM_PREF, true);
      } else if (!sidebar && prefs.getBoolPref(URLBAR_BOTTOM_PREF, false)) {
        prefs.clearUserPref(URLBAR_BOTTOM_PREF);
        bottom = true;
      }
      // (set before its default is: every window's onPick hears of each step, and would take a
      // place that isn't the layout's for one you'd picked)
      prefs.setStringPref(URLBAR_POSITION_PREF, sidebar ? "sidebar" : bottom ? "bottom" : "top");
      prefs.getDefaultBranch("").setStringPref(URLBAR_POSITION_PREF, sidebar ? "sidebar" : "top");
      if (sidebar || !bottom) {
        prefs.clearUserPref(URLBAR_POSITION_PREF);
      }
    };
    const onPick = () => {
      const sidebar = prefs.getStringPref(URLBAR_POSITION_PREF, "top") === "sidebar";
      if (sidebar === inSidebar()) {
        return;
      }
      prefs.clearUserPref(URLBAR_BOTTOM_PREF);
      prefs.setBoolPref(SINGLE_TOOLBAR_PREF, sidebar);
      if (sidebar) {
        prefs.setBoolPref(SIDEBAR_EXPANDED_PREF, true);
      }
    };
    follow();
    watchPrefs([SINGLE_TOOLBAR_PREF, SIDEBAR_EXPANDED_PREF], follow);
    watchPrefs(URLBAR_POSITION_PREF, onPick);
  }

  function watchUrlbarPosition() {
    const apply = () => {
      let position = "top";
      try {
        position = Services.prefs.getStringPref(URLBAR_POSITION_PREF, "top");
      } catch (err) {
        noteError("options: apply", err);
      }
      root.setAttribute("zia-urlbar-position", position === "bottom" ? "bottom" : "top");
      requestAnimationFrame(() => {
        rememberClosedText();
        schedulePanes();
      });
    };
    apply();
    watchPrefs(URLBAR_POSITION_PREF, apply);
  }

  // The address bar's list is as short and plain as Dia's unless "Longer pop-up list" is on (18b-simple-pop-up.css
  // has its look). Zia's pop-up only, never Zen's own.
  const LONGER_POP_UP_PREF = "zia.urlbar.longer-list";
  const SIMPLE_POP_UP_ROWS = 6;
  const FIREFOX_POP_UP_ROWS = 10;
  // Your search engine's suggestions as you type, which Zen has off. (Suggestions, not the results themselves: search engines
  // answer a page of results asked for by anything but a tab with a CAPTCHA, and then your own searches too.)
  const SUGGESTIONS_PREF = "zia.urlbar.search-suggestions";
  const simplePopUp = () =>
    !Services.prefs.getBoolPref(LONGER_POP_UP_PREF, false) &&
    Services.prefs.getBoolPref("zia.urlbar.dia-style", true) &&
    Services.prefs.getBoolPref("zia.urlbar.zia-look", true);

  // Options in Sine's settings that are on by default (the rest are set
  // one by one in applyZenDefaults), and the ones watched as they change.
  const ZIA_OPTIONS = [
    "zia.urlbar.dia-style",
    SUGGESTIONS_PREF,
    "zia.newtab.real-tab",
    "zia.tabs.sound-bars",
    "zia.toolbar.site-color",
    "zia.split.drop-cards",
    "zia.page.rounding",
  ];
  const WATCHED_OPTIONS = ["zia.urlbar.zia-look", "zia.urlbar.dia-style", LONGER_POP_UP_PREF, SUGGESTIONS_PREF, "zia.newtab.real-tab", "zia.toolbar.site-color", "zia.split.drop-cards"];

  function watchOptions() {
    const urlbar = gURLBar?.textbox || document.getElementById("urlbar");
    const apply = () => {
      // (Zen's own address bar takes Zen's pop-up with it)
      urlbar?.toggleAttribute(
        "zia-classic",
        !Services.prefs.getBoolPref("zia.urlbar.dia-style", true) || !Services.prefs.getBoolPref("zia.urlbar.zia-look", true)
      );
      // Off gives Cmd/Ctrl+T back to Zen's floating address bar, and tab
      // drops on the page back to Zen's own split.
      try {
        const defaults = Services.prefs.getDefaultBranch("");
        defaults.setBoolPref("zen.urlbar.replace-newtab", !Services.prefs.getBoolPref("zia.newtab.real-tab", true));
        // (a value of Zen's own saved for it outranked the setting, and new tabs kept opening
        // with it off: Zia's setting decides, #618)
        Services.prefs.clearUserPref("zen.urlbar.replace-newtab");
        defaults.setBoolPref("zen.splitView.enable-tab-drop", !Services.prefs.getBoolPref("zia.split.drop-cards", true));
        // (the default only: a number of your own in about:config stays)
        defaults.setIntPref("browser.urlbar.maxRichResults", simplePopUp() ? SIMPLE_POP_UP_ROWS : FIREFOX_POP_UP_ROWS);
        // (defaults too, so off in Zen's own Search settings is off; never in a private window, which has its own setting)
        const suggestions = Services.prefs.getBoolPref(SUGGESTIONS_PREF, true);
        defaults.setBoolPref("browser.search.suggest.enabled", suggestions);
        defaults.setBoolPref("browser.urlbar.suggest.searches", suggestions);
      } catch (err) {
        noteError("options: apply (2)", err);
      }
    };
    const onChange = () => {
      apply();
      appliedColorKey = null;
      updateColor();
    };
    apply();
    watchPrefs(WATCHED_OPTIONS, onChange);
  }

  const FEATURES = ["media-player", "find-bar", "icon-picker", "undo-close", "folder-icon-suggest", "tab-hover-cards", "tab-numbers", "ai-sidebar"];

  function featureOn(name) {
    try {
      return Services.prefs.getBoolPref(`zia.features.${name}`, true);
    } catch (err) {
      return true;
    }
  }

  function ifOn(feature, name, fn) {
    if (featureOn(feature)) {
      safely(name, fn);
    }
  }
