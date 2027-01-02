  // ---------- Zen's sidebar button, at the start of the toolbar
  // With the toolbar along the top, Zen leaves its sidebar button in the sidebar's top row,
  // after the space's name; Dia has it at the toolbar's start, before back and forward (Olly,
  // 28 Nov). It's moved there while that layout's on, and back to Zen's place in the single
  // toolbar (where Zen keeps it out of the row), after any button you've put before it there. Only
  // from Zen's own place: one moved by hand is left where it was put.
  // Used elsewhere: placeSidebarToggle, sidebarToggleToToolbar, sidebarToggleToRow.
  const SIDEBAR_TOGGLE_ID = "zen-toggle-compact-mode";
  const SIDEBAR_TOGGLE_ZEN_AREA = "zen-sidebar-top-buttons";
  const SIDEBAR_TOGGLE_MOVED_PREF = "zia.toolbar.sidebar-toggle-moved";
  const SIDEBAR_TOGGLE_ROW_POSITION_PREF = "zia.toolbar.sidebar-toggle-row-position";
  const SINGLE_TOOLBAR_PREF = "zen.view.use-single-toolbar";

  function moveSidebarToggle() {
    const placement = CustomizableUI.getPlacementOfWidget(SIDEBAR_TOGGLE_ID);
    if (!placement || switchedOff) {
      return;
    }
    const single = Services.prefs.getBoolPref(SINGLE_TOOLBAR_PREF, true);
    const moved = Services.prefs.getBoolPref(SIDEBAR_TOGGLE_MOVED_PREF, false);
    if (!single && placement.area === SIDEBAR_TOGGLE_ZEN_AREA) {
      const back = CustomizableUI.getPlacementOfWidget("back-button");
      const at = back?.area === CustomizableUI.AREA_NAVBAR ? back.position : 0;
      sidebarToggleToToolbar(at);
    } else if (single && moved && placement.area === CustomizableUI.AREA_NAVBAR) {
      sidebarToggleToRow();
    }
  }

  function sidebarToggleToToolbar(at) {
    const { position } = CustomizableUI.getPlacementOfWidget(SIDEBAR_TOGGLE_ID);
    Services.prefs.setIntPref(SIDEBAR_TOGGLE_ROW_POSITION_PREF, position);
    CustomizableUI.addWidgetToArea(SIDEBAR_TOGGLE_ID, CustomizableUI.AREA_NAVBAR, at);
    Services.prefs.setBoolPref(SIDEBAR_TOGGLE_MOVED_PREF, true);
  }

  function sidebarToggleToRow() {
    const position = Services.prefs.getIntPref(SIDEBAR_TOGGLE_ROW_POSITION_PREF, 0);
    // (kept out of the overflow menu for the move: the toolbar shares that menu with the row, and
    // takes what's put straight in it. What doesn't fit the row goes there just after)
    const toggles = [...Services.wm.getEnumerator("navigator:browser")]
      .map((win) => win.document.getElementById(SIDEBAR_TOGGLE_ID))
      .filter(Boolean);
    toggles.forEach((toggle) => toggle.setAttribute("overflows", "false"));
    CustomizableUI.addWidgetToArea(SIDEBAR_TOGGLE_ID, SIDEBAR_TOGGLE_ZEN_AREA, position);
    toggles.forEach((toggle) => toggle.removeAttribute("overflows"));
    Services.prefs.clearUserPref(SIDEBAR_TOGGLE_ROW_POSITION_PREF);
    Services.prefs.setBoolPref(SIDEBAR_TOGGLE_MOVED_PREF, false);
    sidebarToggleBeforeArrows();
  }

  // Zen's row has its own buttons, a separator, then the toolbar's, which aren't counted as the
  // row's. So with none of its own to go in front of, the sidebar button is put at the row's end,
  // after reload. It goes back to the separator's other side, where it is when Zen starts.
  function sidebarToggleBeforeArrows() {
    for (const { document: doc } of Services.wm.getEnumerator("navigator:browser")) {
      const toggle = doc.getElementById(SIDEBAR_TOGGLE_ID);
      const separator = doc.getElementById("zen-sidebar-top-buttons-separator");
      if (
        toggle &&
        toggle.parentNode === separator?.parentNode &&
        separator.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING
      ) {
        separator.before(toggle);
      }
    }
  }

  // With the address bar in the sidebar, its top row is the sidebar button, then back, forward
  // and reload at the far end. Reload saved beside the sidebar button goes back after forward,
  // once: Customize Toolbar can't put the arrows before it, as Zen keeps those to their own bar.
  // One moved by hand after that is left where it was put.
  const RELOAD_ID = "stop-reload-button";
  const RELOAD_PLACED_PREF = "zia.toolbar.reload-placed";

  function placeReloadAfterForward() {
    if (!Services.prefs.getBoolPref(SINGLE_TOOLBAR_PREF, true) || Services.prefs.getBoolPref(RELOAD_PLACED_PREF, false)) {
      return;
    }
    const forward = CustomizableUI.getPlacementOfWidget("forward-button");
    if (forward?.area !== CustomizableUI.AREA_NAVBAR) {
      return;
    }
    Services.prefs.setBoolPref(RELOAD_PLACED_PREF, true);
    if (CustomizableUI.getPlacementOfWidget(RELOAD_ID)?.area !== SIDEBAR_TOGGLE_ZEN_AREA) {
      return;
    }
    // (found first: the move takes it out of the page, and Zen can't put it back in while the
    // toolbar's buttons are in the sidebar, as it looks for its neighbour in the other bar)
    const windows = [...Services.wm.getEnumerator("navigator:browser")].map((win) => [win.document, win.document.getElementById(RELOAD_ID)]);
    CustomizableUI.addWidgetToArea(RELOAD_ID, CustomizableUI.AREA_NAVBAR, forward.position + 1);
    for (const [doc, reload] of windows) {
      const arrow = doc.getElementById("forward-button");
      if (reload && arrow && arrow.nextElementSibling !== reload) {
        reload.setAttribute("cui-areatype", "toolbar");
        arrow.after(reload);
      }
    }
  }

  function placeSidebarToggle() {
    moveSidebarToggle();
    safely("placeReloadAfterForward", placeReloadAfterForward);
    // (after Zen's own handling of a layout change, which puts its toolbars back together)
    const onLayout = () => setTimeout(() => safely("moveSidebarToggle", moveSidebarToggle), 300);
    Services.prefs.addObserver(SINGLE_TOOLBAR_PREF, onLayout);
    window.addEventListener("unload", () => Services.prefs.removeObserver(SINGLE_TOOLBAR_PREF, onLayout), { once: true });
    // Back into the sidebar, it's moved as soon as Zen has put the row together. In a narrow
    // sidebar what doesn't fit goes to the overflow menu just after, and taking this one out of
    // there later left reload beside the address bar.
    const root = document.documentElement;
    new MutationObserver(() => {
      if (root.hasAttribute("zen-single-toolbar")) {
        safely("moveSidebarToggle", moveSidebarToggle);
      }
    }).observe(root, { attributeFilter: ["zen-single-toolbar"] });
  }
