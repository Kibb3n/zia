  // ---------- Better boosts: Zia's own panel for changing how a site looks (34-better-boosts.css),
  // in place of Zen's little window, over the page as it changes. A boost that recolours changes
  // the site's own colours rather than tinting them (actors/ZiaBoostsChild.sys.mjs); how a boost
  // is kept, and what opens this, is in boosts/ZiaBoosts.sys.mjs. Fonts, tint, zap, size and
  // code are Zen's, set here.
  const BETTER_BOOSTS_PREF = "zia.boosts.better";
  const boostsShared = () => ChromeUtils.importESModule("chrome://sine/content/zia/boosts/ZiaBoosts.sys.mjs?v=2").ZiaBoosts;
  const BOOST_ICONS = {
    close: "M6 6l12 12M18 6L6 18",
    eye: "M2 12s3.5-7 10-7s10 7 10 7s-3.5 7-10 7s-10-7-10-7zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6",
    shuffle: "M18 4l3 3l-3 3M18 20l3-3l-3-3M3 7h3a5 5 0 0 1 5 5a5 5 0 0 0 5 5h5M3 17h3a5 5 0 0 0 5-5a5 5 0 0 1 5-5h5",
    down: "M6 9l6 6l6-6",
    pick: "M11 7l6 6M4 16L15.7 4.3a1 1 0 0 1 1.4 0l2.6 2.6a1 1 0 0 1 0 1.4L8 20H4v-4z",
    target: "M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M12 1v5M12 18v5M1 12h5M18 12h5",
    inspect: "M4 5h16v14H4zM4 10h16",
    reload: "M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4",
  };
  const BOOST_PARTS = { page: "Page", surface: "Cards and bars", text: "Text", link: "Links", accent: "Buttons" };
  // (where Zen's own editor has its dots: its pad is 152px across, its circle 51px)
  const TINT_RADIUS = 0.3355;
  let boostPanel = null;
  let boostPanelSpot = null;
  let boostPanelTab = "colour";

  function watchBetterBoosts() {
    registerActor("ZiaBoosts", { DOMDocElementInserted: {}, pageshow: {} }, "better boosts' helper", { version: `?v=${Date.now()}`, allFrames: true });
    boostsShared().start();
    window.ziaOpenBoost = (boost, browser) => {
      if (switchedOff) {
        return null;
      }
      boostPanel?.close();
      boostPanel = openBoostPanel(boost, browser);
      return boostPanel;
    };
    watchPrefs(BETTER_BOOSTS_PREF, () => boostsShared().on || boostPanel?.close());
    safely("better boosts: site panel", betterBoostRows);
  }

  // The site panel's boosts. Its button made another boost each time it was pressed: on a site
  // that has one it opens that (a new one's in the panel's menu, and the address bar's "New
  // Boost"). And each in the list has a bin beside Zen's way in to edit it, with an Undo in its
  // place for as long as the panel's open.
  function betterBoostRows() {
    const list = document.getElementById("zen-site-data-boost-list");
    const button = document.getElementById("zen-site-data-header-boost");
    if (!list || !button) {
      return;
    }
    const shared = boostsShared();
    const site = () => {
      try {
        return gBrowser.currentURI.host;
      } catch (err) {
        return "";
      }
    };
    const existing = () => (!switchedOff && shared.on && site() ? shared.toEdit(site()) : null);
    button.addEventListener(
      "command",
      (event) => {
        const boost = existing();
        if (boost) {
          event.stopImmediatePropagation();
          shared.manager.openBoostWindow(window, boost, gBrowser.currentURI);
        }
      },
      true
    );
    // the rows of those deleted since the panel opened, each by where it was in the list
    const gones = new Map();
    const panel = button.closest("panel");
    panel?.addEventListener("popupshowing", (event) => {
      if (event.target === panel) {
        button.setAttribute("tooltiptext", existing() ? "Edit Boost" : "Create a Boost");
      }
    });
    panel?.addEventListener("popuphidden", (event) => {
      if (event.target === panel) {
        gones.clear();
      }
    });

    const addBin = (row) => {
      const edit = row.querySelector(".zen-permission-popup-boost-editor-button");
      const id = row.getAttribute("data-boost-id");
      if (!edit || !id || row.querySelector(".zia-boost-bin") || switchedOff || !shared.on) {
        return;
      }
      edit.setAttribute("tooltiptext", "Edit Boost");
      const bin = document.createXULElement("toolbarbutton");
      bin.className = "zen-permission-popup-boost-editor-button zia-boost-bin";
      bin.setAttribute("closemenu", "none");
      bin.setAttribute("tooltiptext", "Delete Boost");
      bin.addEventListener("click", (event) => {
        event.stopPropagation();
        if (event.button === 0) {
          binBoost(row, id);
        }
      });
      edit.before(bin);
      // (a click on a row switches its boost on or off: there's none to switch once it's deleted)
      row.addEventListener(
        "click",
        (event) => {
          if (row.hasAttribute("zia-deleted") && !event.target.closest("button")) {
            event.stopImmediatePropagation();
          }
        },
        true
      );
    };
    const showState = (row, on) => {
      row.setAttribute("state", on ? "enabled" : "disabled");
      const words = row.querySelector(".zen-permission-popup-boost-state-label");
      document.l10n.formatValue(`zen-site-data-protections-${on ? "enabled" : "disabled"}`).then((text) => {
        if (words && text) {
          words.textContent = text;
        }
      });
    };
    const binBoost = (row, id) => {
      const domain = site();
      const browser = gBrowser.selectedBrowser;
      const size = shared.manager.getActiveBoostId(domain) === id
        ? Number(shared.manager.registeredDomains.get(domain)?.boostEntries.get(id)?.boostData.sizeOverride) || 1 : 1;
      const putBack = shared.remove(domain, id);
      if (!putBack) {
        return;
      }
      if (size !== 1) {
        shared.manager.updateBoostSizeOverride(browser, 1, true);
      }
      const gone = document.createXULElement("hbox");
      gone.className = "zia-boost-gone";
      gone.setAttribute("align", "center");
      gone.setAttribute("flex", "1");
      const words = document.createXULElement("label");
      words.setAttribute("flex", "1");
      words.setAttribute("crop", "end");
      words.setAttribute("value", `${row.querySelector(".permission-popup-boost-label")?.textContent || "Boost"} deleted`);
      const undo = document.createElementNS(XHTML_NS, "button");
      undo.textContent = "Undo";
      gone.append(words, undo);
      undo.addEventListener("click", (event) => {
        event.stopPropagation();
        putBack();
        const on = shared.manager.getActiveBoostId(domain) === id;
        if (on && size !== 1) {
          shared.manager.updateBoostSizeOverride(browser, size, true);
        }
        gones.delete(row);
        row.removeAttribute("zia-deleted");
        gone.remove();
        showState(row, on);
      });
      gones.set(row, [...list.children].indexOf(row));
      row.append(gone);
      row.setAttribute("zia-deleted", "true");
    };
    const addBins = () => {
      // (Zen draws the list again as one's switched on or off, without those deleted)
      for (const [row, place] of [...gones].sort((a, b) => a[1] - b[1])) {
        if (!row.isConnected) {
          list.insertBefore(row, list.children[place] ?? null);
          list.closest(".zen-site-data-section").hidden = false;
        }
      }
      for (const row of list.querySelectorAll(".permission-popup-boost-item")) {
        addBin(row);
      }
    };
    new MutationObserver(addBins).observe(list, { childList: true });
    addBins();
  }

  // hue (0-360), saturation and value (0-1), as the picker's square has them
  function hsvOf([r, g, b]) {
    const high = Math.max(r, g, b);
    const range = high - Math.min(r, g, b);
    const hue = !range ? 0 : high === r ? ((g - b) / range + 6) % 6 : high === g ? (b - r) / range + 2 : (r - g) / range + 4;
    return [hue * 60, high ? range / high : 0, high / 255];
  }
  function rgbOfHsv(h, s, v) {
    return [5, 3, 1].map((n) => {
      const k = (n + h / 60) % 6;
      return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
    });
  }

  // A colour off the page, as the toolbar's picker takes one (01b-toolbar-colour-pick)
  async function pickPageColour(browser) {
    const stack = browser.closest(".browserStack");
    const shot = stack && (await snapshotPage(browser));
    if (!shot) {
      return null;
    }
    const div = (className, parent) => {
      const el = document.createElementNS(XHTML_NS, "div");
      el.className = className;
      parent?.append(el);
      return el;
    };
    const overlay = div("");
    overlay.id = "zia-color-pick";
    const loupe = div("zia-color-pick-loupe", overlay);
    const swatch = div("zia-color-pick-swatch", loupe);
    const words = div("zia-color-pick-hex", loupe);
    loupe.hidden = true;
    stack.append(overlay);
    return new Promise((resolve) => {
      const at = (event) => {
        const page = browser.getBoundingClientRect();
        return colorAt(shot, event.clientX - page.left, event.clientY - page.top);
      };
      const done = (rgb) => {
        overlay.remove();
        window.removeEventListener("keydown", onKey, true);
        gBrowser.tabContainer.removeEventListener("TabSelect", stop);
        resolve(rgb);
      };
      const stop = () => done(null);
      const onKey = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          stop();
        }
      };
      overlay.addEventListener("mousemove", (event) => {
        const box = overlay.getBoundingClientRect();
        const rgb = at(event);
        loupe.hidden = false;
        loupe.style.translate = `${event.clientX - box.left + 14}px ${event.clientY - box.top + 14}px`;
        swatch.style.backgroundColor = cssColor(rgb);
        words.textContent = hexOf(rgb);
      });
      overlay.addEventListener("mousedown", (event) => {
        event.preventDefault();
        done(event.button === 0 ? at(event) : null);
      });
      window.addEventListener("keydown", onKey, true);
      gBrowser.tabContainer.addEventListener("TabSelect", stop);
    });
  }

  // Zen's own fonts for a boost, each as this computer has it
  function boostFonts() {
    const { nsZenBoostEditor } = ChromeUtils.importESModule("resource:///modules/zen/boosts/ZenBoostsEditor.mjs");
    const own = nsZenBoostEditor.prototype;
    const installed = own.fetchFontList.call(null);
    const names = nsZenBoostEditor.GENERIC_FONT_LABELS;
    const slots = Object.getOwnPropertyDescriptor(own, "commonFonts").get.call(null);
    const common = [...new Set(slots.map((slot) => own.resolveFontSlot.call(null, slot, installed)))];
    return { installed, common: common.map((font) => ({ font, name: names[font] ?? font, css: font in names ? font : `"${font}"` })) };
  }

  function openBoostPanel(first, glanceBrowser) {
    const shared = boostsShared();
    const { manager } = shared;
    const browser = glanceBrowser ?? gBrowser.selectedBrowser;
    const { domain } = first;
    let boost = null;
    let data = null;
    let own = null;
    let closed = false;
    let frame = 0;
    let openPart = null;
    let codeKind = "css";
    let editor = null;
    let busy = false;
    let before = null;

    const make = (tag, className, parent, text) => {
      const el = document.createElementNS(XHTML_NS, tag);
      if (className) {
        el.className = className;
      }
      if (text != null) {
        el.textContent = text;
      }
      parent?.append(el);
      return el;
    };
    const icon = (parent, name) => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", BOOST_ICONS[name]);
      svg.append(path);
      parent.append(svg);
      return svg;
    };
    const button = (className, parent, text, run) => {
      const el = make("button", className, parent, text);
      el.type = "button";
      if (run) {
        el.addEventListener("click", run);
      }
      return el;
    };
    const iconButton = (name, label, parent, run) => {
      const el = button("zia-boost-icon", parent, null, run);
      icon(el, name);
      el.title = label;
      el.setAttribute("aria-label", label);
      return el;
    };

    // ---------- the boost itself: changed in place, shown at the next frame, saved on closing
    const show = () => {
      frame = 0;
      manager.updateBoost(boost);
    };
    const changed = () => {
      data.changeWasMade = true;
      frame ||= requestAnimationFrame(show);
    };
    // (Zen closes its editor as the site's open boost changes; here only when it wasn't this panel)
    const quietly = (run) => {
      busy = true;
      try {
        run();
      } finally {
        busy = false;
      }
    };
    const actor = () => browser.browsingContext?.currentWindowGlobal?.getActor("ZenBoosts");
    const ask = async (name, details) => {
      try {
        return await actor()?.sendQuery(`ZenBoost:${name}`, details);
      } catch (err) {
        return null;
      }
    };
    const stopPicking = () => {
      Services.obs.notifyObservers(null, "zen-boosts-disable-zap");
      Services.obs.notifyObservers(null, "zen-boosts-disable-picker");
    };
    const load = (next) => {
      const active = manager.getActiveBoostId(domain);
      before = active === next.id ? before : active;
      boost = next;
      quietly(() => manager.makeBoostActiveForDomain(domain, boost.id));
      data = boost.boostEntry.boostData;
      for (const [name, value] of Object.entries(manager.getEmptyBoostEntry().boostData)) {
        data[name] ??= value;
      }
      own = data.zia = shared.clean(data.zia);
      // (Zen keeps what its sliders were set to as words)
      for (const name of ["brightness", "contrast", "saturation", "sizeOverride"]) {
        data[name] = Number(data[name]);
      }
    };
    const keep = () => {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      if (data.changeWasMade) {
        manager.saveBoostToStore(boost);
        return;
      }
      // (never touched: gone, and the one that was on before it is on again)
      manager.deleteBoost(boost);
      if (before && manager.loadBoostsFromStore(domain)?.some((one) => one.id === before)) {
        quietly(() => manager.makeBoostActiveForDomain(domain, before));
      }
    };
    const switchTo = (next) => {
      stopPicking();
      const from = data.changeWasMade ? null : boost;
      if (!from) {
        manager.saveBoostToStore(boost);
      }
      load(next);
      if (from) {
        manager.deleteBoost(from);
      }
      openPart = null;
      render();
    };

    // ---------- the frame of it: name and buttons, the four parts, what's in the open one
    const panel = make("div");
    panel.id = "zia-boost";
    panel.setAttribute("popover", "manual");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", `Boost for ${domain}`);
    const head = make("div", "zia-boost-head", panel);
    const nameButton = button("zia-boost-name", head, null, () => openMenu());
    const nameText = make("span", "zia-boost-name-text", nameButton);
    icon(nameButton, "down");
    nameButton.title = "This site's boosts, and more";
    iconButton("shuffle", "Shuffle the look", head, () => shuffle());
    const eye = iconButton("eye", "Hold to see the site as it is", head);
    iconButton("close", "Close", head, () => close());
    button("zia-boost-chip zia-boost-done", head, "Done", () => stopPicking());
    const site = make("div", "zia-boost-site", panel, domain);
    const tabs = make("div", "zia-boost-tabs", panel);
    tabs.setAttribute("role", "tablist");
    const body = make("div", "zia-boost-body", panel);
    const PARTS = [["colour", "Colours", drawColours], ["text", "Text", drawText], ["page", "Page", drawPage], ["code", "Code", drawCode]];
    for (const [id, label] of PARTS) {
      const tab = button("zia-boost-tab", tabs, label, () => {
        boostPanelTab = id;
        render();
      });
      tab.dataset.tab = id;
      tab.setAttribute("role", "tab");
    }

    // ---------- pieces
    const section = (title) => {
      const el = make("div", "zia-boost-section", body);
      if (title) {
        make("div", "zia-boost-title", el, title);
      }
      return el;
    };
    const segments = (parent, label, options, value, pick) => {
      const el = make("div", "zia-boost-segments", parent);
      el.setAttribute("role", "radiogroup");
      el.setAttribute("aria-label", label);
      for (const [id, text, title] of options) {
        const one = button("zia-boost-segment", el, text, () => {
          pick(id);
          render();
        });
        one.setAttribute("role", "radio");
        one.setAttribute("aria-checked", String(id === value));
        if (title) {
          one.title = title;
        }
      }
    };
    const toggle = (parent, label, detail, on, flip) => {
      const row = make("div", "zia-boost-row zia-boost-toggle", parent);
      const words = make("div", "zia-boost-words", row);
      make("div", null, words, label);
      if (detail) {
        make("div", "zia-boost-detail", words, detail);
      }
      const control = button("zia-boost-switch", row);
      control.setAttribute("role", "switch");
      control.setAttribute("aria-label", label);
      control.setAttribute("aria-checked", String(!!on));
      row.addEventListener("click", () => {
        const now = control.getAttribute("aria-checked") !== "true";
        control.setAttribute("aria-checked", String(now));
        flip(now);
        changed();
      });
    };
    // (a double click on one puts it back to how the site has it)
    const slider = (parent, label, { min, max, step, value, plain, text, set, late }) => {
      const row = make("div", "zia-boost-slide", parent);
      const top = make("div", "zia-boost-slide-top", row);
      make("span", null, top, label);
      const shown = make("span", "zia-boost-value", top);
      const control = make("input", "zia-boost-range", row);
      control.type = "range";
      Object.assign(control, { min, max, step });
      control.value = value;
      control.setAttribute("aria-label", label);
      const words = () => {
        shown.textContent = Number(control.value) === plain ? "As it is" : text(Number(control.value));
      };
      const take = () => {
        set(Number(control.value));
        changed();
      };
      control.addEventListener("input", () => {
        words();
        if (!late) {
          take();
        }
      });
      if (late) {
        control.addEventListener("change", take);
      }
      row.addEventListener("dblclick", () => {
        control.value = plain;
        words();
        take();
      });
      words();
    };
    const dragOn = (el, move) => {
      el.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) {
          return;
        }
        event.preventDefault();
        el.setPointerCapture(event.pointerId);
        move(event, true);
        const onMove = (next) => move(next, false);
        el.addEventListener("pointermove", onMove);
        el.addEventListener("lostpointercapture", () => el.removeEventListener("pointermove", onMove), { once: true });
      });
    };

    // ---------- Colours
    const mode = () => (own.recolour ? "recolour" : data.enableColorBoost ? "tint" : "");
    const colours = () => (own.palette === "space" ? shared.spaceColours(window) : own.colours) ?? shared.PALETTES[0].colours;
    const recolour = () => {
      own.recolour = true;
      data.enableColorBoost = false;
      data.smartInvert = false;
      if (!own.palette && !own.colours) {
        own.palette = "space";
      }
    };

    function drawColours() {
      const top = section();
      segments(top, "Colours", [["", "As it is"], ["recolour", "Recolour", "Changes the site's own colours"], ["tint", "Tint", "Zen's: one colour laid over all of them"]], mode(), (id) => {
        if (id === "recolour") {
          recolour();
        } else {
          own.recolour = false;
          data.enableColorBoost = id === "tint";
        }
        changed();
      });
      if (mode() === "tint") {
        drawTint();
      } else {
        drawPalettes();
      }
      const pictures = section("Pictures");
      segments(pictures, "Pictures", [["", "As they are"], ["dim", "Dimmed"], ["grey", "Grey"], ["hide", "Hidden"]], own.pictures, (id) => {
        own.pictures = id;
        changed();
      });
    }

    function drawPalettes() {
      const on = mode() === "recolour";
      const grid = make("div", "zia-boost-palettes", section());
      const all = [{ id: "space", name: "My space", colours: shared.spaceColours(window) }, ...shared.PALETTES];
      for (const { id, name, colours: look } of all) {
        const one = button("zia-boost-palette", grid, null, () => {
          own.palette = id;
          own.colours = { ...look };
          recolour();
          changed();
          render();
        });
        one.title = name;
        one.setAttribute("aria-label", name);
        one.setAttribute("aria-pressed", String(on && own.palette === id));
        one.style.setProperty("--page", look.page);
        one.style.setProperty("--ink", look.text);
        make("span", "zia-boost-palette-ink", one, "Aa");
        for (const part of ["surface", "link", "accent"]) {
          make("span", "zia-boost-palette-dot", one).style.backgroundColor = look[part];
        }
      }
      if (!on) {
        return;
      }
      const list = section("Your colours");
      for (const part of shared.PARTS) {
        drawPart(list, part);
      }
      slider(section(), "Keep the site's bright colours", {
        min: 0, max: 1, step: 0.05, value: own.keep, plain: -1, text: (value) => (value ? `${Math.round(value * 100)}%` : "None"),
        set: (value) => (own.keep = value),
      });
    }

    function drawPart(list, part) {
      const hex = colours()[part];
      const row = button("zia-boost-row zia-boost-part", list, null, () => {
        openPart = openPart === part ? null : part;
        render();
      });
      row.setAttribute("aria-expanded", String(openPart === part));
      make("span", "zia-boost-words", row, BOOST_PARTS[part]);
      const code = make("span", "zia-boost-hex", row, hex);
      const swatch = make("span", "zia-boost-swatch", row);
      swatch.style.backgroundColor = hex;
      if (openPart !== part) {
        return;
      }
      const picker = make("div", "zia-boost-picker", list);
      let [h, s, v] = hsvOf(rgbOfHex(hex));
      const field = make("div", "zia-boost-field", picker);
      const dot = make("div", "zia-boost-dot", field);
      const hue = make("input", "zia-boost-range zia-boost-hue", picker);
      Object.assign(hue, { type: "range", min: 0, max: 359, step: 1 });
      hue.setAttribute("aria-label", "Hue");
      const foot = make("div", "zia-boost-picker-foot", picker);
      const input = make("input", "zia-boost-input", foot);
      input.spellcheck = false;
      input.maxLength = 7;
      input.setAttribute("aria-label", `${BOOST_PARTS[part]} colour, as a hex`);
      const draw = (typing) => {
        const now = hexOf(rgbOfHsv(h, s, v));
        field.style.setProperty("--hue", `hsl(${h} 100% 50%)`);
        dot.style.left = `${s * 100}%`;
        dot.style.top = `${(1 - v) * 100}%`;
        dot.style.backgroundColor = swatch.style.backgroundColor = now;
        hue.value = h;
        code.textContent = now;
        if (!typing) {
          input.value = now;
        }
        return now;
      };
      const take = (typing) => {
        // (one of a palette's changed makes it your own, starting from the rest of it)
        own.colours = { ...colours(), [part]: draw(typing) };
        own.palette = "";
        for (const one of body.querySelectorAll(".zia-boost-palette")) {
          one.setAttribute("aria-pressed", "false");
        }
        changed();
      };
      const takeRgb = (rgb, typing) => {
        const next = hsvOf(rgb);
        // (a grey has no hue: the one you were on stays)
        [h, s, v] = [next[1] ? next[0] : h, next[1], next[2]];
        take(typing);
      };
      dragOn(field, (event) => {
        const box = field.getBoundingClientRect();
        s = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
        v = 1 - Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
        take();
      });
      hue.addEventListener("input", () => {
        h = Number(hue.value);
        take();
      });
      input.addEventListener("input", () => {
        const rgb = rgbOfHex(input.value);
        input.toggleAttribute("invalid", !rgb);
        if (rgb) {
          takeRgb(rgb, true);
        }
      });
      iconButton("pick", "Take a colour from the page", foot, async () => {
        const rgb = await pickPageColour(browser).catch((err) => noteError("better boosts: pick", err));
        if (rgb && !closed && picker.isConnected) {
          takeRgb(rgb);
        }
      });
      draw();
    }

    function drawTint() {
      const el = section();
      const pad = make("div", "zia-boost-pad", el);
      pad.classList.toggle("off", data.autoTheme);
      const dots = ["second", "first"].map((name) => make("div", `zia-boost-dot ${name}`, pad)).reverse();
      const place = () => {
        const angle = ((data.dotAngleDeg - 100) * Math.PI) / 180;
        const other = angle + (data.secondaryDotAngleDegDelta * Math.PI) / 180;
        for (const [i, turn] of [angle, other].entries()) {
          const [x, y] = [Math.cos(turn) * data.dotDistance, Math.sin(turn) * data.dotDistance];
          dots[i].style.left = `${50 + x * 50}%`;
          dots[i].style.top = `${50 + y * 50}%`;
          const spot = i ? data.secondaryDotPos : data.dotPos;
          spot.x = 0.5 + x * TINT_RADIUS;
          spot.y = 0.5 + y * TINT_RADIUS;
        }
        const sat = data.dotDistance * 100;
        dots[0].style.backgroundColor = `hsl(${data.dotAngleDeg} ${sat}% 55%)`;
        dots[1].style.backgroundColor = `hsl(${data.dotAngleDeg + data.secondaryDotAngleDegDelta} ${sat}% 20%)`;
      };
      let second = false;
      dragOn(pad, (event, started) => {
        const box = pad.getBoundingClientRect();
        const x = ((event.clientX - box.left) / box.width) * 2 - 1;
        const y = ((event.clientY - box.top) / box.height) * 2 - 1;
        if (started) {
          second = event.target === dots[1];
        }
        const degrees = (((Math.atan2(y, x) * 180) / Math.PI + 100) % 360 + 360) % 360;
        if (second) {
          data.secondaryDotAngleDegDelta = (degrees - data.dotAngleDeg + 360) % 360;
        } else {
          data.dotAngleDeg = degrees;
          data.dotDistance = Math.min(1, Math.hypot(x, y));
        }
        data.autoTheme = false;
        pad.classList.remove("off");
        el.querySelector("[role=switch]").setAttribute("aria-checked", "false");
        place();
        changed();
      });
      place();
      toggle(el, "My space's colour", "", data.autoTheme, (on) => {
        data.autoTheme = on;
        pad.classList.toggle("off", on);
      });
      toggle(el, "Invert light and dark", "", data.smartInvert, (on) => (data.smartInvert = on));
      const percent = (value) => `${Math.round(value * 100)}%`;
      for (const [name, label, min, max] of [["contrast", "Contrast", 0.05, 0.9], ["brightness", "Brightness", 0, 1], ["saturation", "Site's own colour", 0, 1]]) {
        slider(el, label, { min, max, step: 0.01, value: data[name], plain: -1, text: percent, set: (value) => (data[name] = value) });
      }
    }

    // ---------- Text
    function drawText() {
      const fonts = boostFonts();
      const pickFont = (font) => {
        data.fontFamily = data.fontFamily === font ? "" : font;
        changed();
        render();
      };
      const part = section("Font");
      const grid = make("div", "zia-boost-fonts", part);
      for (const { font, name, css } of fonts.common) {
        const one = button("zia-boost-font", grid, "Aa", () => pickFont(font));
        one.style.fontFamily = css;
        one.title = name;
        one.setAttribute("aria-label", name);
        one.setAttribute("aria-pressed", String(data.fontFamily === font));
      }
      const select = make("select", "zia-boost-select", part);
      select.setAttribute("aria-label", "Any font");
      make("option", null, select, "The site's own font").value = "";
      for (const font of fonts.installed) {
        make("option", null, select, font).value = font;
      }
      if (data.fontFamily && !fonts.installed.includes(data.fontFamily)) {
        make("option", null, select, fonts.common.find((one) => one.font === data.fontFamily)?.name ?? data.fontFamily).value = data.fontFamily;
      }
      select.value = data.fontFamily;
      select.addEventListener("change", () => {
        data.fontFamily = "";
        pickFont(select.value);
      });

      segments(section("Capitals"), "Capitals", [["none", "As it is"], ["uppercase", "AA"], ["lowercase", "aa"], ["capitalize", "Aa"]], data.textCaseOverride, (id) => {
        data.textCaseOverride = id;
        changed();
      });

      const spacing = section("Spacing");
      slider(spacing, "Between lines", {
        min: 1, max: 2.4, step: 0.05, value: own.lines || 1, plain: 1, text: (value) => value.toFixed(2),
        set: (value) => (own.lines = value === 1 ? 0 : value),
      });
      slider(spacing, "Between letters", {
        min: -0.03, max: 0.12, step: 0.005, value: own.letters, plain: 0, text: (value) => `${value > 0 ? "+" : ""}${(value * 100).toFixed(1)}%`,
        set: (value) => (own.letters = Math.abs(value) < 0.001 ? 0 : value),
      });
      slider(spacing, "Bolder", {
        min: 0, max: 0.8, step: 0.05, value: own.weight, plain: 0, text: (value) => `+${Math.round((value / 0.8) * 100)}%`,
        set: (value) => (own.weight = value),
      });
      toggle(section(), "Underline links", "", own.underline, (on) => (own.underline = on));
    }

    // ---------- Page
    function drawPage() {
      slider(section(), "Size", {
        min: 0.5, max: 2, step: 0.05, value: data.sizeOverride, plain: 1, text: (value) => `${Math.round(value * 100)}%`, late: true,
        set: (value) => {
          data.sizeOverride = value;
          manager.updateBoostSizeOverride(browser, value, true);
        },
      });
      segments(section("Corners"), "Corners", [["", "As they are"], ["square", "Square"], ["soft", "Soft"], ["round", "Round"]], own.corners, (id) => {
        own.corners = id;
        changed();
      });
      const list = section("Quieter");
      for (const [name, label, detail] of [
        ["still", "No animations", ""],
        ["flat", "No shadows", ""],
        ["loose", "Top bar scrolls away", "Instead of following you down the page."],
        ["noScrollbar", "No scroll bars", ""],
      ]) {
        toggle(list, label, detail, own[name], (on) => (own[name] = on));
      }
      const hide = section("Parts of the page");
      for (const [kind, label, detail] of [["zap", "Zap", "Click what you want gone."], ["focus", "Focus", "Click the one thing to keep."]]) {
        const row = button("zia-boost-row zia-boost-tool", hide, null, async () => {
          data.changeWasMade = true;
          manager.updateBoost(boost);
          await ask("ToggleZapMode", { mode: kind });
          browser.focus();
        });
        row.dataset.zap = kind;
        const words = make("span", "zia-boost-words", row);
        make("span", null, words, label);
        make("span", "zia-boost-detail", words, detail);
        make("span", "zia-boost-count", row);
      }
      showZaps();
    }

    function showZaps() {
      for (const row of body.querySelectorAll("[data-zap]")) {
        const count = data[`${row.dataset.zap}Selectors`]?.length || 0;
        row.querySelector(".zia-boost-count").textContent = count || "";
        if (row.dataset.zap === "focus") {
          row.querySelector(".zia-boost-detail").textContent = count ? "Click to bring the rest back." : "Click the one thing to keep.";
        }
      }
    }

    // while something's being chosen on the page the panel is only its heading, out of the way
    // of Zen's own question beside what was clicked
    async function showChoosing() {
      const words = (await ask("SelectorPickerModeEnabled")) ? "Click something to add it to your code."
        : (await ask("ZapModeEnabled", { mode: "focus" })) ? "Click the one thing to keep."
        : (await ask("ZapModeEnabled", { mode: "zap" })) ? "Click what you want gone." : "";
      if (closed) {
        return;
      }
      panel.toggleAttribute("choosing", !!words);
      site.textContent = words || domain;
      showZaps();
      settle();
    }

    // ---------- Code: the same editor Zen uses, Firefox's own
    function drawCode() {
      const key = () => (codeKind === "js" ? "customJS" : "customCSS");
      const top = section();
      segments(top, "Language", [["css", "CSS"], ["js", "JavaScript"]], codeKind, (id) => (codeKind = id));
      const holder = make("div", "zia-boost-code", top);
      const tools = make("div", "zia-boost-tools", top);
      const tool = (name, label, run) => {
        const el = button("zia-boost-chip", tools, null, run);
        icon(el, name);
        el.append(label);
      };
      tool("target", "Pick", async () => {
        await ask("TogglePickerMode");
        browser.focus();
      });
      tool("inspect", "Inspector", () => ask("OpenInspector"));
      if (codeKind === "js") {
        tool("reload", "Reload to run", () => browser.reload());
        make("div", "zia-boost-detail", top, "A boost with JavaScript stays on this computer: it can't be shared or exported.");
      }
      const text = data[key()] || "";
      const edited = (next) => {
        if (next !== (data[key()] || "")) {
          data[key()] = next;
          changed();
        }
      };
      (async () => {
        const { DevToolsLoader } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
        const { require } = new DevToolsLoader({ invisibleToDebugger: true });
        const Editor = require("resource://devtools/client/shared/sourceeditor/editor");
        const made = new Editor({
          mode: codeKind === "js" ? Editor.modes.javascript : Editor.modes.css, lineNumbers: true, theme: "mozilla", gutters: ["CodeMirror-linenumbers"],
        });
        await made.appendTo(holder);
        if (!holder.isConnected) {
          made.destroy();
          return;
        }
        editor = made;
        holder.querySelector("iframe").contentDocument.documentElement.className = `theme-${root.hasAttribute("zia-light") ? "light" : "dark"}`;
        await made.setText(text);
        made.refresh();
        made.on("change", () => edited(made.getText()));
      })().catch((err) => {
        // (without it, a plain box)
        noteError("better boosts: editor", err);
        holder.replaceChildren();
        const area = make("textarea", null, holder);
        area.spellcheck = false;
        area.value = text;
        area.addEventListener("input", () => edited(area.value));
      });
    }

    function addPicked(selector) {
      if (boostPanelTab !== "code") {
        return;
      }
      const js = codeKind === "js";
      const name = js ? "customJS" : "customCSS";
      const added = js ? `document.querySelectorAll(${JSON.stringify(selector)})` : `${selector} {\n  \n}`;
      data[name] = [(data[name] || "").trimEnd(), added].filter(Boolean).join("\n\n") + "\n";
      changed();
      render();
    }

    // ---------- the menu under the name
    let menu = null;
    function openMenu() {
      menu?.remove();
      menu = document.createXULElement("menupopup");
      menu.id = "zia-boost-menu";
      const item = (label, run, { checked, disabled } = {}) => {
        const el = document.createXULElement("menuitem");
        el.setAttribute("label", label);
        if (checked !== undefined) {
          el.setAttribute("type", "radio");
          el.toggleAttribute("checked", checked);
        }
        el.toggleAttribute("disabled", !!disabled);
        el.addEventListener("command", () => {
          try {
            const going = run();
            going?.catch?.((err) => noteError("better boosts: menu", err));
          } catch (err) {
            noteError("better boosts: menu", err);
          }
        });
        menu.append(el);
      };
      const line = () => menu.append(document.createXULElement("menuseparator"));
      for (const one of manager.loadBoostsFromStore(domain) || []) {
        const current = one.id === boost.id;
        item(one.boostEntry.boostData.boostName, () => current || switchTo(one), { checked: current });
      }
      item("New Boost", () => switchTo(manager.createNewBoost(domain)));
      line();
      item("Rename…", rename);
      item("Import…", importBoost);
      item("Export…", exportBoost, { disabled: !data.changeWasMade });
      item("Share…", shareBoost, { disabled: !data.changeWasMade });
      line();
      item("Start Again", () => {
        const { boostName } = data;
        boost.boostEntry.boostData = { ...manager.getEmptyBoostEntry().boostData, boostName };
        data = boost.boostEntry.boostData;
        own = data.zia = shared.clean(null);
        manager.updateBoostSizeOverride(browser, 1, true);
        manager.updateBoost(boost);
        render();
      });
      item("Delete Boost", () => {
        manager.updateBoostSizeOverride(browser, 1, true);
        data.changeWasMade = false;
        before = null;
        close();
      });
      document.getElementById("mainPopupSet").append(menu);
      menu.openPopup(nameButton, "after_start", 0, 4);
    }

    function rename() {
      const input = make("input", "zia-boost-input zia-boost-rename");
      input.value = data.boostName;
      input.maxLength = 60;
      nameButton.replaceWith(input);
      const done = (kept) => {
        if (!input.isConnected) {
          return;
        }
        const name = input.value.trim();
        input.replaceWith(nameButton);
        if (kept && name && name !== data.boostName) {
          data.boostName = name;
          changed();
        }
        nameText.textContent = data.boostName;
      };
      input.addEventListener("blur", () => done(true));
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          done(event.key === "Enter");
        }
      });
      input.focus();
      input.select();
    }

    async function importBoost() {
      const next = await shared.importFile(window);
      if (next && !closed) {
        boost.boostEntry.boostData = data = next;
        own = data.zia;
        changed();
        render();
      }
    }

    async function exportBoost() {
      if (await manager.exportBoost(window, data)) {
        gZenUIManager.showToast("zen-panel-ui-boosts-exported-message");
      }
    }

    // (what's shared goes to Zen's server and opens in any Zen: only the parts Zen knows)
    async function shareBoost() {
      const { zia, ...rest } = data;
      if (shared.hasLook(zia)) {
        const ok = Services.prompt.confirm(
          window,
          "Share without Zia's changes?",
          "A shared boost opens in any Zen, so recolouring, pictures, corners, spacing and the quieter settings don't go with it. To send someone all of it, use Export."
        );
        if (!ok) {
          return;
        }
      }
      manager.saveBoostToStore(boost);
      await manager.shareBoost(window, { ...boost, boostEntry: { boostData: rest } }, browser);
    }

    function shuffle() {
      const { common } = boostFonts();
      const any = (list) => list[Math.floor(Math.random() * list.length)];
      own.colours = shared.anyColours();
      own.palette = "";
      recolour();
      data.fontFamily = Math.random() < 0.6 ? any(common.slice(0, 13)).font : "";
      own.corners = any(["", "square", "soft", "round"]);
      changed();
      render();
    }

    // ---------- drawing it, moving it, closing it
    function render() {
      const at = body.scrollTop;
      editor?.destroy?.();
      editor = null;
      nameText.textContent = data.boostName;
      for (const tab of tabs.children) {
        tab.setAttribute("aria-selected", String(tab.dataset.tab === boostPanelTab));
      }
      const had = panel.contains(document.activeElement) && document.activeElement;
      const again = had && body.contains(had) && [had.className, had.getAttribute("aria-label"), had.textContent];
      body.replaceChildren();
      panel.setAttribute("tab", boostPanelTab);
      PARTS.find(([id]) => id === boostPanelTab)[2]();
      body.scrollTop = at;
      // (the button just pressed was drawn again: the keyboard stays on it)
      if (again) {
        [...body.querySelectorAll("button, select, input")]
          .find((el) => el.className === again[0] && el.getAttribute("aria-label") === again[1] && el.textContent === again[2])
          ?.focus({ preventScroll: true });
      }
      settle();
    }

    // kept inside the window, where it was last put, or else by the page's top right
    function settle(spot = boostPanelSpot) {
      const page = browser.getBoundingClientRect();
      const { width, height } = panel.getBoundingClientRect();
      const x = spot ? spot.x : page.right - width - 14;
      const y = spot ? spot.y : page.top + 14;
      panel.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - width - 8, x)))}px`;
      panel.style.top = `${Math.round(Math.max(8, Math.min(innerHeight - Math.min(height, innerHeight - 16) - 8, y)))}px`;
    }
    let held = null;
    head.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest("button, input")) {
        return;
      }
      event.preventDefault();
      const box = panel.getBoundingClientRect();
      held = { x: event.clientX - box.left, y: event.clientY - box.top };
      head.setPointerCapture(event.pointerId);
    });
    head.addEventListener("pointermove", (event) => {
      if (held) {
        boostPanelSpot = { x: event.clientX - held.x, y: event.clientY - held.y };
        settle();
      }
    });
    head.addEventListener("lostpointercapture", () => (held = null));

    // the eye: everything off while it's held, this boost's Zen half too
    const backend = Cc["@mozilla.org/zen/boosts-backend;1"]?.getService(Ci.nsIZenBoostsBackend);
    const peek = (on) => {
      if (on === eye.hasAttribute("held")) {
        return;
      }
      eye.toggleAttribute("held", on);
      if (on) {
        backend?.removeBoostForDomain(domain);
      } else {
        manager.updateBoost(boost);
      }
      shared.hold(domain, on);
    };
    eye.addEventListener("pointerdown", (event) => {
      if (event.button === 0) {
        eye.setPointerCapture(event.pointerId);
        peek(true);
      }
    });
    eye.addEventListener("lostpointercapture", () => peek(false));
    eye.addEventListener("keydown", (event) => event.key === " " && peek(true));
    eye.addEventListener("keyup", () => peek(false));
    eye.addEventListener("blur", () => peek(false));

    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    });
    const onResize = () => settle();
    const onSelect = () => close();
    const listener = {
      QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
      onLocationChange(progress, request, location) {
        let host = "";
        try {
          host = location?.asciiHost;
        } catch (err) {}
        if (progress.isTopLevel && host !== domain) {
          close();
        }
      },
    };
    const TOPICS = ["zen-boosts-kill-editor", "zen-boosts-active-change", "zap-state-update", "zap-list-update", "selector-picker-state-update", "selector-picker-picked"];
    const watcher = {
      observe(subject, topic, value) {
        if (topic === "zen-boosts-kill-editor" || topic === "zen-boosts-active-change") {
          if (!busy) {
            close();
          }
        } else if (topic === "selector-picker-picked") {
          stopPicking();
          addPicked(value);
        } else {
          if (topic === "zap-list-update") {
            data.changeWasMade = true;
          }
          showChoosing();
        }
      },
    };

    function close() {
      if (closed) {
        return;
      }
      closed = true;
      peek(false);
      for (const topic of TOPICS) {
        Services.obs.removeObserver(watcher, topic);
      }
      window.removeEventListener("resize", onResize);
      window.removeEventListener("unload", close);
      gBrowser.tabContainer.removeEventListener("TabSelect", onSelect);
      (glanceBrowser ?? gBrowser).removeProgressListener(listener);
      stopPicking();
      editor?.destroy?.();
      menu?.remove();
      keep();
      if (glanceBrowser) {
        shared.browserClosed(glanceBrowser);
      }
      if (boostPanel?.panel === panel) {
        boostPanel = null;
      }
      panel.setAttribute("closing", "");
      setTimeout(() => panel.remove(), 180);
    }

    // ---------- up
    // (one at a time, in every window)
    Services.obs.notifyObservers(null, "zen-boosts-kill-editor");
    if (glanceBrowser) {
      shared.browserOpened(glanceBrowser);
    }
    load(first);
    for (const topic of TOPICS) {
      Services.obs.addObserver(watcher, topic);
    }
    window.addEventListener("resize", onResize);
    window.addEventListener("unload", close);
    if (!glanceBrowser) {
      gBrowser.tabContainer.addEventListener("TabSelect", onSelect);
    }
    (glanceBrowser ?? gBrowser).addProgressListener(listener);
    root.append(panel);
    try {
      panel.showPopover();
    } catch (err) {
      noteError("better boosts: top layer", err);
    }
    render();
    return { panel, close, focus: () => nameButton.focus() };
  }

