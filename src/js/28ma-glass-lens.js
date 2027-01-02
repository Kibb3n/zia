  // ---------- Zia's glass: bent at its edges, as a lens
  // Apple's glass doesn't only blur what's behind it: near its edge it bends it, so there you see
  // what's further in, squeezed up against the rim. With Glass on (zia.glass) Zia's see-through
  // surfaces do too, with an SVG filter each, made to its size.
  //
  // (The filter made for this, feDisplacementMap, isn't there in the graphics code Firefox draws the
  // window with: a backdrop with one isn't filtered at all. Offsets are. So the edge is cut into thin
  // strips, each showing what's a bit further in than the last, and a slight blur takes out the
  // steps. First the left and right sides, then the top and bottom out of that, so what's in a corner
  // is bent both ways. Firefox drops a filter with too many parts, over a hundred or so; this
  // has about half that.)
  //
  // Each surface gets --zia-lens, its filter, and --zia-lens-clear, how many percent of its colour to
  // leave out so it shows (not the compact sidebar, whose faint icons need all of it). Their own rules
  // use them, and are plain frosted glass without.
  const LENSED = [
    "#zia-settings .zia-set-card",
    ".zen-glance-sidebar-container",
    "#zia-color-pick .zia-color-pick-bar",
    ":is(#window-modal-dialog, .content-prompt-dialog) .dialogBox",
    "#zia-tab-card",
    "#zia-folder-card",
    "#zia-swipe",
    ".zen-workspace-scroll-to-tab",
    "#zen-toast-container .zen-toast",
    ".pointerlockfswarning",
    "#urlbar > .urlbar-background",
    "findbar",
    ":is(#navigator-toolbox, #zen-appcontent-navbar-wrapper) .zen-toolbar-background",
    // the AI sidebar and a chat in a tab: the message box, and the menus
    ".zia-ai-composer",
    ".zia-ai-menu",
    ".zia-ai-hmenu",
    // an easel's tools (easel/easel.js asks for these, in its own page)
    "#tools",
    "#view",
    ".panel",
  ].join(", ");
  const LENS_STRIPS = 6;
  const LENS_CLEAR = 10;

  // the filter's parts, for a surface this big
  function lensParts(doc, width, height) {
    const short = Math.min(width, height);
    const band = Math.min(20, short * 0.36); // how far in from the edge it bends
    const pull = band * 1.9; // how much further in the very edge looks
    const parts = [];
    const add = (name, attrs, sources) => {
      const el = doc.createElementNS("http://www.w3.org/2000/svg", name);
      for (const [key, value] of Object.entries(attrs)) {
        el.setAttribute(key, value);
      }
      for (const source of sources || []) {
        const node = doc.createElementNS("http://www.w3.org/2000/svg", "feMergeNode");
        node.setAttribute("in", source);
        el.append(node);
      }
      parts.push(el);
    };
    const whole = { x: 0, y: 0, width, height };

    // (as a rounded edge bends light: hardly at all where it meets the flat, more and more up to the rim)
    const bend = (depth) => pull * (1 - Math.sqrt(1 - (1 - depth / band) ** 2));
    const bendSides = (from, result, across) => {
      const length = across ? width : height;
      const sides = [[], []];
      for (let i = 0; i < LENS_STRIPS; i++) {
        const start = band * (i / LENS_STRIPS) ** 1.25;
        const end = band * ((i + 1) / LENS_STRIPS) ** 1.25;
        const by = bend((start + end) / 2);
        if (by < 0.4) {
          continue;
        }
        sides.forEach((strips, far) => {
          const at = far ? length - end : start;
          const move = far ? by : -by;
          const name = `${result}-${far}-${i}`;
          add("feOffset", {
            in: from,
            result: name,
            ...(across
              ? { dx: move, dy: 0, x: at, y: 0, width: end - start, height }
              : { dx: 0, dy: move, x: 0, y: at, width, height: end - start }),
          });
          strips.push(name);
        });
      }
      // (each side put together at its own size before it goes on the whole: a merge costs as much as it's big)
      sides.forEach((strips, far) => {
        const at = far ? length - band : 0;
        const box = across ? { x: at, y: 0, width: band, height } : { x: 0, y: at, width, height: band };
        add("feMerge", { result: `${result}-${far}`, ...box }, strips);
      });
      add("feMerge", { result, ...whole }, [from, `${result}-0`, `${result}-1`]);
    };
    bendSides("SourceGraphic", "sides", true);
    bendSides("sides", "bent", false);
    add("feGaussianBlur", { in: "bent", stdDeviation: 2.6, result: "rim", ...whole });

    // Frosted further in, for the words on it. Little by little, from the bent rim to the middle: gone straight from
    // one to the other, you saw the frost's own edge, as a box inside the glass. So there's a lighter frost between
    // them, and each comes in over a stretch wider than the bend, the second well into the first.
    const layers = ["rim"];
    const frost = (name, from, blur, inset, fade) => {
      const shape = { x: inset, y: inset, width: width - 2 * inset, height: height - 2 * inset };
      add("feFlood", { "flood-color": "#000", result: `${name}-shape`, ...shape });
      add("feGaussianBlur", { in: `${name}-shape`, stdDeviation: fade, result: `${name}-fade`, ...whole });
      add("feGaussianBlur", { in: from, stdDeviation: blur, result: `${name}-blur`, ...whole });
      add("feComposite", { in: `${name}-blur`, in2: `${name}-fade`, operator: "in", result: name, ...whole });
      layers.push(name);
    };
    frost("light", "bent", 8, band * 0.2, band * 0.45);
    frost("full", "SourceGraphic", 16, Math.min(band * 0.9, short * 0.22), band * 0.75);
    add("feMerge", { result: "glass", ...whole }, layers);
    add("feColorMatrix", { in: "glass", type: "saturate", values: 1.6, ...whole });
    return parts;
  }

  // (drawn without the graphics card, a lens takes twice as long as the plain blur, which is slow as it is)
  function canLens() {
    try {
      return (
        Services.prefs.getBoolPref("zia.glass", false) &&
        (!/software/i.test(window.windowUtils.layerManagerType) || Services.prefs.getBoolPref("zia.glass.lens-in-software", false))
      );
    } catch (err) {
      return false;
    }
  }

  // Keeps the lenses in a page (this window, or an easel) for as long as it's open
  function watchGlassLens(win = window) {
    const doc = win.document;
    const lenses = new Map(); // surface -> its filter
    let holder = null;
    let made = 0;
    let watching = false;

    const drop = (surface) => {
      lenses.get(surface)?.remove();
      lenses.set(surface, null);
      setStyle(surface, "--zia-lens", null);
      setStyle(surface, "--zia-lens-clear", null);
    };
    // (called before the frame a surface is first drawn in, or has changed size in, so it's never seen without)
    const sizes = new win.ResizeObserver((entries) => {
      for (const { target, borderBoxSize } of entries) {
        const { inlineSize: width, blockSize: height } = borderBoxSize[0];
        if (!target.isConnected) {
          drop(target);
          lenses.delete(target);
          sizes.unobserve(target);
          continue;
        }
        if (Math.min(width, height) < 16) {
          drop(target);
          continue;
        }
        let filter = lenses.get(target);
        if (!filter) {
          filter = doc.createElementNS("http://www.w3.org/2000/svg", "filter");
          filter.id = `zia-lens-${++made}`;
          for (const name of ["filterUnits", "primitiveUnits"]) {
            filter.setAttribute(name, "userSpaceOnUse");
          }
          filter.setAttribute("color-interpolation-filters", "sRGB");
          holder.append(filter);
          lenses.set(target, filter);
        }
        for (const [name, value] of Object.entries({ x: 0, y: 0, width, height })) {
          filter.setAttribute(name, value);
        }
        filter.replaceChildren(...lensParts(doc, width, height));
        setStyle(target, "--zia-lens", `url("#${filter.id}")`);
        setStyle(target, "--zia-lens-clear", LENS_CLEAR);
      }
    });
    const take = (surface) => {
      if (!lenses.has(surface)) {
        lenses.set(surface, null);
        sizes.observe(surface, { box: "border-box" });
      }
    };
    const arrivals = new win.MutationObserver((records) => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (node.nodeType !== 1 || holder.contains(node)) {
            continue;
          }
          if (node.matches(LENSED)) {
            take(node);
          }
          if (node.firstElementChild) {
            node.querySelectorAll(LENSED).forEach(take);
          }
        }
      }
    });

    const sync = () => {
      const on = canLens();
      if (on === watching) {
        return;
      }
      watching = on;
      if (!on) {
        arrivals.disconnect();
        sizes.disconnect();
        [...lenses.keys()].forEach(drop);
        lenses.clear();
        holder.remove();
        return;
      }
      holder = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
      holder.id = "zia-lenses";
      holder.setAttribute("aria-hidden", "true");
      holder.style.cssText = "position: absolute; width: 0; height: 0; pointer-events: none;";
      doc.documentElement.append(holder);
      arrivals.observe(doc.documentElement, { childList: true, subtree: true });
      doc.querySelectorAll(LENSED).forEach(take);
    };
    const PREFS = ["zia.glass", "zia.glass.lens-in-software"];
    PREFS.forEach((name) => Services.prefs.addObserver(name, sync));
    win.addEventListener("unload", () => PREFS.forEach((name) => Services.prefs.removeObserver(name, sync)));
    sync();
  }
