  // ---------- Zen's Library: Clear in Downloads, and rows measured off the tabs
  // Off with "Zen's own Library look" (zia.library.zen-look): Zia leaves the
  // Library as Zen draws it (24-library.css is off then too).
  const LIBRARY_ZEN_LOOK_PREF = "zia.library.zen-look";
  const libraryZenLook = () => Services.prefs.getBoolPref(LIBRARY_ZEN_LOOK_PREF, false);

  // The Library's rows (and the downloads that fan out above its button)
  // take the tabs' own padding before the icon and gap after it, measured
  // off a tab as the Bookmarks and History panels' rows are
  // (28h-sidebar-panels.js)
  function matchLibraryRowsToTabs() {
    const sizes = tabMeasurements();
    if (!sizes) {
      return;
    }
    // (written only when they've changed: on the root, a write has the whole window's styles
    // looked over again, and this runs as the Library starts to slide in)
    for (const [name, value] of [["--zia-lib-row-pad", sizes["--zia-row-pad"]], ["--zia-lib-icon-gap", sizes["--zia-row-icon-gap"]]]) {
      if (root.style.getPropertyValue(name) !== value) {
        root.style.setProperty(name, value);
      }
    }
  }

  // ---------- Media's tiles catch the light
  // Over a picture in the Library's Media, the tile leans a little towards
  // the cursor, its fine edge lights up nearest it, and the picture on it
  // lifts a touch, its shadow falling the other way (24-library.css draws
  // it from where the cursor is, set here). Still for anyone whose system
  // asks for less motion.
  function liftMediaUnderCursor(library) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const TILT = 8;
    let current = null;
    const settle = (item) => {
      if (!item) {
        return;
      }
      item.removeAttribute("zia-lifting");
      for (const name of ["--zia-lift-rx", "--zia-lift-ry", "--zia-lift-sx", "--zia-lift-sy", "--zia-lift-mx", "--zia-lift-my", "--zia-lift"]) {
        item.style.removeProperty(name);
      }
    };
    library.addEventListener("pointermove", (event) => {
      const item = event.target.closest?.(".zen-library-media-item");
      if (item !== current) {
        settle(current);
        current = item;
      }
      if (!item || still.matches || libraryZenLook()) {
        return;
      }
      const box = item.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
      const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
      item.setAttribute("zia-lifting", "true");
      item.style.setProperty("--zia-lift", "1");
      item.style.setProperty("--zia-lift-ry", `${((x - 0.5) * 2 * TILT).toFixed(2)}deg`);
      item.style.setProperty("--zia-lift-rx", `${((0.5 - y) * 2 * TILT).toFixed(2)}deg`);
      item.style.setProperty("--zia-lift-sx", `${(-(x - 0.5) * 8).toFixed(1)}px`);
      item.style.setProperty("--zia-lift-sy", `${(-(y - 0.5) * 8).toFixed(1)}px`);
      item.style.setProperty("--zia-lift-mx", `${(x * 100).toFixed(1)}%`);
      item.style.setProperty("--zia-lift-my", `${(y * 100).toFixed(1)}%`);
    });
    library.addEventListener("pointerleave", () => {
      settle(current);
      current = null;
    });
  }

  // ---------- The chosen section's tile slides between sections
  // One lit tile behind the section buttons, moved to the chosen one, so
  // choosing another slides it there along the column, with Zia's spring,
  // rather than one going out and the other coming on (24-library.css).
  // Each space's card in the Library light or dark as that space makes the window (Zen's own
  // call for it, from its colour), whatever the space now open: a light space's card had white
  // text in a dark one, and the other way round, its tabs too (24-library.css, #514)
  function inkLibrarySpaces(library) {
    for (const card of library.querySelectorAll(".zen-library-space[data-uuid]")) {
      const space = window.gZenWorkspaces?.getWorkspaceFromId?.(card.dataset.uuid);
      const dark = space ? window.gZenThemePicker?.getGradientForWorkspace?.(space, { getGradient: false })?.isDarkMode : undefined;
      if (typeof dark === "boolean" && card.getAttribute("zia-card-dark") !== String(dark)) {
        card.setAttribute("zia-card-dark", String(dark));
      }
    }
  }

  // Advanced Tab Groups' groups in the Library's Spaces get their folder icon too: Zen copies
  // each row bare and fills a folder's icon box itself, but a group's box is one Advanced Tab
  // Groups adds to the real group (its folder look), so the copy had none and its name sat
  // beside an empty space (#567). The copy takes the real group's box as it is now.
  function iconLibraryGroups(library) {
    for (const copy of library.querySelectorAll("tab-group[zen-library-copy][atg-folder-look]:not([split-view-group])")) {
      const head = copy.querySelector(":scope > .tab-group-label-container");
      if (!head || head.querySelector(":scope > .tab-group-folder-icon") || !copy.id.endsWith("-copy")) {
        continue;
      }
      const real = document.getElementById(copy.id.slice(0, -"-copy".length));
      const box = real?.localName === "tab-group" ? real.querySelector(":scope > .tab-group-label-container > .tab-group-folder-icon") : null;
      if (!box) {
        continue;
      }
      const clone = box.cloneNode(true);
      for (const el of clone.querySelectorAll("[id]")) {
        el.removeAttribute("id");
      }
      head.prepend(clone);
    }
  }

  // How far the page beside the open Library covers its edge, measured as it is (24-library.css
  // keeps the Library clear of it by that much): Zen moves the page aside by its own reckoning
  // of the gaps round it, not Zia's, so it fell short or over by a few pixels, more or less
  // with the sidebar pinned or hidden (#476, #512). Measured once it's all at rest, and kept for
  // the next time it opens: measured as it slid, it was wrong, then put right, and each had the
  // whole Library laid out again.
  let libraryFit = 0;
  function fitLibraryToPage(library, again = true) {
    clearTimeout(libraryFit);
    libraryFit = setTimeout(() => {
      // (still moving: this is called again as each of these goes)
      if (!library.hasAttribute("open") || library.hasAttribute("transitioning") || library.hasAttribute("sizing")) {
        return;
      }
      const page = document.getElementById("zen-appcontent-wrapper")?.getBoundingClientRect();
      const box = library.getBoundingClientRect();
      if (!page?.width || !box.width) {
        return;
      }
      const onRight = root.getAttribute("zen-right-side") === "true";
      const overlap = Math.max(0, Math.ceil(onRight ? page.right - box.left : box.right - page.left));
      const now = overlap ? `${overlap}px` : "";
      if (library.style.getPropertyValue("--zia-lib-page-overlap") !== now) {
        setStyle(library, "--zia-lib-page-overlap", now || null);
      }
      // (and once more: the page can settle a few pixels on, a moment after)
      if (again) {
        fitLibraryToPage(library, false);
      }
    }, again ? 60 : 500);
  }

  function railLibrarySections(library) {
    const column = library.querySelector("#zen-library-sidebar-tabs");
    if (!column) {
      return;
    }
    let rail = column.querySelector(":scope > .zia-library-rail");
    // (none with Zen's own Library look: unstyled but for its glass edge, it sat
    // as an empty box under the sections)
    if (libraryZenLook()) {
      rail?.remove();
      return;
    }
    if (!rail) {
      rail = document.createElementNS(XHTML_NS, "div");
      rail.className = "zia-library-rail";
      column.appendChild(rail);
      new ResizeObserver(() => placeRail(column, rail, true)).observe(column);
    }
    placeRail(column, rail, !rail.hasAttribute("placed"));
  }

  function placeRail(column, rail, instantly) {
    const tab = column.querySelector(".zen-library-tab[active]");
    if (!tab) {
      rail.hidden = true;
      return;
    }
    const box = tab.getBoundingClientRect();
    const top = box.top - column.getBoundingClientRect().top + column.scrollTop;
    if (!box.height) {
      return;
    }
    const moved = rail.hasAttribute("placed") && rail.style.transform !== `translateY(${top}px)`;
    rail.hidden = false;
    rail.toggleAttribute("instant", instantly);
    rail.style.height = `${box.height}px`;
    rail.style.transform = `translateY(${top}px)`;
    rail.setAttribute("placed", "true");
    if (instantly) {
      requestAnimationFrame(() => rail.removeAttribute("instant"));
    } else if (moved && ultraOn()) {
      // (with Ultra on, it stretches and squashes on the way, 28s-ultra.js)
      ultraRailSquash(rail);
    }
  }

  // ---------- The simpler Library: long days folded
  // Unless "Longer Library lists" is on, a day's (or a site's) pages in History past the latest five wait
  // behind "Show more" at its foot (24-library.css hides them while the group holds that
  // button and isn't unfolded). A search shows all it finds.
  const LONGER_LIBRARY_PREF = "zia.library.longer-lists";
  const librarySimple = () => !Services.prefs.getBoolPref(LONGER_LIBRARY_PREF, false) && !libraryZenLook();
  const FOLDED_ROWS = 5;

  function foldLibraryDays(library) {
    const section = library.querySelector("zen-library-history-section");
    if (!section) {
      return;
    }
    const on = librarySimple() && !section.searchQuery;
    let rows = 0;
    for (const group of section.querySelectorAll(".zen-library-group")) {
      const count = group.querySelectorAll(":scope > .zen-library-row").length;
      rows += count;
      let more = group.querySelector(":scope > .zia-library-more");
      // (one or two over aren't worth a button)
      if (!on || count <= FOLDED_ROWS + 2 || !group.querySelector(":scope > h3")) {
        more?.remove();
        continue;
      }
      if (!more) {
        more = document.createElementNS(XHTML_NS, "button");
        more.className = "zia-library-more";
        more.addEventListener("click", () => {
          group.toggleAttribute("zia-unfolded");
          foldLibraryDays(library);
        });
        group.appendChild(more);
      }
      const unfolded = group.hasAttribute("zia-unfolded");
      const label = unfolded ? "Show less" : `Show ${count - FOLDED_ROWS} more`;
      if (more.textContent !== label) {
        more.textContent = label;
        more.setAttribute("aria-expanded", String(unfolded));
      }
    }
    // Zen fetches the next hundred pages as the list's end comes into view, once each time it
    // does. Folded, a hundred can leave the end in view still, and no more came: asked for here,
    // whenever the last ask brought some (it stops by itself once there are none left).
    if (!on || section.ziaFoldedRows === rows) {
      section.ziaFoldedRows = on ? rows : null;
      return;
    }
    section.ziaFoldedRows = rows;
    const list = section.querySelector(".zen-library-search-results")?.getBoundingClientRect();
    const end = section.querySelector(".zen-library-search-sentinel")?.getBoundingClientRect();
    if (list?.height && end && end.top < list.bottom + 200) {
      section.onListScrolledToEnd();
    }
  }

  // What a single line leaves out (the whole title, the address, when), as the row's tooltip,
  // set as it's pointed at rather than on hundreds of rows at once
  function tipLibraryRow(event) {
    const row = event.target.closest?.(":is(zen-library-history-section, zen-library-downloads-section) .zen-library-row");
    if (!row) {
      return;
    }
    if (!librarySimple()) {
      row.removeAttribute("title");
      return;
    }
    const parts = [".zen-library-row-title", ".zen-library-visit-url", ".zen-library-visit-date", ".zen-library-download-status", ".zen-library-download-url"];
    const tip = parts.map((part) => row.querySelector(part)?.textContent.trim()).filter(Boolean).join("\n");
    if (row.getAttribute("title") !== tip) {
      row.setAttribute("title", tip);
    }
  }

  // Boosts by their site, in one line each: Zen names every one "My Boost" till it's renamed, so
  // the site leads and a name of your own follows it (both drawn by 24-library.css; the row's
  // own words are Zen's to redraw), in the sites' order
  function nameLibraryBoosts(library) {
    const rows = [...library.querySelectorAll(".zen-library-boost-row")];
    const on = librarySimple();
    const sites = new Map();
    for (const row of rows) {
      const text = row.querySelector(".zen-library-row-text");
      const site = row.querySelector(".zen-library-row-subtitle")?.textContent.trim().replace(/^www\./, "") || "";
      const name = row.querySelector(".zen-library-row-title")?.textContent.trim() || "";
      if (text && text.getAttribute("zia-site") !== (on ? site : null)) {
        on ? text.setAttribute("zia-site", site) : text.removeAttribute("zia-site");
      }
      row.toggleAttribute("zia-named", on && !!name && name !== "My Boost");
      sites.set(row, `${site} ${name}`);
    }
    rows.sort((a, b) => sites.get(a).localeCompare(sites.get(b))).forEach((row, i) => {
      const order = on ? String(i) : "";
      if (row.style.order !== order) {
        row.style.order = order;
      }
    });
  }

  // While you search, the first thing found is picked, as in the address bar: the arrows move
  // the pick, Return opens it
  const LIBRARY_SEARCHED = ":is(zen-library-history-section, zen-library-downloads-section, zen-library-boosts-section, zia-library-chats)";
  const libraryRows = (section) =>
    [...section.querySelectorAll(".zen-library-row")]
      .filter((row) => row.getBoundingClientRect().height)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);

  function pickLibraryRow(section, row) {
    for (const old of section.querySelectorAll(".zen-library-row[zia-picked]")) {
      if (old !== row) {
        old.removeAttribute("zia-picked");
      }
    }
    row?.setAttribute("zia-picked", "true");
  }

  function pickInLibrary(library) {
    for (const section of library.querySelectorAll(LIBRARY_SEARCHED)) {
      const query = librarySimple() ? section.searchQuery : "";
      if (!query) {
        pickLibraryRow(section, null);
        section.ziaPickedFor = "";
        continue;
      }
      // (a new search starts from the top again; more of the same one keeps the pick)
      const picked = section.querySelector(".zen-library-row[zia-picked]");
      if (!picked || section.ziaPickedFor !== query) {
        pickLibraryRow(section, libraryRows(section)[0]);
        section.ziaPickedFor = query;
      }
    }
  }

  function onLibraryKey(event) {
    const box = event.target.closest?.(".zen-library-search-box");
    const section = box?.closest(LIBRARY_SEARCHED);
    if (!section || !librarySimple() || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
      return;
    }
    const picked = section.querySelector(".zen-library-row[zia-picked]");
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const rows = libraryRows(section);
      const at = rows.indexOf(picked);
      const next = rows[event.key === "ArrowDown" ? Math.min(at + 1, rows.length - 1) : Math.max(at - 1, 0)];
      if (next) {
        event.preventDefault();
        pickLibraryRow(section, next);
        next.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (event.key !== "Enter" || !picked) {
      return;
    }
    event.preventDefault();
    // (typed faster than Zen searches: the pick may still be the last search's, so one that
    // doesn't have what's typed in it isn't opened)
    const has = picked.textContent.toLowerCase();
    const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.every((word) => has.includes(word))) {
      picked.click();
    }
  }

  // ---------- Sections of Zia's own in the Library: Easels (28zb-easel-library.js) and Chats
  // (28wb-chat-library.js). own: { id, after (the sections it goes under, the first that's there),
  // wanted (whether it should be in it now), words (adds its words to the page), section (its class) }
  function syncLibrarySection(own, on) {
    const { id } = own;
    const library = document.querySelector("zen-library");
    if (!library?.zenLibrarySections) {
      // not loaded yet. Left open on this section last time, it opens there again: it doesn't
      // know the section as it loads, and would go to History.
      const last = Services.prefs.getStringPref("zen.library.last-tab", "");
      if (on && !own.awaited) {
        own.awaited = true;
        customElements.whenDefined("zen-library").then(() => {
          own.awaited = false;
          const loaded = document.querySelector("zen-library");
          if (!loaded?.zenLibrarySections || !own.wanted()) {
            return;
          }
          syncLibrarySection(own, true);
          if (last === id && loaded.activeTab === "history") {
            loaded.activeTab = id;
          }
        });
      }
      return;
    }
    const { [id]: there, ...others } = library.zenLibrarySections;
    if (on) {
      if (Object.keys(library.zenLibrarySections).includes(id)) {
        return;
      }
      own.words();
      const Section = own.section();
      const above = own.after.find((name) => name in others);
      library.zenLibrarySections = Object.fromEntries(Object.entries(others).flatMap((entry) => (entry[0] === above ? [entry, [id, Section]] : [entry])));
      library.zenLibrarySections[id] ??= Section;
    } else if (there) {
      if (library.activeTab === id) {
        library.activeTab = "history";
      }
      // (a section shown before stays made for a while, and Zen looks it up by name to draw it:
      // it's left there, out of the rail, till it has gone)
      Object.defineProperty(others, id, { value: there, enumerable: false });
      library.zenLibrarySections = others;
    }
    library.requestUpdate();
  }

  // ---------- The Library button's picture of the last download clears itself
  // Zen leaves a small picture of the last download on the Library button
  // until the button is next hovered. It shows as the file flies in, then
  // clears a few seconds later (a download under way keeps its ring).
  function clearLibraryBadgeSoon() {
    const foot = document.getElementById("zen-sidebar-foot-buttons");
    if (!foot) {
      return;
    }
    let timer = null;
    const check = () => {
      clearTimeout(timer);
      if (!foot.hasAttribute("zen-library-badge")) {
        return;
      }
      timer = setTimeout(() => {
        const badge = document.getElementById("library-button-badge");
        if (!badge?.hasAttribute("downloading") && !foot.hasAttribute("zen-library-stack-open")) {
          foot.removeAttribute("zen-library-badge");
        }
      }, 4000);
    };
    new MutationObserver(check).observe(foot, { attributes: true, attributeFilter: ["zen-library-badge"] });
    check();
  }

  // ---------- Clear in the Library's Downloads and History
  // Zen's Library can only remove downloads one by one: Clear does what Firefox's
  // Clear Downloads does (finished ones leave the list and history, the files stay).
  // Zen redraws the section, so it's put back whenever missing. History's Clear
  // opens Firefox's Clear browsing data dialog.
  function dressLibrary() {
    const clearDownloads = () => {
      try {
        window.DownloadsCommon.getData(window, true).removeFinished();
      } catch (err) {
        console.warn("[Zia] Couldn't clear the downloads:", err);
      }
      if (!window.PrivateBrowsingUtils?.isWindowPrivate(window)) {
        PlacesUtils.history
          .removeVisitsByFilter({ transition: PlacesUtils.history.TRANSITIONS.DOWNLOAD })
          .catch((err) => console.warn("[Zia] Couldn't clear the downloads' history:", err));
      }
    };

    const clearHistory = () => {
      try {
        if (window.Sanitizer?.showUI) {
          window.Sanitizer.showUI(window);
        } else {
          document.getElementById("Tools:Sanitize")?.doCommand();
        }
      } catch (err) {
        console.warn("[Zia] Couldn't open Clear browsing data:", err);
      }
    };

    const CLEARS = [
      ["zen-library-downloads-section", "Clear downloads", "Clear downloads (the files stay)", clearDownloads],
      ["zen-library-history-section", "Clear history", "Clear history…", clearHistory],
    ];

    const addButtons = (library) => {
      if (libraryZenLook()) {
        for (const button of library.querySelectorAll(".zia-library-clear")) {
          button.remove();
        }
        return;
      }
      for (const [section, label, title, clear] of CLEARS) {
        for (const header of library.querySelectorAll(`${section} .zen-library-search-header`)) {
          if (header.querySelector(".zia-library-clear")) {
            continue;
          }
          const button = document.createElementNS(XHTML_NS, "button");
          button.className = "zen-library-filter-button zia-library-clear";
          button.setAttribute("aria-label", label);
          button.title = title;
          button.addEventListener("click", clear);
          header.appendChild(button);
        }
      }
    };

    // the Library is only made the first time it's opened
    let watched = null;
    const sectionWatcher = new MutationObserver((records) => {
      if (records.some((record) => record.target === watched && record.type === "attributes")) {
        safely("library: page overlap", () => fitLibraryToPage(watched));
      }
      // (the marks Zen puts on it as it slides, and Zia's own tile, change nothing in it)
      const news = records.filter((record) => !["transitioning", "sizing"].includes(record.attributeName) && !record.target.classList?.contains("zia-library-rail"));
      if (!news.length) {
        return;
      }
      addButtons(watched);
      safely("library: space inks", () => inkLibrarySpaces(watched));
      safely("library: group icons", () => iconLibraryGroups(watched));
      safely("library: fold days", () => foldLibraryDays(watched));
      safely("library: boosts", () => nameLibraryBoosts(watched));
      safely("library: pick", () => pickInLibrary(watched));
      // (placing the tile lays the Library out, so only when the sections or the chosen one have
      // changed: it was for everything that came or went in it, in the middle of its slide.
      // Shown or resized, the tile follows by itself, in railLibrarySections.)
      const column = watched.querySelector("#zen-library-sidebar-tabs");
      if (news.some((record) => record.attributeName === "active" || record.target === column) || !column?.querySelector(":scope > .zia-library-rail")) {
        safely("library: rail", () => railLibrarySections(watched));
      }
      if (news.some((record) => record.target === watched && record.attributeName === "open") && watched.hasAttribute("open")) {
        safely("library: rows", matchLibraryRowsToTabs);
      }
    });
    const watchLibrary = () => {
      const library = document.querySelector("zen-library");
      if (!library || library === watched) {
        return;
      }
      watched = library;
      sectionWatcher.disconnect();
      sectionWatcher.observe(library, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "active", "transitioning", "sizing"] });
      // (its width changes with the section)
      library.addEventListener("transitionend", (event) => event.target === library && safely("library: page overlap", () => fitLibraryToPage(library)));
      addButtons(library);
      safely("library: lift media", () => liftMediaUnderCursor(library));
      library.addEventListener("mouseover", tipLibraryRow);
      library.addEventListener("keydown", onLibraryKey);
    };
    const toolbox = document.getElementById("navigator-toolbox");
    if (toolbox?.parentNode) {
      new MutationObserver(watchLibrary).observe(toolbox.parentNode, { childList: true });
    }
    watchLibrary();
    window.addEventListener("resize", () => watched && safely("library: page overlap", () => fitLibraryToPage(watched)));
    // (and before the downloads fan out above the Library button)
    document.getElementById("zen-library-button")?.addEventListener("mouseenter", () => safely("library: rows", matchLibraryRowsToTabs));
    safely("library: rows", matchLibraryRowsToTabs);
    watchPrefs([LIBRARY_ZEN_LOOK_PREF, LONGER_LIBRARY_PREF], () => {
      if (watched) {
        addButtons(watched);
        safely("library: fold days", () => foldLibraryDays(watched));
        safely("library: boosts", () => nameLibraryBoosts(watched));
        safely("library: pick", () => pickInLibrary(watched));
        safely("library: rail", () => railLibrarySections(watched));
      }
    });
  }

