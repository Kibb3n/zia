  // The site panel (the site icon in the address bar): Firefox's reader view among the
  // buttons along the top, where Zen has Bookmark, and the "Extensions" heading folds the
  // extensions away. They stay folded, in every window, till it's pressed again.
  const HIDE_PANEL_EXTENSIONS_PREF = "zia.site-panel.hide-extensions";

  // Zen's own reader view button, moved up from the foot of the panel: Zen goes on greying it
  // on pages without one, and lighting it while it's open. Bookmark is hidden, not removed,
  // as Zen looks it up each time the panel opens.
  function moveReaderViewUp() {
    const reader = document.getElementById("zen-site-data-reader-mode");
    const bookmark = document.getElementById("zen-site-data-header-bookmark");
    if (!reader || !bookmark) {
      return;
    }
    reader.classList.remove("subviewbutton", "zen-interactive-button");
    reader.classList.add("zen-squircle-before", "zen-raised-button");
    reader.setAttribute("flex", "1");
    bookmark.after(reader);
    bookmark.hidden = true;
    // a tooltip, as the others up there have: Zen names the button for what it'll do ("Enter
    // Reader View", "Close Reader View") only where a screen reader finds it
    reader.removeAttribute("tooltip");
    const nameIt = () => setAttr(reader, "tooltiptext", reader.getAttribute("aria-label"));
    new MutationObserver(nameIt).observe(reader, { attributeFilter: ["aria-label"] });
    nameIt();
  }

  function foldPanelExtensions() {
    const section = document.getElementById("zen-site-data-section-addons");
    const list = document.getElementById("zen-site-data-addons");
    const label = section?.querySelector(".zen-site-data-section-header > label:first-child");
    if (!list || !label) {
      return;
    }
    // (round Zen's label, not beside it: Zen finds "Manage" as the row's second child)
    const toggle = document.createElementNS(XHTML_NS, "button");
    toggle.id = "zia-site-panel-extensions-toggle";
    toggle.setAttribute("closemenu", "none");
    toggle.setAttribute("aria-controls", list.id);
    label.replaceWith(toggle);
    toggle.append(label);
    // (it's the button that fills the row now: the label did, with the arrow far from the word)
    label.removeAttribute("flex");

    const update = () => {
      const hide = Services.prefs.getBoolPref(HIDE_PANEL_EXTENSIONS_PREF, false);
      section.toggleAttribute("zia-extensions-hidden", hide);
      toggle.setAttribute("aria-expanded", String(!hide));
      // Zen measures the list only as the panel opens, and folded it has no height: one too
      // tall to fit is made to scroll here, as Zen does it
      if (!hide && !list.hasAttribute("overflowing") && list.getBoundingClientRect().height > 420) {
        list.setAttribute("overflowing", "true");
      }
    };
    toggle.addEventListener("click", () => {
      Services.prefs.setBoolPref(
        HIDE_PANEL_EXTENSIONS_PREF,
        !Services.prefs.getBoolPref(HIDE_PANEL_EXTENSIONS_PREF, false)
      );
    });
    watchPrefs(HIDE_PANEL_EXTENSIONS_PREF, update);
    update();
  }

