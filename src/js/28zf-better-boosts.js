  // ---------- Better boosts: Zia's own panel for changing how a site looks (34-better-boosts.css),
  // over the page as it changes, in the shape of Zen's little window: a pad of colour, the fonts,
  // and a tile for each thing to do, with pages behind it for the rest. A boost that recolours
  // changes the site's own colours rather than tinting them (actors/ZiaBoostsChild.sys.mjs); how
  // a boost is kept, and what opens this, is in boosts/ZiaBoosts.sys.mjs. Zapping is Zia's too
  // (choosePart below), on Zen's own lists; fonts, tint, size and code are Zen's, set here.
  const BETTER_BOOSTS_PREF = "zia.boosts.better";
  const boostsShared = () => ChromeUtils.importESModule("chrome://sine/content/zia/boosts/ZiaBoosts.sys.mjs?v=3").ZiaBoosts;
  const BOOST_ICONS = {
    close: "M7 7l10 10M17 7L7 17",
    back: "M14.5 6l-6 6l6 6",
    eye: "M2 12s3.5-7 10-7s10 7 10 7s-3.5 7-10 7s-10-7-10-7zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6",
    dice: "M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.5 8.5v.01M15.5 8.5v.01M12 12v.01M8.5 15.5v.01M15.5 15.5v.01",
    down: "M6 9l6 6l6-6",
    space: "M10 3l1.9 5.1L17 10l-5.1 1.9L10 17l-1.9-5.1L3 10l5.1-1.9zM18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9z",
    bulb: "M9.5 18h5M10.5 21h3M8.5 14.5a6 6 0 1 1 7 0c-.7.6-1 1.2-1 2h-5c0-.8-.3-1.4-1-2z",
    sliders: "M4 7h8.5M17.5 7H20M4 17h2.5M11.5 17H20M15 4.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5M9 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5",
    off: "M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M6.4 6.4l11.2 11.2",
    bolt: "M13 3v7h6l-8 11v-7H5z",
    focus: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5L20 20",
    code: "M8.5 4A3 3 0 0 0 5.5 7v2.3A2.7 2.7 0 0 1 3 12a2.7 2.7 0 0 1 2.5 2.7V17a3 3 0 0 0 3 3M15.5 4a3 3 0 0 1 3 3v2.3A2.7 2.7 0 0 0 21 12a2.7 2.7 0 0 0-2.5 2.7V17a3 3 0 0 1-3 3",
    more: "M5 12v.01M12 12v.01M19 12v.01",
    share: "M12 15V3.5M8 7l4-4l4 4M7.5 11H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5",
    minus: "M6 12h12",
    plus: "M6 12h12M12 6v12",
    pick: "M11 7l6 6M4 16L15.7 4.3a1 1 0 0 1 1.4 0l2.6 2.6a1 1 0 0 1 0 1.4L8 20H4v-4z",
    target: "M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M12 1v5M12 18v5M1 12h5M18 12h5",
    inspect: "M4 5h16v14H4zM4 10h16",
    reload: "M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4",
  };
  const SOLID_ICONS = new Set(["space", "bolt"]);
  const BOOST_PARTS = { page: "Page", surface: "Cards and bars", text: "Text", link: "Links", accent: "Buttons" };
  // (where Zen's own editor has its dots: its pad is 152px across, its circle 51px)
  const TINT_RADIUS = 0.3355;
  let boostPanel = null;
  let boostPanelSpot = null;
  let boostChooser = null;

  function boostMake(tag, className, parent, text) {
    const el = document.createElementNS(XHTML_NS, tag);
    if (className) {
      el.className = className;
    }
    if (text != null) {
      el.textContent = text;
    }
    parent?.append(el);
    return el;
  }
  function boostIcon(parent, name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.toggle("solid", SOLID_ICONS.has(name));
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", BOOST_ICONS[name]);
    svg.append(path);
    parent.append(svg);
    return svg;
  }
  // the colour a boost's own buttons are in, and the words on them: its accent, or Zia's blue
  function boostAccent(data) {
    const shared = boostsShared();
    const { zia } = data;
    const colours = zia?.recolour && (zia.palette === "space" ? shared.spaceColours(window) : zia.colours);
    const accent = colours ? colours.accent : data.enableColorBoost && !data.autoTheme ? hexOf(rgbOfHue(data.dotAngleDeg, data.dotDistance)) : "#0a84ff";
    return { accent, on: shared.lchOfHex(accent)[0] > 0.7 ? "#1a1a1c" : "#ffffff" };
  }
  // (as Zen's tint has its dots: a hue and how strong, at 55% light)
  function rgbOfHue(hue, strong) {
    const channel = (n) => {
      const k = (n + hue / 30) % 12;
      return Math.round(255 * (0.55 - strong * 0.45 * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return [channel(0), channel(8), channel(4)];
  }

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
    window.ziaCanZap = () => !switchedOff && boostsShared().on && boostsShared().manager.canBoostSite(gBrowser.currentURI);
    window.ziaZap = zapPage;
    watchPrefs(BETTER_BOOSTS_PREF, () => {
      if (!boostsShared().on) {
        boostPanel?.close();
        boostChooser?.stop();
      }
    });
    safely("better boosts: site panel", betterBoostRows);
  }

  // ---------- Zap, from anywhere: straight to choosing, on the boost the site has or a new one
  function zapPage() {
    if (!window.ziaCanZap()) {
      return;
    }
    const shared = boostsShared();
    const { manager } = shared;
    Services.obs.notifyObservers(null, "zen-boosts-kill-editor");
    const domain = gBrowser.currentURI.asciiHost;
    const was = shared.toEdit(domain);
    const before = manager.getActiveBoostId(domain);
    const boost = was ?? manager.createNewBoost(domain);
    const data = boost.boostEntry.boostData;
    data.zapSelectors ??= [];
    const had = JSON.stringify(data.zapSelectors);
    manager.makeBoostActiveForDomain(domain, boost.id);
    manager.updateBoost(boost);
    choosePart(gBrowser.selectedBrowser, "zap", boost, {
      done() {
        if (JSON.stringify(data.zapSelectors) !== had) {
          manager.saveBoostToStore(boost);
          return;
        }
        // (nothing zapped: as it was)
        if (!was) {
          manager.deleteBoost(boost);
        } else if (before !== boost.id) {
          manager.toggleBoostActiveForDomain(domain, boost.id);
        }
      },
    });
  }

  // ---------- Choosing a part of the page: to zap ("zap"), to keep only it ("focus") or to write
  // code for it ("code"). Drawn here, over the page, and asked of the page by where the pointer
  // is (actors/ZiaBoostsChooser.sys.mjs): Zen's is drawn inside the page, where a boost recolours
  // it too, and can't see into web components. Each click zaps at once, and the row along the
  // foot undoes it, takes the rest of its kind, or shows all that's gone to bring some back.
  function choosePart(browser, mode, boost, { changed, picked, done }) {
    boostChooser?.stop();
    const { manager } = boostsShared();
    const data = boost.boostEntry.boostData;
    const overlay = boostMake("div");
    overlay.id = "zia-zap";
    overlay.dataset.mode = mode;
    const look = boostAccent(data);
    overlay.style.setProperty("--accent", look.accent);
    overlay.style.setProperty("--on", look.on);
    const outline = boostMake("div", "zia-zap-outline", overlay);
    outline.hidden = true;
    const marks = boostMake("div", "zia-zap-marks", overlay);
    const bar = boostMake("div", "zia-zap-bar", overlay);
    const history = [];
    let like = null;
    let said = "";
    let at = null;
    let wider = 0;
    let asking = false;
    let again = false;
    let taking = false;
    let showing = false;
    let stopped = false;
    let scrolled = null;

    const ask = async (name, details) => {
      try {
        if (browser.currentURI.asciiHost !== boost.domain) {
          stop();
          return null;
        }
        return await browser.browsingContext.currentWindowGlobal.getActor("ZiaBoosts").sendQuery("ZiaBoosts:Choose", { ask: name, ...details });
      } catch (err) {
        return null;
      }
    };
    const place = (el, box) => {
      for (const [name, side] of [["left", "x"], ["top", "y"], ["width", "width"], ["height", "height"]]) {
        el.style[name] = `${box[side] * 100}%`;
      }
    };
    const where = () => ({ ...at, wider, keep: mode === "focus" });
    // (one question at a time, and always one more for where the pointer got to meanwhile)
    const point = async () => {
      if (asking) {
        again = true;
        return;
      }
      asking = true;
      do {
        again = false;
        const found = at && !showing && !taking ? await ask("look", where()) : null;
        if (!found) {
          outline.hidden = true;
        } else if (!again) {
          place(outline, found.box);
          outline.hidden = false;
        }
      } while (again && !stopped);
      asking = false;
    };
    const update = () => {
      data.changeWasMade = true;
      manager.updateBoost(boost);
      changed?.();
      drawBar();
    };
    const set = (list) => {
      history.push(data.zapSelectors);
      data.zapSelectors = list;
    };

    const take = async () => {
      if (taking || !at) {
        return;
      }
      taking = true;
      const got = await ask("take", { ...where(), gone: mode === "zap" });
      if (!got) {
        taking = false;
        said = "That's the whole page";
        drawBar();
        return;
      }
      if (mode === "code") {
        stop();
        picked(got.selector);
        return;
      }
      if (mode === "focus") {
        (data.focusSelectors ??= []).push(got.selector);
        update();
        stop();
        return;
      }
      outline.hidden = true;
      // (kept at once, and hidden when its dust has gone up)
      set([...data.zapSelectors.filter((one) => one !== got.selector), got.selector]);
      like = got.like;
      said = got.count > 1 ? `Zapped ${got.count}` : "Zapped";
      wider = 0;
      setTimeout(() => {
        taking = false;
        update();
        setTimeout(point, 60);
      }, got.ms);
    };
    const takeRest = async () => {
      const { selector, count } = like;
      like = null;
      const got = await ask("rest", { selector });
      set([...data.zapSelectors.slice(0, -1), selector]);
      said = `Zapped ${count}`;
      setTimeout(update, got?.ms ?? 0);
    };
    const undo = () => {
      if (history.length) {
        data.zapSelectors = history.pop();
        like = null;
        said = "Back again";
        update();
        showing && drawMarks();
      }
    };

    // what's gone, there again under outlines: each pressed comes back
    const drawMarks = async (found) => {
      found ??= await ask("show", { selectors: data.zapSelectors });
      if (stopped || !showing) {
        return;
      }
      marks.replaceChildren();
      for (const { selector, box } of found ?? []) {
        const mark = boostMake("button", "zia-zap-mark", marks);
        mark.type = "button";
        mark.title = "Bring it back";
        place(mark, box);
        mark.addEventListener("click", () => {
          set(data.zapSelectors.filter((one) => one !== selector));
          update();
          data.zapSelectors.length ? drawMarks() : toggleShowing();
        });
      }
      said = found?.length ? "Click one to bring it back" : "None of them are on this page";
      drawBar();
    };
    const toggleShowing = () => {
      showing = !showing;
      like = null;
      said = "";
      outline.hidden = true;
      if (showing) {
        drawMarks();
      } else {
        marks.replaceChildren();
        ask("hide");
        drawBar();
      }
    };

    function drawBar() {
      bar.replaceChildren();
      const words = boostMake("div", "zia-zap-words", bar);
      boostIcon(words, { zap: "bolt", focus: "focus", code: "target" }[mode]);
      const first = { zap: "Click what you want gone", focus: "Click the one thing to keep", code: "Click what your code is for" }[mode];
      boostMake("span", null, words, said || first);
      if (!said) {
        boostMake("span", "zia-zap-hint", words, "↑ ↓ for more or less of it");
      }
      const add = (text, run, main) => {
        const el = boostMake("button", `zia-zap-button${main ? " main" : ""}`, bar, text);
        el.type = "button";
        el.addEventListener("click", run);
      };
      if (showing) {
        add("Bring All Back", () => {
          set([]);
          update();
          toggleShowing();
        });
        add("Back", toggleShowing, true);
        return;
      }
      if (like) {
        add(like.count === 2 ? "The other one like it" : `The ${like.count - 1} others like it`, takeRest);
      }
      if (history.length) {
        add("Undo", undo);
      }
      if (mode === "zap" && data.zapSelectors.length) {
        add(`Show ${data.zapSelectors.length} Zapped`, toggleShowing);
      }
      add(mode === "zap" ? "Done" : "Cancel", () => stop(), true);
    }

    const onKey = (event) => {
      const run = {
        Escape: () => (showing ? toggleShowing() : stop()),
        ArrowUp: () => (wider++, point()),
        ArrowDown: () => ((wider = Math.max(0, wider - 1)), point()),
        z: () => (event.metaKey || event.ctrlKey) && undo(),
      }[event.key];
      if (run && !(event.key === "z" && !event.metaKey && !event.ctrlKey)) {
        event.preventDefault();
        event.stopPropagation();
        run();
      }
    };
    const inBar = (event) => bar.contains(event.target);
    overlay.addEventListener("mousemove", (event) => {
      if (inBar(event)) {
        at = null;
      } else {
        const box = overlay.getBoundingClientRect();
        const next = { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
        // (moved on, so back to the thing itself)
        if (at && Math.hypot((next.x - at.x) * box.width, (next.y - at.y) * box.height) > 12) {
          wider = 0;
        } else if (wider && at) {
          return;
        }
        at = next;
      }
      point();
    });
    overlay.addEventListener("mouseleave", () => {
      at = null;
      point();
    });
    overlay.addEventListener("mousedown", (event) => {
      event.preventDefault();
      if (event.button === 0 && !inBar(event) && !showing) {
        const box = overlay.getBoundingClientRect();
        at ??= { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
        take();
      }
    });
    overlay.addEventListener("contextmenu", (event) => event.preventDefault());
    overlay.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        if (event.ctrlKey || event.metaKey) {
          return;
        }
        const step = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : 600;
        const box = overlay.getBoundingClientRect();
        const from = { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
        const waiting = !!scrolled;
        scrolled = { ...from, dx: (scrolled?.dx ?? 0) + event.deltaX * step, dy: (scrolled?.dy ?? 0) + event.deltaY * step };
        outline.hidden = true;
        if (!waiting) {
          requestAnimationFrame(async () => {
            const move = scrolled;
            scrolled = null;
            await ask("scroll", move);
            if (showing) {
              drawMarks(await ask("shown"));
            } else {
              point();
            }
          });
        }
      },
      { passive: false }
    );

    function stop() {
      if (stopped) {
        return;
      }
      stopped = true;
      if (showing) {
        ask("hide");
      }
      window.removeEventListener("keydown", onKey, true);
      gBrowser.tabContainer.removeEventListener("TabSelect", stop);
      window.removeEventListener("unload", stop);
      if (boostChooser?.stop === stop) {
        boostChooser = null;
      }
      overlay.setAttribute("closing", "");
      setTimeout(() => overlay.remove(), 180);
      done?.();
    }
    boostChooser = { stop };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("unload", stop);
    gBrowser.tabContainer.addEventListener("TabSelect", stop);
    drawBar();
    browser.closest(".browserStack").append(overlay);
    return boostChooser;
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
    const zapper = document.createXULElement("toolbarbutton");
    zapper.id = "zia-site-data-header-zap";
    zapper.className = "zen-squircle-before zen-raised-button";
    zapper.setAttribute("flex", "1");
    zapper.setAttribute("tooltiptext", "Zap Parts of This Page");
    zapper.setAttribute("aria-label", "Zap Parts of This Page");
    zapper.addEventListener("command", () => {
      button.closest("panel")?.hidePopup();
      window.ziaZap();
    });
    button.after(zapper);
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
        zapper.hidden = !window.ziaCanZap();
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
    const make = boostMake;
    const icon = boostIcon;
    let boost = null;
    let data = null;
    let own = null;
    let closed = false;
    let frame = 0;
    let page = "main";
    let sync = null;
    let pad = null;
    let openPart = null;
    let codeKind = "css";
    let editor = null;
    let busy = false;
    let before = null;

    const button = (className, parent, text, run) => {
      const el = make("button", className, parent, text);
      el.type = "button";
      if (run) {
        el.addEventListener("click", run);
      }
      return el;
    };
    const iconButton = (name, label, parent, run, className = "zia-boost-icon") => {
      const el = button(className, parent, null, run);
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
      pad = null;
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
      boostChooser?.stop();
      const from = data.changeWasMade ? null : boost;
      if (!from) {
        manager.saveBoostToStore(boost);
      }
      load(next);
      if (from) {
        manager.deleteBoost(from);
      }
      goTo("main");
    };

    // ---------- the frame of it: the name between its buttons, the page that's open, and Share
    const panel = make("div");
    panel.id = "zia-boost";
    panel.setAttribute("popover", "manual");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", `Boost for ${domain}`);
    const head = make("div", "zia-boost-head", panel);
    const closer = iconButton("close", "Close", head, () => close());
    const backer = iconButton("back", "Back", head, () => goTo("main"));
    const nameButton = button("zia-boost-name", head, null, () => page === "main" && openMenu());
    const nameText = make("span", "zia-boost-name-text", nameButton);
    icon(nameButton, "down");
    const eye = iconButton("eye", "Hold to see the site as it is", head);
    const dice = iconButton("dice", "Roll the dice", head, () => {
      // (round once more each time, whichever way it was left)
      dice.style.setProperty("--rolls", (Number(dice.style.getPropertyValue("--rolls")) || 0) + 1);
      shuffle();
    });
    const body = make("div", "zia-boost-body", panel);
    const foot = make("div", "zia-boost-foot", panel);
    const sharer = button("zia-boost-tile zia-boost-share", foot, null, () => shareBoost().catch((err) => noteError("better boosts: share", err)));
    make("span", null, sharer, "Share");
    icon(sharer, "share");
    const PAGES = { main: ["", drawMain], colours: ["Colours", drawColours], more: ["More", drawMore], code: ["Code", drawCode] };

    // ---------- pieces
    const section = (title) => {
      const el = make("div", "zia-boost-section", body);
      if (title) {
        make("div", "zia-boost-title", el, title);
      }
      return el;
    };
    const tile = (parent, name, label, run, tip) => {
      const el = button("zia-boost-tile", parent, null, run);
      if (label) {
        make("span", "zia-boost-tile-name", el, label);
      }
      if (name) {
        icon(el, name);
      }
      if (tip) {
        el.title = tip;
        if (!label) {
          el.setAttribute("aria-label", tip);
        }
      }
      return el;
    };
    const press = (el, on) => el.setAttribute("aria-pressed", String(!!on));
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
    const slider = (parent, label, { min, max, step, value, plain, text, set }) => {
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
        words();
        set(Number(control.value));
        changed();
      };
      control.addEventListener("input", take);
      row.addEventListener("dblclick", () => {
        control.value = plain;
        take();
      });
      words();
      return control;
    };
    const dragOn = (el, move, end) => {
      el.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || event.target.closest("button")) {
          return;
        }
        event.preventDefault();
        el.setPointerCapture(event.pointerId);
        el.setAttribute("dragging", "");
        move(event, true);
        const onMove = (next) => move(next, false);
        el.addEventListener("pointermove", onMove);
        el.addEventListener(
          "lostpointercapture",
          () => {
            el.removeEventListener("pointermove", onMove);
            el.removeAttribute("dragging");
            end?.();
          },
          { once: true }
        );
      });
    };

    // A pad: every hue round its rim, and a dot or two inside, each by its turn from the top
    // (degrees) and how far out it is (0 to 1). The second's circle is a smaller one, unless told
    // otherwise, so two of one hue can both be seen
    const makePad = (parent, names, move, reaches = () => [37, 24]) => {
      const el = make("div", "zia-boost-pad", parent);
      const ring = make("div", "zia-boost-ring", el);
      const spots = names.map(() => [0, 0]);
      const dots = names.map((name, i) => {
        const dot = make("div", `zia-boost-dot${i ? " second" : ""}`, el);
        dot.tabIndex = 0;
        dot.setAttribute("role", "slider");
        dot.setAttribute("aria-label", name);
        dot.addEventListener("keydown", (event) => {
          const [turn, far] = spots[i];
          const to = { ArrowLeft: [turn - 5, far], ArrowRight: [turn + 5, far], ArrowUp: [turn, far + 0.05], ArrowDown: [turn, far - 0.05] }[event.key];
          if (to) {
            event.preventDefault();
            move(i, (to[0] + 360) % 360, Math.min(1, Math.max(0, to[1])));
          }
        });
        return dot;
      });
      let held = 0;
      dragOn(el, (event, started) => {
        const box = el.getBoundingClientRect();
        if (started) {
          held = Math.max(0, dots.findLastIndex((dot) => {
            const { left, top, width, height } = dot.getBoundingClientRect();
            return Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2) <= width / 2 + 2;
          }));
        }
        const reach = reaches()[held];
        const x = (((event.clientX - box.left) / box.width - 0.5) * 100) / reach;
        const y = (((event.clientY - box.top) / box.height - 0.5) * 100) / reach;
        move(held, ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360, Math.min(1, Math.hypot(x, y)));
        ring.style.width = ring.style.height = `${spots[held][1] * reach * 2}%`;
      });
      const place = (list) => {
        for (const [i, [turn, far, colour]] of list.entries()) {
          spots[i] = [turn, far];
          const angle = (turn * Math.PI) / 180;
          dots[i].style.left = `${50 + Math.sin(angle) * far * reaches()[i]}%`;
          dots[i].style.top = `${50 - Math.cos(angle) * far * reaches()[i]}%`;
          dots[i].style.backgroundColor = colour;
          dots[i].setAttribute("aria-valuetext", colour);
        }
      };
      return { el, place };
    };
    // (the rim's hues go round from red at the top)
    const turnOf = (hue) => (((hue * 180) / Math.PI - 29 + 720) % 360);
    const hueOfTurn = (turn) => ((turn + 29) * Math.PI) / 180;

    // ---------- what the colours are
    const mode = () => (own.recolour ? "recolour" : data.enableColorBoost ? "tint" : "");
    // (before any are chosen, somewhere to start from: the space's, or one of Zia's if it's grey)
    const starting = () => {
      const its = shared.spaceColours(window);
      const { light, strength } = shared.padOf(its);
      return strength ? its : shared.PALETTES.find((one) => one.id === (light ? "mist" : "midnight")).colours;
    };
    const colours = () => (own.palette === "space" ? shared.spaceColours(window) : own.colours) ?? starting();
    const padNow = () => (pad ??= shared.padOf(colours()));
    const recolour = () => {
      own.recolour = true;
      data.enableColorBoost = false;
      data.smartInvert = false;
      own.colours ??= { ...colours() };
      changed();
    };
    const wear = (palette, next, from = null) => {
      own.palette = palette;
      own.colours = { ...next };
      pad = from;
      recolour();
    };
    const setPad = (next) => wear("", shared.padColours(next), next);
    // (Zen's tint has its first hue 10 degrees round from ours)
    const placeTint = () => {
      for (const [spot, degrees] of [[data.dotPos, data.dotAngleDeg], [data.secondaryDotPos, data.dotAngleDeg + data.secondaryDotAngleDegDelta]]) {
        const angle = ((degrees - 100) * Math.PI) / 180;
        spot.x = 0.5 + Math.cos(angle) * data.dotDistance * TINT_RADIUS;
        spot.y = 0.5 + Math.sin(angle) * data.dotDistance * TINT_RADIUS;
      }
    };
    const movePad = (which, turn, far) => {
      if (mode() === "tint") {
        const degrees = (turn + 10) % 360;
        if (which) {
          data.secondaryDotAngleDegDelta = (degrees - data.dotAngleDeg + 360) % 360;
        } else {
          data.dotAngleDeg = degrees;
          data.dotDistance = far;
        }
        data.autoTheme = false;
        placeTint();
        changed();
      } else {
        const now = padNow();
        const hue = hueOfTurn(turn);
        if (which) {
          setPad({ ...now, pageHue: hue, pageStrength: far });
        } else {
          // (the page's goes round with it, as far from it as it was)
          const fresh = mode() === "" && !own.colours;
          setPad({ ...now, hue, strength: far, pageHue: fresh ? hue : now.pageHue + hue - now.hue, pageStrength: fresh ? 0.45 : now.pageStrength });
        }
      }
      render();
    };

    // ---------- the front page
    function drawMain() {
      const look = make("div", "zia-boost-look", body);
      const main = makePad(look, ["Buttons and links", "Page"], movePad, () => (mode() === "tint" ? [37, 37] : [37, 24]));
      const spacer = iconButton("space", "My space's colours", main.el, () => {
        if (mode() === "tint") {
          data.autoTheme = !data.autoTheme;
          changed();
        } else if (own.recolour && own.palette === "space") {
          wear("", colours());
        } else {
          wear("space", shared.spaceColours(window));
        }
        render();
      }, "zia-boost-space");
      const row = make("div", "zia-boost-tiles", look);
      const bulb = tile(row, "bulb", "", () => {
        if (mode() === "tint") {
          data.smartInvert = !data.smartInvert;
          changed();
        } else {
          const now = padNow();
          setPad({ ...now, light: !now.light });
        }
        render();
      }, "Light or dark");
      tile(row, "sliders", "", () => goTo("colours"), "Each colour by itself");
      const off = tile(row, "off", "", () => {
        own.recolour = data.enableColorBoost = data.smartInvert = false;
        changed();
        render();
      }, "The site's own colours");
      const coins = make("div", "zia-boost-coins", look);
      const worn = shared.PALETTES.map(({ id, name, colours: its }) => {
        const coin = button("zia-boost-coin", coins, null, () => {
          wear(id, its);
          render();
        });
        coin.title = name;
        coin.setAttribute("aria-label", name);
        for (const part of ["page", "text", "accent"]) {
          coin.style.setProperty(`--${part}`, its[part]);
        }
        return [coin, id];
      });

      const parts = make("div", "zia-boost-tiles", body);
      const zap = tile(parts, "bolt", "Zap", () => choose("zap"), "Click parts of the page to make them vanish");
      zap.classList.add("zia-boost-zap");
      const zapped = make("span", "zia-boost-count", zap);
      zap.append(zap.querySelector("svg"));
      const rest = make("div", "zia-boost-tiles", body);
      const focus = tile(rest, "focus", "Focus", focusOn, "Keep one part of the page, and hide the rest");
      const code = tile(rest, "code", "Code", () => goTo("code"), "CSS and JavaScript of your own");

      const fonts = boostFonts();
      const grid = make("div", "zia-boost-fonts", body);
      const faces = fonts.common.slice(0, 20).map(({ font, name, css }) => {
        const one = button("zia-boost-font", grid, "Aa", () => {
          data.fontFamily = data.fontFamily === font ? "" : font;
          changed();
          render();
        });
        one.style.fontFamily = css;
        one.title = name;
        one.setAttribute("aria-label", name);
        return [one, font];
      });

      const type = make("div", "zia-boost-tiles", body);
      const size = make("div", "zia-boost-tile zia-boost-size", type);
      const resize = (to) => {
        data.sizeOverride = Math.round(Math.min(2, Math.max(0.5, to)) * 100) / 100;
        manager.updateBoostSizeOverride(browser, data.sizeOverride, true);
        changed();
        render();
      };
      iconButton("minus", "Smaller", size, () => resize(data.sizeOverride - 0.1), "zia-boost-step");
      const sizeName = button("zia-boost-tile-name", size, "Size", () => resize(1));
      iconButton("plus", "Bigger", size, () => resize(data.sizeOverride + 0.1), "zia-boost-step");
      const cases = ["none", "uppercase", "lowercase", "capitalize"];
      const letters = tile(type, "", "Case", () => {
        data.textCaseOverride = cases[(cases.indexOf(data.textCaseOverride) + 1) % cases.length];
        changed();
        render();
      }, "Capitals, small letters, or as the site has them");
      const more = tile(make("div", "zia-boost-tiles", body), "more", "More", () => goTo("more"), "Spacing, corners, animations and the rest");

      return () => {
        const now = mode();
        const light = now === "tint" ? data.smartInvert : padNow().light;
        main.el.dataset.mode = now;
        if (now === "tint") {
          const turn = data.dotAngleDeg - 10;
          main.place([
            [turn, data.dotDistance, `hsl(${data.dotAngleDeg} ${data.dotDistance * 100}% 55%)`],
            [turn + data.secondaryDotAngleDegDelta, data.dotDistance, `hsl(${data.dotAngleDeg + data.secondaryDotAngleDegDelta} ${data.dotDistance * 100}% 20%)`],
          ]);
          main.el.style.removeProperty("--inside");
        } else {
          const all = colours();
          const { hue, strength, pageHue, pageStrength } = padNow();
          main.place([[turnOf(hue), strength, all.accent], [turnOf(pageHue), pageStrength, all.surface]]);
          main.el.style.setProperty("--inside", all.page);
        }
        main.el.toggleAttribute("light", now === "recolour" && light);
        press(spacer, now === "tint" ? data.autoTheme : now && own.palette === "space");
        press(bulb, now && light);
        press(off, !now);
        for (const [coin, id] of worn) {
          press(coin, now === "recolour" && own.palette === id);
        }
        const count = data.zapSelectors.length;
        zapped.textContent = count || "";
        press(zap, count);
        press(focus, data.focusSelectors?.length);
        press(code, (data.customCSS || data.customJS || "").trim());
        for (const [one, font] of faces) {
          press(one, data.fontFamily === font);
        }
        const sized = data.sizeOverride !== 1;
        press(size, sized);
        sizeName.textContent = sized ? `${Math.round(data.sizeOverride * 100)}%` : "Size";
        sizeName.title = sized ? "Back to its own size" : "";
        press(letters, data.textCaseOverride !== "none");
        letters.firstChild.textContent = { uppercase: "CASE", lowercase: "case" }[data.textCaseOverride] ?? "Case";
        press(more, own.lines || own.letters || own.weight || own.underline || own.corners || own.still || own.flat || own.loose || own.noScrollbar || own.pictures);
      };
    }

    // ---------- Zap, Focus and picking for code: the panel's away until it's done (choosePart)
    function choose(kind) {
      manager.updateBoost(boost);
      panel.setAttribute("choosing", "");
      choosePart(browser, kind, boost, {
        picked: addPicked,
        done() {
          panel.removeAttribute("choosing");
          if (!closed) {
            render();
          }
        },
      });
    }
    // (pressed again on a page that has one: the rest comes back)
    function focusOn() {
      if (data.focusSelectors?.length) {
        data.focusSelectors = [];
        changed();
        render();
      } else {
        choose("focus");
      }
    }

    // ---------- Colours: each by itself, or Zen's tint
    function drawColours() {
      segments(section(), "Colours", [["recolour", "Recolour", "Changes the site's own colours"], ["tint", "Tint", "Zen's: one colour laid over all of them"]], mode() || "recolour", (id) => {
        if (id === "recolour") {
          recolour();
        } else {
          own.recolour = false;
          data.enableColorBoost = true;
          changed();
        }
      });
      if (mode() === "tint") {
        const percent = (value) => `${Math.round(value * 100)}%`;
        const list = section();
        for (const [name, label, min, max] of [["contrast", "Contrast", 0.05, 0.9], ["brightness", "Brightness", 0, 1], ["saturation", "Site's own colour", 0, 1]]) {
          slider(list, label, { min, max, step: 0.01, value: data[name], plain: -1, text: percent, set: (value) => (data[name] = value) });
        }
      } else {
        const list = section();
        for (const part of shared.PARTS) {
          drawPart(list, part);
        }
        slider(section(), "Keep the site's bright colours", {
          min: 0, max: 1, step: 0.05, value: own.keep, plain: -1, text: (value) => (value ? `${Math.round(value * 100)}%` : "None"),
          set: (value) => (own.keep = value),
        });
      }
      segments(section("Pictures"), "Pictures", [["", "As is"], ["dim", "Dim"], ["grey", "Grey"], ["hide", "Hidden"]], own.pictures, (id) => {
        own.pictures = id;
        changed();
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
      // (lightness, how strong of the most it could be, hue)
      let l, strong, hue;
      const from = (value) => {
        const [light, chroma, turn] = shared.lchOfHex(value);
        l = light;
        strong = chroma < 0.004 ? 0 : Math.min(1, chroma / (shared.mostOf(light, turn) || 1));
        // (a grey has no hue: the one you were on stays)
        hue = strong ? turn : hue ?? 0;
      };
      const made = () => shared.hexOfLch(l, strong * shared.mostOf(l, hue), hue);
      const field = makePad(picker, [BOOST_PARTS[part]], (which, turn, far) => {
        [hue, strong] = [hueOfTurn(turn), far];
        take();
      });
      field.el.dataset.mode = "recolour";
      field.el.classList.add("small");
      const light = make("input", "zia-boost-range zia-boost-light", picker);
      Object.assign(light, { type: "range", min: 0, max: 1, step: 0.005 });
      light.setAttribute("aria-label", "Lightness");
      const line = make("div", "zia-boost-picker-foot", picker);
      const input = make("input", "zia-boost-input", line);
      input.spellcheck = false;
      input.maxLength = 7;
      input.setAttribute("aria-label", `${BOOST_PARTS[part]} colour, as a hex`);
      const draw = (now, typing) => {
        field.place([[turnOf(hue), strong, now]]);
        field.el.style.setProperty("--inside", now);
        field.el.toggleAttribute("light", l > 0.6);
        light.style.setProperty("--middle", shared.hexOfLch(0.65, strong * shared.mostOf(0.65, hue), hue));
        light.value = l;
        swatch.style.backgroundColor = now;
        code.textContent = now;
        if (!typing) {
          input.value = now;
        }
      };
      const take = (now = made(), typing = false) => {
        // (one of a palette's changed makes it your own, starting from the rest of it)
        wear("", { ...colours(), [part]: now });
        draw(now, typing);
        tint();
      };
      light.addEventListener("input", () => {
        l = Number(light.value);
        take();
      });
      input.addEventListener("input", () => {
        const rgb = rgbOfHex(input.value);
        input.toggleAttribute("invalid", !rgb);
        if (rgb) {
          from(hexOf(rgb));
          take(hexOf(rgb), true);
        }
      });
      iconButton("pick", "Take a colour from the page", line, async () => {
        const rgb = await pickPageColour(browser).catch((err) => noteError("better boosts: pick", err));
        if (rgb && !closed && picker.isConnected) {
          from(hexOf(rgb));
          take(hexOf(rgb));
        }
      });
      from(hex);
      draw(hex);
    }

    // ---------- More: the text, and the quieter settings
    function drawMore() {
      const fonts = boostFonts();
      const text = section("Text");
      const select = make("select", "zia-boost-select", text);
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
        data.fontFamily = select.value;
        changed();
      });
      slider(text, "Between lines", {
        min: 1, max: 2.4, step: 0.05, value: own.lines || 1, plain: 1, text: (value) => value.toFixed(2),
        set: (value) => (own.lines = value === 1 ? 0 : value),
      });
      slider(text, "Between letters", {
        min: -0.03, max: 0.12, step: 0.005, value: own.letters, plain: 0, text: (value) => `${value > 0 ? "+" : ""}${(value * 100).toFixed(1)}%`,
        set: (value) => (own.letters = Math.abs(value) < 0.001 ? 0 : value),
      });
      slider(text, "Bolder", {
        min: 0, max: 0.8, step: 0.05, value: own.weight, plain: 0, text: (value) => `+${Math.round((value / 0.8) * 100)}%`,
        set: (value) => (own.weight = value),
      });
      toggle(text, "Underline links", "", own.underline, (on) => (own.underline = on));
      segments(section("Corners"), "Corners", [["", "As is"], ["square", "Square"], ["soft", "Soft"], ["round", "Round"]], own.corners, (id) => {
        own.corners = id;
        changed();
      });
      const list = section("Quieter");
      for (const [name, label, detail] of [
        ["still", "No animations", ""],
        ["flat", "No shadows", ""],
        ["loose", "Top bar scrolls away", "Instead of following you down."],
        ["noScrollbar", "No scroll bars", ""],
      ]) {
        toggle(list, label, detail, own[name], (on) => (own[name] = on));
      }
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
      tool("target", "Pick", () => choose("code"));
      tool("inspect", "Inspector", async () => {
        try {
          await browser.browsingContext?.currentWindowGlobal?.getActor("ZenBoosts").sendQuery("ZenBoost:OpenInspector");
        } catch (err) {}
      });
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
        pad = null;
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
        pad = null;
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
      wear("", shared.anyColours());
      data.fontFamily = Math.random() < 0.6 ? any(common.slice(0, 13)).font : "";
      changed();
      render();
    }

    // ---------- drawing it, moving it, closing it
    // (the front page is drawn once and then kept in step, so its dots can glide to where
    // they're going; the others are drawn again)
    function render() {
      tint();
      nameText.textContent = PAGES[page][0] || data.boostName;
      sharer.disabled = !data.changeWasMade;
      if (sync) {
        sync();
        return;
      }
      const at = body.scrollTop;
      editor?.destroy?.();
      editor = null;
      const had = panel.contains(document.activeElement) && document.activeElement;
      const again = had && body.contains(had) && [had.className, had.getAttribute("aria-label"), had.textContent];
      body.replaceChildren();
      sync = PAGES[page][1]() ?? null;
      sync?.();
      body.scrollTop = at;
      // (the button just pressed was drawn again: the keyboard stays on it)
      if (again) {
        [...body.querySelectorAll("button, select, input")]
          .find((el) => el.className === again[0] && el.getAttribute("aria-label") === again[1] && el.textContent === again[2])
          ?.focus({ preventScroll: true });
      }
      settle();
    }
    // the panel's own buttons, in the boost's colour
    function tint() {
      const { accent, on } = boostAccent(data);
      panel.style.setProperty("--accent", accent);
      panel.style.setProperty("--on", on);
    }
    function goTo(next) {
      const back = next === "main" && page !== "main";
      page = next;
      sync = null;
      openPart = null;
      panel.setAttribute("page", page);
      panel.toggleAttribute("back", back);
      closer.hidden = page !== "main";
      backer.hidden = page === "main";
      dice.hidden = page !== "main";
      foot.hidden = page !== "main";
      nameButton.title = page === "main" ? "This site's boosts, and more" : "";
      body.scrollTop = 0;
      render();
      body.classList.remove("arriving");
      body.getBoundingClientRect();
      body.classList.add("arriving");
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
        page === "main" ? close() : goTo("main");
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
    const TOPICS = ["zen-boosts-kill-editor", "zen-boosts-active-change"];
    const watcher = {
      observe() {
        if (!busy) {
          close();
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
      boostChooser?.stop();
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
    goTo("main");
    body.classList.remove("arriving");
    return { panel, close, focus: () => nameButton.focus() };
  }

