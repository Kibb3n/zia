  const URLBAR_POSITION_PREF = "zia.urlbar.position";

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
  const simplePopUp = () =>
    !Services.prefs.getBoolPref(LONGER_POP_UP_PREF, false) &&
    Services.prefs.getBoolPref("zia.urlbar.dia-style", true) &&
    Services.prefs.getBoolPref("zia.urlbar.zia-look", true);

  // Options in Sine's settings that are on by default (the rest are set
  // one by one in applyZenDefaults), and the ones watched as they change.
  const ZIA_OPTIONS = [
    "zia.urlbar.dia-style",
    "zia.newtab.real-tab",
    "zia.tabs.sound-bars",
    "zia.toolbar.site-color",
    "zia.split.drop-cards",
    "zia.page.rounding",
  ];
  const WATCHED_OPTIONS = ["zia.urlbar.zia-look", "zia.urlbar.dia-style", LONGER_POP_UP_PREF, "zia.newtab.real-tab", "zia.toolbar.site-color", "zia.split.drop-cards"];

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
