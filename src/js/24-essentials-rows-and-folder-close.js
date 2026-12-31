  // Optional: the last essential stretches across whatever's left of its row.
  // The grid can't span "to the end of the row" by itself, so Zia counts the
  // columns and sets the span.
  const FILL_ROW_PREF = "zia.essentials.fill-row";
  // Zia's narrower essentials (off: Zen's widths, which already fill the row)
  const ZIA_WIDTH_PREF = "zia.essentials.zia-width";

  // The grid's own columns, worked out as the grid does (as many as fit at
  // the tiles' least width). Its computed column list also holds the extra
  // columns a span wider than the grid creates; counting those grew the
  // span, which made more of them, until tiles were squeezed into slivers.
  const TWO_PER_ROW_PREF = "zia.essentials.two-per-row";

  function gridColumns(grid) {
    if (Services.prefs.getBoolPref(TWO_PER_ROW_PREF, false)) {
      return 2;
    }
    const style = getComputedStyle(grid);
    const width = grid.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    const gap = parseFloat(style.columnGap) || 0;
    const least = parseFloat(getComputedStyle(root).getPropertyValue("--zia-essential-min-width")) || 54;
    return Math.max(1, Math.floor((width + gap) / (least + gap)));
  }

  function fillEssentialRows() {
    const on =
      Services.prefs.getBoolPref(FILL_ROW_PREF, false) &&
      (Services.prefs.getBoolPref(ZIA_WIDTH_PREF, true) || Services.prefs.getBoolPref(TWO_PER_ROW_PREF, false)) &&
      root.getAttribute("zen-sidebar-expanded") === "true";
    const wanted = new Map();
    if (on) {
      for (const grid of document.querySelectorAll(".zen-essentials-container")) {
        const tabs = [...grid.children].filter((tab) =>
          tab.matches?.(".tabbrowser-tab[zen-essential]:not([hidden], [zia-essential-proxy])")
        );
        const columns = gridColumns(grid);
        // (a single row already spans the sidebar: the grid folds away the
        // columns it doesn't need)
        const empty = columns - (tabs.length % columns || columns);
        // (a tab dragged over them has a cell here meanwhile, Zen's placeholder: beside the last
        // one, not a row under it, or that slid along at its full width, out over the page)
        const dragged = grid.querySelector(":scope > vbox:not(.tabbrowser-tab)") ? 1 : 0;
        if (tabs.length > columns && empty > dragged) {
          wanted.set(tabs[tabs.length - 1], empty + 1 - dragged);
        }
      }
    }
    for (const tab of document.querySelectorAll(".tabbrowser-tab[zia-fill-row]")) {
      if (!wanted.has(tab)) {
        tab.removeAttribute("zia-fill-row");
        tab.style.removeProperty("grid-column");
      }
    }
    for (const [tab, span] of wanted) {
      if (tab.style.getPropertyValue("grid-column") !== `span ${span}`) {
        tab.style.setProperty("grid-column", `span ${span}`);
      }
      tab.setAttribute("zia-fill-row", "true");
    }
  }

  // An essential much wider than it's tall (the last one stretched along its row, or a row of
  // one or two) has the colour round it, while it's open, made from its icon's strongest hues
  // (04-tabs-sound-bars-and-essentials.css). Zen's, the icon itself blurred, is as tall as the
  // tile: turning (28s-ultra.js), it left a wide one's ends bare, and unturned it repeated.
  const WIDE_ESSENTIAL = 2.2;

  function markWideEssentials() {
    for (const tab of document.querySelectorAll(".zen-essentials-container > .tabbrowser-tab[zen-essential]")) {
      const { width, height } = boundsOf(tab);
      if (!width) {
        continue;
      }
      const wide = width > height * WIDE_ESSENTIAL && !tab.hasAttribute("zia-split-tile");
      tab.toggleAttribute("zia-wide", wide);
      if (wide) {
        faviconPalette(tab).then((palette) => {
          // (undefined: its icon changed meanwhile, and comes round again)
          if (palette !== undefined) {
            palette?.forEach((color, i) => tab.style.setProperty(`--zia-hue-${i + 1}`, color));
            tab.toggleAttribute("zia-hues", !!palette);
          }
        });
      }
    }
  }

  function watchEssentialRows() {
    const essentials = document.getElementById("zen-essentials");
    if (!essentials) {
      return;
    }
    let frame = 0;
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          fillEssentialRows();
          safely("markWideEssentials", markWideEssentials);
        });
      }
    };
    new MutationObserver(schedule).observe(essentials, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "zen-essential"],
    });
    new ResizeObserver(schedule).observe(essentials);
    new MutationObserver(schedule).observe(root, { attributes: true, attributeFilter: ["zen-sidebar-expanded"] });
    window.addEventListener("ZenWorkspacesUIUpdate", schedule);
    gBrowser.tabContainer.addEventListener("TabAttrModified", (event) => {
      if (event.detail?.changed?.includes("image") && event.target.hasAttribute("zia-wide")) {
        schedule();
      }
    });
    watchPrefs([FILL_ROW_PREF, ZIA_WIDTH_PREF, TWO_PER_ROW_PREF], schedule);
    schedule();
  }

  // Zen's pill back to the open tab, when that's scrolled out of sight, stayed up after the tab
  // went into the essentials, which have nowhere to scroll: Zen looks again only as another tab
  // is opened. (While a tab's dragged it's hidden too, 06-folders-and-sidebar.css.)
  function hideScrollPillForEssentials() {
    const show = (away) => {
      for (const pill of document.querySelectorAll(".zen-workspace-scroll-to-tab")) {
        pill.toggleAttribute("zia-away", away);
      }
    };
    window.addEventListener("TabAddedToEssentials", () => {
      if (gBrowser.selectedTab.hasAttribute("zen-essential")) {
        show(true);
      }
    });
    // (a moment for Zen to see it's back in the list)
    window.addEventListener("TabRemovedFromEssentials", () => setTimeout(() => {
      show(gBrowser.selectedTab.hasAttribute("zen-essential"));
    }, 500));
    gBrowser.tabContainer.addEventListener("TabSelect", () => show(false));
  }

  function watchFolderCloseButtons() {
    const addAll = () => {
      for (const folder of document.querySelectorAll("zen-folder")) {
        addFolderCloseButton(folder);
      }
    };
    addAll();
    setTimeout(addAll, 1500);
    gBrowser.tabContainer.addEventListener("TabGroupCreate", (event) => addFolderCloseButton(event.target));
  }

