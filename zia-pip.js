// Zia: picture-in-picture, loaded into each picture-in-picture window by
// zia.uc.js. It restyles Firefox's controls like Dia's (zia-pip.css) and lets
// the window tuck into the side of the screen. Self-contained, so it keeps
// working whichever browser window opened it.
(() => {
  if (window.__ziaPipLoaded) {
    return;
  }
  window.__ziaPipLoaded = true;

  const HTML = "http://www.w3.org/1999/xhtml";
  const SHEET_URL = "chrome://sine/content/zia/zia-pip.css";
  const root = document.documentElement;
  const controls = document.getElementById("controls");
  if (!controls) {
    return;
  }
  const pref = (name, fallback) => {
    try {
      return Services.prefs.getBoolPref(name, fallback);
    } catch (err) {
      return fallback;
    }
  };

  // The page only allows chrome: URLs, so the styles come from a real file.
  // A user sheet from windowUtils isn't subject to the page's rules at all;
  // the <link> is a fallback.
  try {
    window.windowUtils.loadSheetUsingURIString(SHEET_URL, window.windowUtils.AUTHOR_SHEET);
  } catch (err) {
    const link = document.createElementNS(HTML, "link");
    link.rel = "stylesheet";
    link.href = SHEET_URL;
    document.head.appendChild(link);
  }

  const make = (tag, className, parent) => {
    const el = document.createElementNS(HTML, tag);
    el.className = className;
    parent.appendChild(el);
    return el;
  };

  // Zia's own top bar: back to the tab, the site, then the tuck button,
  // minimise and close together. Icons, with their names on hover.
  // Firefox's corner buttons fight any restyling, so they're hidden and
  // ours press them.
  const named = (button, name) => {
    button.setAttribute("tooltip", name);
    button.setAttribute("aria-label", name);
  };
  const topBar = make("div", "zia-pip-top", controls);
  const back = make("button", "zia-pip-pill zia-pip-back control-item", topBar);
  named(back, "Back to Tab");
  const host = make("div", "zia-pip-host control-item", topBar);
  let sourceBrowser = null;
  let openedItself = false; // its window was minimised or swiped away from, or its tab left
  try {
    // (newer Firefox moved it)
    let PictureInPicture = null;
    for (const url of [
      "moz-src:///toolkit/components/pictureinpicture/PictureInPicture.sys.mjs",
      "resource://gre/modules/PictureInPicture.sys.mjs",
    ]) {
      try {
        ({ PictureInPicture } = ChromeUtils.importESModule(url));
        break;
      } catch (err) {}
    }
    sourceBrowser = PictureInPicture.weakWinToBrowser?.get(window) || null;
    host.textContent = sourceBrowser?.currentURI?.host || "";
    openedItself = !!PictureInPicture.weakAutoPipBrowserToParent?.has(sourceBrowser);
  } catch (err) {
    console.debug("[Zia] picture-in-picture: site name", err);
  }
  const end = make("div", "zia-pip-end control-item", topBar);
  const tuckButton = make("button", "zia-pip-pill zia-pip-tuck-button control-item", end);
  // Minimise puts picture-in-picture away and leaves the video playing in
  // its tab: Zen's own minimize button, which closes without the pause
  // Close does first
  const minimiseButton = make("button", "zia-pip-pill zia-pip-minimise control-item", end);
  named(minimiseButton, "Minimise · keeps playing");
  const closeButton = make("button", "zia-pip-pill zia-pip-close control-item", end);
  named(closeButton, "Close");
  // Keep our clicks away from Firefox's own click handling on #controls.
  const press = (id) => (event) => {
    event.stopPropagation();
    document.getElementById(id)?.click();
  };
  back.addEventListener("click", press("unpip"));
  closeButton.addEventListener("click", press("close"));
  minimiseButton.addEventListener("click", (event) => {
    event.stopPropagation();
    const zenMinimize = document.getElementById("minimize");
    if (zenMinimize) {
      zenMinimize.click();
    } else if (typeof Player !== "undefined" && typeof Player.closePipWindow === "function") {
      Player.closePipWindow({ reason: "CloseButton" });
    } else {
      window.close();
    }
  });

  // The site shows centred only while it clears both sides: the buttons on the
  // right (tuck, subtitles, Minimise, Close) took more than their third of the
  // bar in a mid-sized window and ran over it (#600). Measured, not a fixed
  // width, as the buttons there change.
  const fitHost = () => {
    const gap = (el) => parseFloat(getComputedStyle(el).columnGap) || 0;
    const shown = [...end.children].filter((el) => el.offsetWidth);
    const right = shown.reduce((sum, el) => sum + el.offsetWidth, 0) + Math.max(0, shown.length - 1) * gap(end);
    const side = Math.max(back.offsetWidth, right);
    host.toggleAttribute("zia-off", !host.textContent || host.scrollWidth + 2 * (side + gap(topBar)) > topBar.clientWidth);
  };
  const fitWatch = new ResizeObserver(fitHost);
  fitWatch.observe(topBar);
  fitWatch.observe(end);
  new MutationObserver(fitHost).observe(end, { childList: true, subtree: true, attributes: true });

  const sliver = make("div", "zia-pip-sliver", document.body);

  // The bar at the foot: Firefox's own mute button, volume line, progress
  // line and time, gathered into it while Dia's look is on (and put back
  // where they were when it's off). Firefox only shows mute and volume
  // behind a pref; they work either way, so Zia shows them itself.
  const foot = make("div", "zia-pip-foot control-item", controls);
  const isSound = (el) => el.id === "audio" || el.id === "audio-scrubber";
  const footParts = ["#audio", "#audio-scrubber", ".scrubber-no-drag", "#timestamp"]
    .map((selector) => document.querySelector(selector))
    .filter(Boolean)
    .map((el) => ({ el, parent: el.parentNode, next: el.nextSibling, wasHidden: el.hidden }));
  const placeFoot = (dia) => {
    for (const part of footParts) {
      if (dia) {
        if (isSound(part.el)) {
          part.el.hidden = false;
        }
        foot.appendChild(part.el);
      } else if (part.el.parentNode === foot) {
        part.parent.insertBefore(part.el, part.next?.parentNode === part.parent ? part.next : null);
        if (isSound(part.el)) {
          part.el.hidden = part.wasHidden;
        }
      }
    }
  };

  // Rounded corners on Windows, as macOS gives the window: Firefox rounds
  // only its own frosted pop-ups there, so Zia asks Windows itself (11 and
  // later; Windows 10 has no rounded windows and ignores it)
  let roundedCorners = null;
  const roundCorners = (on) => {
    if (Services.appinfo.OS !== "WINNT" || roundedCorners === on) {
      return;
    }
    let dwm = null;
    try {
      const { ctypes } = ChromeUtils.importESModule("resource://gre/modules/ctypes.sys.mjs");
      const handle = window.docShell.treeOwner.QueryInterface(Ci.nsIBaseWindow).nativeHandle;
      if (!handle) {
        return;
      }
      dwm = ctypes.open("dwmapi.dll");
      const setAttribute = dwm.declare(
        "DwmSetWindowAttribute",
        ctypes.winapi_abi,
        ctypes.long,
        ctypes.voidptr_t,
        ctypes.uint32_t,
        ctypes.voidptr_t,
        ctypes.uint32_t
      );
      const DWMWA_WINDOW_CORNER_PREFERENCE = 33;
      const corner = ctypes.uint32_t(on ? 2 : 0); // round, or Windows' default
      setAttribute(ctypes.voidptr_t(ctypes.UInt64(handle)), DWMWA_WINDOW_CORNER_PREFERENCE, corner.address(), 4);
      roundedCorners = on;
    } catch (err) {
      console.debug("[Zia] picture-in-picture: rounded corners", err);
    } finally {
      dwm?.close();
    }
  };

  // Subtitles: Firefox's own button and its panel (on or off, and the text
  // size) sat with the bottom-right controls Dia's look hides. While it's on
  // they move up beside the tuck button, and Firefox still runs them; it
  // enables the button once the site's subtitles can show here.
  const ccButton = document.getElementById("closed-caption");
  const ccParts = [ccButton, document.getElementById("settings")]
    .filter(Boolean)
    .map((el) => ({ el, parent: el.parentNode, next: el.nextSibling }));
  const placeCaptions = (dia) => {
    for (const part of ccParts) {
      if (dia) {
        if (part.el === ccButton) {
          end.insertBefore(part.el, tuckButton);
        } else {
          controls.appendChild(part.el);
        }
      } else if (part.el.parentNode !== part.parent) {
        part.parent.insertBefore(part.el, part.next?.parentNode === part.parent ? part.next : null);
      }
    }
  };
  const ccToggle = document.getElementById("subtitles-toggle");
  const showCaptionsState = () => root.toggleAttribute("zia-cc-on", !!(ccToggle?.pressed ?? ccToggle?.checked));
  // (a checkbox, or in newer Firefox a switch of its own kind)
  ccToggle?.addEventListener("change", showCaptionsState);
  ccToggle?.addEventListener("toggle", showCaptionsState);
  showCaptionsState();

  const applyPrefs = () => {
    root.toggleAttribute("zia-dia", pref("zia.pip.dia-style", true));
    placeFoot(root.hasAttribute("zia-dia"));
    placeCaptions(root.hasAttribute("zia-dia"));
    root.toggleAttribute("zia-tuck-on", pref("zia.pip.tuck", true));
    roundCorners(root.hasAttribute("zia-dia"));
  };
  applyPrefs();
  Services.prefs.addObserver("zia.pip.", applyPrefs);
  window.addEventListener("unload", () => Services.prefs.removeObserver("zia.pip.", applyPrefs));

  // Live streams get no progress line or time. Firefox hides them only for a
  // video with no length at all, but most live streams report one that keeps
  // growing. Zen's own player counts 900,000 seconds or more as live; Zia
  // asks the tab's media controller and does the same.
  const LIVE_SECONDS = 900000;
  try {
    const controller = sourceBrowser?.browsingContext?.mediaController;
    if (controller) {
      const showLive = (duration) => root.toggleAttribute("zia-live", Number.isFinite(duration) ? duration >= LIVE_SECONDS : duration === Infinity);
      try {
        showLive(controller.getPositionState()?.duration);
      } catch (err) {
        // No position yet; the event below brings it
      }
      const onPosition = (event) => showLive(event.duration);
      controller.addEventListener("positionstatechange", onPosition);
      window.addEventListener("unload", () => controller.removeEventListener("positionstatechange", onPosition));
    }
  } catch (err) {
    console.debug("[Zia] picture-in-picture: live check", err);
  }

  // Firefox skips 5 seconds; Dia's buttons skip 15, so each press skips three times.
  let repeating = false;
  for (const id of ["seekBackward", "seekForward"]) {
    const button = document.getElementById(id);
    button?.addEventListener("click", () => {
      if (repeating || !root.hasAttribute("zia-dia")) {
        return;
      }
      repeating = true;
      try {
        button.click();
        button.click();
      } finally {
        repeating = false;
      }
    });
  }

  // Tucking. The window tucks into the left or right side of its screen, wherever there's no
  // other screen beyond it (with two screens side by side, a tucked window at the edge they
  // share would just show on the other one). Not the bottom, where it hid behind the Dock.
  // Ways in: the tuck button, which uses the default side (Zia's settings, or "Make this the
  // default" in its picker); the picker itself; or throw the window at a side. Let go with a
  // good part of it past the side, or flick it at one, and it springs the rest of the way in.
  // Tucked, only a strip shows. Pointing at it nudges the video out a little; clicking brings
  // it out. Holding it: drag inward to pull the window out, or up and down to move it along
  // the side. Once out, it stays out until it's tucked again.
  const SLIVER = 24; // strip showing on a side
  const NUDGE = 12;
  const TUCK_OFF = 0.3; // this much of the window past a side tucks it
  const FLING_SPEED = 1.2; // px per ms toward a side as it's let go
  const FLING_REACH = 160; // and within this many px of that side
  const MARGIN = 16;
  const SPOT_PREF = "zia.pip.tuck-spot";
  const canTuck = () => pref("zia.pip.tuck", true);
  const SPOTS = ["left", "right"];
  // Which way the arrows point (the chevron points left at 0deg)
  const TURN = { right: 0, left: 180 };
  let state = "free"; // "free" or "tucked"
  let spot = null;
  let animating = false;
  let lastX = window.screenX;
  let lastY = window.screenY;
  let movedAt = 0;
  let trail = []; // [time, x, y] while the window is being dragged
  let glideId = 0;
  let glideAt = null; // where a glide has put the window: macOS says so a moment late

  const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));
  const W = () => window.outerWidth;
  const H = () => window.outerHeight;
  const screenBox = () => {
    const s = window.screen;
    return { left: s.availLeft, top: s.availTop, right: s.availLeft + s.availWidth, bottom: s.availTop + s.availHeight };
  };

  // Which sides have no other screen beyond them
  let screenManager = null;
  try {
    screenManager = Cc["@mozilla.org/gfx/screenmanager;1"].getService(Ci.nsIScreenManager);
  } catch (err) {
    console.debug("[Zia] picture-in-picture: screens", err);
  }
  // All in the screen list's own units (desktop pixels: device pixels over
  // the screen's scale). Probed from the page's own measures, which are in
  // CSS pixels, the probes landed on the wrong screen wherever Windows
  // scales the display: the right side read as facing another screen, and
  // with one on the left as well, no side was left to tuck into.
  const desktopRect = (screen) => {
    const left = {};
    const top = {};
    const width = {};
    const height = {};
    screen.GetRect(left, top, width, height);
    const f = screen.contentsScaleFactor || 1;
    return { L: left.value / f, T: top.value / f, R: (left.value + width.value) / f, B: (top.value + height.value) / f };
  };
  const screenAt = (x, y) => {
    try {
      const screen = screenManager.screenForRect(Math.round(x), Math.round(y), 1, 1);
      const r = desktopRect(screen);
      return x >= r.L && x < r.R && y >= r.T && y < r.B ? r : null;
    } catch (err) {
      return null;
    }
  };
  // the screen the window's middle is on
  const ownScreen = () => {
    const dpr = window.devicePixelRatio || 1;
    const cx = (window.screenX + W() / 2) * dpr;
    const cy = (window.screenY + H() / 2) * dpr;
    try {
      let screen = screenManager.screenForRect(Math.round(cx), Math.round(cy), 1, 1);
      const f = screen.contentsScaleFactor || 1;
      if (f !== 1) {
        screen = screenManager.screenForRect(Math.round(cx / f), Math.round(cy / f), 1, 1);
      }
      return desktopRect(screen);
    } catch (err) {
      return null;
    }
  };
  const openSides = () => {
    const own = screenManager ? ownScreen() : null;
    if (!own) {
      return { left: true, right: true, top: true, bottom: true };
    }
    const { L, T, R, B } = own;
    const other = (x, y) => {
      const r = screenAt(x, y);
      return !!r && (r.L !== L || r.T !== T);
    };
    const xs = [0.15, 0.5, 0.85].map((f) => L + (R - L) * f);
    const ys = [0.15, 0.5, 0.85].map((f) => T + (B - T) * f);
    return {
      left: !ys.some((y) => other(L - 2, y)),
      right: !ys.some((y) => other(R + 1, y)),
      top: !xs.some((x) => other(x, T - 2)),
      bottom: !xs.some((x) => other(x, B + 1)),
    };
  };
  const spotOpen = (name, open = openSides()) => SPOTS.includes(name) && open[name];

  // Where the window sits tucked into `name`, with `extra` more of it
  // showing, keeping its place along the side
  const tuckedPos = (name, extra = 0) => {
    const b = screenBox();
    const show = SLIVER + extra;
    const x = name === "left" ? b.left - W() + show : b.right - show;
    return [Math.round(x), Math.round(clamp(window.screenY, b.top, b.bottom - H()))];
  };
  // Where the window sits fully back on the screen, by the side it was in
  const outPos = () => {
    const b = screenBox();
    const x = spot === "left" ? b.left + MARGIN : b.right - W() - MARGIN;
    return [Math.round(x), Math.round(clamp(window.screenY, b.top + MARGIN, b.bottom - H() - MARGIN))];
  };

  // How far the window is past an open side, as a share of TUCK_OFF: 0 on
  // the screen, 1 where letting go would tuck it. It frosts the video over
  // as it goes (zia-pip.css).
  const veil = (progress) => root.style.setProperty("--zia-veil", Math.min(1, Math.max(0, progress)).toFixed(3));
  const offSides = () => {
    const b = screenBox();
    const x = window.screenX;
    return { left: (b.left - x) / W(), right: (x + W() - b.right) / W() };
  };
  const pastSide = () => {
    if (!canTuck()) {
      return 0;
    }
    const open = openSides();
    const off = offSides();
    return Math.max(0, ...SPOTS.filter((side) => open[side]).map((side) => off[side])) / TUCK_OFF;
  };

  // Where the window was let go: far enough past a side, or flicked at one
  // (two fingers flick from further off: the harder, the further)
  const thrownTo = (fingers = false) => {
    if (!canTuck()) {
      return null;
    }
    const b = screenBox();
    const open = openSides();
    const off = offSides();
    const x = window.screenX;
    let vx = 0;
    const last = trail.at(-1);
    const first = last && trail.find(([time]) => last[0] - time <= 150);
    if (first && first !== last) {
      vx = (last[1] - first[1]) / (last[0] - first[0] || 1);
    }
    const reach = fingers ? Math.max(FLING_REACH, Math.abs(vx) * 200) : FLING_REACH;
    if (open.left && (off.left >= TUCK_OFF || (vx < -FLING_SPEED && x - b.left < reach))) {
      return "left";
    }
    if (open.right && (off.right >= TUCK_OFF || (vx > FLING_SPEED && b.right - (x + W()) < reach))) {
      return "right";
    }
    return null;
  };

  const nearestSide = (x, open = openSides()) => {
    const b = screenBox();
    const nearest = x + W() / 2 < (b.left + b.right) / 2 ? ["left", "right"] : ["right", "left"];
    return nearest.find((name) => open[name]) || null;
  };
  // The default side: the setting if it's open here, otherwise the nearest open one
  const defaultSpot = () => {
    const open = openSides();
    let wanted = "nearest";
    try {
      wanted = Services.prefs.getStringPref(SPOT_PREF, "nearest");
    } catch (err) {
      // the setting isn't there yet
    }
    if (spotOpen(wanted, open)) {
      return wanted;
    }
    return nearestSide(window.screenX, open);
  };

  const updateButton = () => {
    const name = spot || defaultSpot();
    root.toggleAttribute("zia-no-tuck", !name);
    if (name) {
      root.style.setProperty("--zia-tuck-button-turn", `${TURN[name]}deg`);
    }
    tuckButton.setAttribute("tooltip", "Tuck away · right-click for where");
  };
  const setSpot = (name) => {
    spot = name;
    root.setAttribute("zia-tucked", name);
    root.style.setProperty("--zia-tuck-turn", `${TURN[name]}deg`);
  };

  // A newer glide takes over from one still running.
  // `spring` runs a little past the end and settles back
  const glide = (x, y, duration = 280, done = null, spring = false, from = [window.screenX, window.screenY]) => {
    animating = true;
    const id = ++glideId;
    const [fromX, fromY] = from;
    glideAt = from;
    const start = performance.now();
    const step = (now) => {
      if (id !== glideId) {
        return;
      }
      const t = Math.min(1, (now - start) / duration);
      const eased = spring ? 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2) : 1 - Math.pow(1 - t, 3);
      glideAt = [Math.round(fromX + (x - fromX) * eased), Math.round(fromY + (y - fromY) * eased)];
      window.moveTo(...glideAt);
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        animating = false;
        // (where it was sent, not where the window says it is: macOS reports a move a moment
        // late, and the watch below took the late part for a drag, let go of the tuck and
        // tucked it again with a spring, a shake as it went in, #576)
        lastX = Math.round(x);
        lastY = Math.round(y);
        settleUntil = Math.max(settleUntil, Date.now() + 400);
        done?.();
      }
    };
    requestAnimationFrame(step);
  };
  const tuck = (name, spring = true) => {
    if (!name || !canTuck()) {
      return;
    }
    state = "tucked";
    setSpot(name);
    root.removeAttribute("zia-nudged");
    root.removeAttribute("zia-peeking");
    root.removeAttribute("zia-emerging");
    closePicker();
    updateButton();
    glide(...tuckedPos(name), spring ? 360 : 220, null, spring);
  };
  const nudge = (out) => {
    if (state !== "tucked" || root.hasAttribute("zia-nudged") === out) {
      return;
    }
    root.toggleAttribute("zia-nudged", out);
    glide(...tuckedPos(spot, out ? NUDGE : 0), 160);
  };
  // Optionally (zia.pip.tuck-peek) pointing at the strip shows the whole video, clear,
  // where it would be out, and it tucks again once the pointer leaves the window (from
  // PiP Tuck Away, by Apostol Apostolov, MIT)
  const peek = (out) => {
    if (state !== "tucked" || root.hasAttribute("zia-peeking") === out) {
      return;
    }
    root.removeAttribute("zia-nudged");
    root.toggleAttribute("zia-peeking", out);
    glide(...(out ? peekPos() : tuckedPos(spot)), 200);
  };
  // (flush with the side it's tucked into, not out by the margin: the pointer at the very
  // edge of the screen would be off the window, and it would tuck and peek over and over. The
  // screen's own edge, not its usable area's: that stops short of it where a hidden Dock waits,
  // and the pointer pushed to the edge left the window and tucked it, #576)
  const peekPos = () => {
    const s = window.screen;
    return [spot === "left" ? s.left : s.left + s.width - W(), outPos()[1]];
  };
  // The strip stays over the window's edge and fades as the window slides
  // in, so no slice of video flashes at the side of the screen first. Once
  // out, the window is free and stays where it is.
  const slideOut = (duration = 280) => {
    root.removeAttribute("zia-nudged");
    root.setAttribute("zia-emerging", "");
    glide(...outPos(), duration, release);
  };
  const release = () => {
    state = "free";
    spot = null;
    root.removeAttribute("zia-tucked");
    root.removeAttribute("zia-nudged");
    root.removeAttribute("zia-peeking");
    root.removeAttribute("zia-emerging");
    updateButton();
  };

  // The picker: the screen's two sides, one facing another screen greyed out. It opens from a right-click on the
  // tuck button (it had a chevron of its own beside it)
  const picker = make("div", "zia-pip-picker", document.body);
  const pickerTitle = make("div", "zia-pip-picker-title", picker);
  pickerTitle.textContent = "Tuck into…";
  const pickerMap = make("div", "zia-pip-picker-map", picker);
  const spotButtons = {};
  for (const name of SPOTS) {
    const button = make("button", "zia-pip-spot", pickerMap);
    button.dataset.spot = name;
    button.style.setProperty("--zia-spot-turn", `${TURN[name] + 180}deg`);
    button.title = name;
    spotButtons[name] = button;
  }
  const pickerRow = make("label", "zia-pip-picker-row", picker);
  const makeDefault = document.createElementNS(HTML, "input");
  makeDefault.type = "checkbox";
  pickerRow.append(makeDefault, document.createTextNode("Make this the default"));
  const closePicker = () => root.removeAttribute("zia-picking");
  const openPicker = () => {
    const open = openSides();
    const current = (() => {
      try {
        return Services.prefs.getStringPref(SPOT_PREF, "nearest");
      } catch (err) {
        return "nearest";
      }
    })();
    for (const [name, button] of Object.entries(spotButtons)) {
      button.disabled = !spotOpen(name, open);
      button.toggleAttribute("zia-default", name === current);
    }
    makeDefault.checked = false;
    root.setAttribute("zia-picking", "");
  };
  for (const eventName of ["click", "mousedown", "mouseup", "dblclick"]) {
    picker.addEventListener(eventName, (event) => event.stopPropagation());
  }
  pickerMap.addEventListener("click", (event) => {
    const button = event.target.closest(".zia-pip-spot");
    if (!button || button.disabled) {
      return;
    }
    if (makeDefault.checked) {
      try {
        Services.prefs.setStringPref(SPOT_PREF, button.dataset.spot);
      } catch (err) {
        console.debug("[Zia] picture-in-picture: default spot", err);
      }
    }
    if (state === "free") {
      tuck(button.dataset.spot);
    }
    closePicker();
  });
  tuckButton.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (root.hasAttribute("zia-picking")) {
      closePicker();
    } else {
      openPicker();
    }
  });
  document.addEventListener("mousedown", (event) => {
    if (!picker.contains(event.target) && event.target !== tuckButton) {
      closePicker();
    }
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closePicker();
    }
  });

  tuckButton.addEventListener("click", (event) => {
    event.stopPropagation();
    if (state === "free") {
      tuck(defaultSpot());
    }
  });
  // Right-click anywhere else on the player tucks it into the default spot, or brings it
  // back out (the tuck button's own right-click picks a spot)
  document.addEventListener("contextmenu", (event) => {
    if (!canTuck() || event.target === tuckButton || picker.contains(event.target)) {
      return;
    }
    event.preventDefault();
    if (state === "free") {
      tuck(defaultSpot());
    } else {
      slideOut();
    }
  });
  updateButton();

  // Dragging the tucked strip
  const PULL_OUT = 4;
  let dragFrom = null;
  let dragMode = null; // null until the pointer has moved: "along" or "out"
  let settleUntil = 0; // just after a drag, the window may still be arriving
  const restartDrag = (event) => {
    dragFrom = { x: event.screenX, y: event.screenY, windowX: window.screenX, windowY: window.screenY };
  };
  const moveAlong = (event) => {
    const b = screenBox();
    const [x] = tuckedPos(spot);
    const y = clamp(dragFrom.windowY + event.screenY - dragFrom.y, b.top, b.bottom - H());
    window.moveTo(x, y);
    lastX = x;
    lastY = y;
  };
  // Pulling out follows the pointer, never back past the tucked position.
  // Once it's fully on the screen and the pointer keeps going, it's out:
  // the same drag carries on moving it freely, with no letting go first.
  const FREE_AFTER = 12;
  const moveOut = (event) => {
    const b = screenBox();
    const dx = event.screenX - dragFrom.x;
    const dy = event.screenY - dragFrom.y;
    const [tx] = tuckedPos(spot);
    const [ox] = outPos();
    const raw = dragFrom.windowX + dx;
    if ((ox - tx) * (raw - ox) > 0 && Math.abs(raw - ox) > FREE_AFTER) {
      veil(0);
      release();
      dragMode = "free";
      root.setAttribute("zia-dragging", "free");
      dragFrom = { x: event.screenX, y: event.screenY, windowX: window.screenX, windowY: window.screenY };
      moveFree(event);
      return;
    }
    const x = clamp(raw, Math.min(tx, ox), Math.max(tx, ox));
    const y = clamp(dragFrom.windowY + dy, b.top, b.bottom - H());
    veil(1 - Math.max((x - tx) / (ox - tx || 1), 0));
    window.moveTo(Math.round(x), Math.round(y));
    lastX = Math.round(x);
    lastY = Math.round(y);
  };

  // Out and still held: the window follows the pointer anywhere, as if it
  // were being dragged by its video, and can be tucked away again the same
  // way (past a side or flicked at one when let go)
  const moveFree = (event) => {
    const x = Math.round(dragFrom.windowX + event.screenX - dragFrom.x);
    const y = Math.round(dragFrom.windowY + event.screenY - dragFrom.y);
    window.moveTo(x, y);
    lastX = x;
    lastY = y;
    const now = Date.now();
    if (now - movedAt > 300) {
      trail = [];
    }
    movedAt = now;
    trail.push([now, x, y]);
    if (trail.length > 20) {
      trail.shift();
    }
    const past = pastSide();
    root.toggleAttribute("zia-leaving", past > 0);
    veil(past);
  };

  // A peek waits for the pointer to stay on the strip a moment, and ends only once it's
  // been off the window a moment: brushing past the strip, or slipping off the window for
  // an instant, slid it out and back over and over (#576)
  const PEEK_DELAY_MS = 250;
  const UNPEEK_DELAY_MS = 400;
  let peekTimer = 0;
  const peekSoon = (out) => {
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => peek(out), out ? PEEK_DELAY_MS : UNPEEK_DELAY_MS);
  };
  sliver.addEventListener("mouseenter", () => {
    // (not for the pointer two fingers have borrowed, below)
    if (!pointerHome) {
      pref("zia.pip.tuck-peek", false) ? peekSoon(true) : nudge(true);
    }
  });
  sliver.addEventListener("mouseleave", () => {
    if (!root.hasAttribute("zia-peeking")) {
      clearTimeout(peekTimer);
    }
    if (!dragFrom && !root.hasAttribute("zia-peeking")) {
      nudge(false);
    }
  });
  // (a peek ends as the pointer leaves the window, not the strip: the strip moves off
  // from under it as the window comes out)
  window.addEventListener("mouseout", (event) => {
    if (!event.relatedTarget) {
      if (root.hasAttribute("zia-peeking")) {
        peekSoon(false);
      } else {
        clearTimeout(peekTimer);
      }
    }
  });
  window.addEventListener("mouseover", (event) => {
    if (!event.relatedTarget && root.hasAttribute("zia-peeking")) {
      clearTimeout(peekTimer);
    }
  });

  // The controls fade once the pointer has rested a moment over a playing video, the
  // pointer with them (Firefox keeps them up for as long as it's over the window), and
  // any move brings them back. Not while it's on a control, or a menu or the spot picker
  // is open; a paused video keeps them (zia-pip.css) (#576)
  const IDLE_MS = 1500;
  let idleTimer = 0;
  const busy = () =>
    !!document.querySelector("#controls :is(.control-item, .zia-pip-pill, input):hover") ||
    root.hasAttribute("zia-picking") ||
    !!document.querySelector("#controls :is([aria-expanded='true'], :focus-visible)");
  const rest = () => {
    if (busy()) {
      idleTimer = setTimeout(rest, IDLE_MS);
      return;
    }
    root.setAttribute("zia-pip-idle", "");
  };
  const wake = () => {
    root.removeAttribute("zia-pip-idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(rest, IDLE_MS);
  };
  for (const type of ["mousemove", "mousedown", "wheel", "keydown"]) {
    window.addEventListener(type, wake, true);
  }
  window.addEventListener("mouseout", (event) => !event.relatedTarget && clearTimeout(idleTimer));
  sliver.addEventListener("pointerdown", (event) => {
    if (state !== "tucked" || event.button !== 0) {
      return;
    }
    glideId++;
    animating = false;
    restartDrag(event);
    dragMode = null;
    sliver.setPointerCapture(event.pointerId);
  });
  // The drag, on to where the pointer is now (or two fingers would have taken it, below)
  const dragTo = (event) => {
    if (!dragFrom) {
      return;
    }
    if (!dragMode) {
      const dx = event.screenX - dragFrom.x;
      const dy = event.screenY - dragFrom.y;
      const length = Math.hypot(dx, dy);
      if (length < PULL_OUT) {
        return;
      }
      dragMode = (spot === "left" ? dx : -dx) / length > 0.75 ? "out" : "along";
      root.setAttribute("zia-dragging", dragMode);
      root.removeAttribute("zia-nudged");
      // Start from where the window is now, nudge and all
      restartDrag(event);
      return;
    }
    if (dragMode === "free") {
      moveFree(event);
    } else if (dragMode === "out") {
      moveOut(event);
    } else {
      moveAlong(event);
    }
  };
  sliver.addEventListener("pointermove", (event) => {
    if (!wheelAt) {
      dragTo(event);
    }
  });
  const finishDrag = (fingers = false) => {
    const mode = dragMode;
    dragFrom = null;
    settleUntil = Date.now() + 300;
    dragMode = null;
    root.removeAttribute("zia-dragging");
    if (mode === "free") {
      // Let go: tucked if it was taken past a side or flicked at one,
      // otherwise it stays where it was dropped
      const name = thrownTo(fingers);
      trail = [];
      if (name) {
        veil(1);
        tuck(name, !fingers);
      } else {
        veil(0);
      }
      setTimeout(() => root.removeAttribute("zia-leaving"), 120);
    } else if (mode === "out") {
      // Pulled out: it stays out, sliding the rest of the way onto the screen
      slideOut(200);
    } else if (mode === "along") {
      if (!sliver.matches(":hover")) {
        nudge(false);
      }
    }
  };
  const endDrag = (event) => {
    if (!dragFrom || wheelAt) {
      return;
    }
    const clicked = !dragMode && event.type === "pointerup";
    if (sliver.hasPointerCapture?.(event.pointerId)) {
      sliver.releasePointerCapture(event.pointerId);
    }
    finishDrag();
    if (clicked && state === "tucked") {
      slideOut();
    }
  };
  sliver.addEventListener("pointerup", endDrag);
  sliver.addEventListener("pointercancel", endDrag);

  // Two fingers on a trackpad move the window, as in Arc and Dia: it goes with them, and
  // further than they do, no click needed, and floats on a little as they lift. They drag it as the pointer does the
  // strip, so all of that holds: taken far enough past a side, or flicked at one, it tucks, and
  // tucked it comes out or goes along the side. A mouse's wheel, which counts in lines, does
  // nothing.
  const TWO_FINGER_PREF = "zia.pip.two-finger-drag";
  const WHEEL_GAIN = 1.75; // px moved for each the fingers scroll (at 1, a screen took several swipes)
  const WHEEL_END_MS = 200; // this long without a scroll, it's over
  const WHEEL_HELD_MS = 700; // or this long, with the fingers known to be resting there
  const WHEEL_SLACK = 12; // a brush over the strip doesn't pull it out
  const COAST_MS = 420; // floating on takes this long
  const COAST_REACH = 120; // and goes this many px at most
  let wheelAt = null; // where a pointer would be, had it dragged as far as the fingers have
  let wheelSpent = false; // done with (it tucked, or a click stopped it), its scroll still coming
  let wheelTucks = false;
  let wheelTimer = 0;
  let wheelWatch = 0;

  // What only macOS can say or do, or null elsewhere. Only ever asked: a callback from macOS
  // into a script crashes Firefox.
  const mac = (() => {
    if (Services.appinfo.OS !== "Darwin") {
      return null;
    }
    try {
      const { ctypes } = ChromeUtils.importESModule("resource://gre/modules/ctypes.sys.mjs");
      const ABI = ctypes.default_abi;
      const { voidptr_t: ref, int32_t: int, uint32_t: uint, uint64_t: ulong, double, void_t } = ctypes;
      const cf = ctypes.open("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation");
      const cg = ctypes.open("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics");
      const objc = ctypes.open("/usr/lib/libobjc.A.dylib");

      const makeString = cf.declare("CFStringCreateWithCString", ABI, ref, ref, ctypes.char.ptr, uint);
      const string = (text) => makeString(null, text, 0x08000100); // UTF-8
      const free = cf.declare("CFRelease", ABI, void_t, ref);
      const yes = cf.declare("kCFBooleanTrue", ref);
      const no = cf.declare("kCFBooleanFalse", ref);

      const readPref = cf.declare("CFPreferencesGetAppBooleanValue", ABI, ctypes.uint8_t, ref, ref, ctypes.uint8_t.ptr);
      const known = ctypes.uint8_t(0);
      const on = readPref(string("com.apple.swipescrolldirection"), string("kCFPreferencesCurrentApplication"), known.address());

      const CGPoint = new ctypes.StructType("CGPoint", [{ x: double }, { y: double }]);
      const makeEvent = cg.declare("CGEventCreate", ABI, ref, ref);
      const eventPoint = cg.declare("CGEventGetLocation", ABI, CGPoint, ref);
      const warp = cg.declare("CGWarpMouseCursorPosition", ABI, int, CGPoint);
      const associate = cg.declare("CGAssociateMouseAndMouseCursorPosition", ABI, int, uint);
      const hide = cg.declare("CGDisplayHideCursor", ABI, int, uint);
      const show = cg.declare("CGDisplayShowCursor", ABI, int, uint);
      // (an app that isn't in front can't hide the pointer without this)
      const connection = cg.declare("CGSMainConnectionID", ABI, int)();
      const setProperty = cg.declare("CGSSetConnectionProperty", ABI, int, int, int, ref, ref);
      const inBackground = string("SetsCursorInBackground");

      const selector = objc.declare("sel_registerName", ABI, ref, ctypes.char.ptr);
      const sendRef = objc.declare("objc_msgSend", ABI, ref, ref, ref);
      const sendLong = objc.declare("objc_msgSend", ABI, ulong, ref, ref);
      const app = sendRef(objc.declare("objc_getClass", ABI, ref, ctypes.char.ptr)("NSApplication"), selector("sharedApplication"));
      const [currentEvent, type, phase, momentumPhase] = ["currentEvent", "type", "phase", "momentumPhase"].map((name) => selector(name));
      const SCROLL = 22;

      let hidden = false;
      return {
        // With "natural scrolling" off, a scroll runs against the fingers. Firefox doesn't say
        // which it is.
        natural: !known.value || !!on,
        // The scroll being handled: { phase, momentum }, or null if it isn't one. (Asked of any
        // other kind of event, its phase would crash.)
        scroll() {
          const event = sendRef(app, currentEvent);
          if (event.isNull() || Number(sendLong(event, type)) !== SCROLL) {
            return null;
          }
          return { phase: Number(sendLong(event, phase)), momentum: Number(sendLong(event, momentumPhase)) };
        },
        pointer() {
          const event = makeEvent(null);
          const { x, y } = eventPoint(event);
          free(event);
          return [x, y];
        },
        putPointer(x, y) {
          warp(CGPoint(x, y));
          // (or the trackpad goes unheard for a quarter of a second after)
          associate(1);
        },
        hidePointer(off) {
          if (off === hidden) {
            return;
          }
          hidden = off;
          if (off) {
            setProperty(connection, connection, inBackground, yes);
            hide(0);
          } else {
            show(0);
            setProperty(connection, connection, inBackground, no);
          }
        },
      };
    } catch (err) {
      console.debug("[Zia] picture-in-picture: two fingers", err);
      return null;
    }
  })();

  // macOS sends a scroll to whatever's under the pointer, so none comes once the window has
  // moved out from under it. As that's about to happen the pointer is borrowed: hidden, and
  // put over the middle of the window. It's back where it was, and showing, once the fingers
  // are done, or as soon as the mouse is moved.
  const POINTER_EDGE = 40; // this close to the window's edge is about to happen
  const POINTER_AFTER_MS = 400; // done for this long (another swipe may follow)
  let pointerHome = null; // where it was
  let pointerAt = null; // where it's been put
  let pointerUntil = 0;
  let pointerWatch = 0;
  const returnPointer = (dx = 0, dy = 0) => {
    if (!pointerHome) {
      return;
    }
    clearInterval(pointerWatch);
    const [x, y] = pointerHome;
    pointerHome = null;
    try {
      mac.putPointer(x + dx, y + dy);
    } finally {
      mac.hidePointer(false);
    }
  };
  const borrowPointer = (x, y) => {
    if (!mac) {
      return;
    }
    if (!pointerHome) {
      pointerHome = mac.pointer();
      mac.hidePointer(true);
      pointerWatch = setInterval(() => {
        const [px, py] = mac.pointer();
        const [dx, dy] = [px - pointerAt[0], py - pointerAt[1]];
        if (Math.hypot(dx, dy) > 3) {
          returnPointer(dx, dy);
        } else if (Date.now() > pointerUntil) {
          returnPointer();
        }
      }, 30);
    }
    mac.putPointer(x, y);
    pointerAt = mac.pointer();
  };
  // (over it all the way to `toX`, `toY`, if that's where it's about to float)
  const keepPointerOver = (toX = lastX, toY = lastY) => {
    if (!mac) {
      return;
    }
    const s = window.screen;
    const left = Math.max(lastX, toX, s.left);
    const top = Math.max(lastY, toY, s.top);
    const right = Math.min(lastX, toX, s.left + s.width - W()) + W();
    const bottom = Math.min(lastY, toY, s.top + s.height - H()) + H();
    const edgeX = Math.min(POINTER_EDGE, (right - left) / 4);
    const edgeY = Math.min(POINTER_EDGE, (bottom - top) / 4);
    const [x, y] = pointerHome ? pointerAt : mac.pointer();
    if (x < left + edgeX || x > right - edgeX || y < top + edgeY || y > bottom - edgeY) {
      borrowPointer((left + right) / 2, (top + bottom) / 2);
    }
  };
  window.addEventListener("unload", () => {
    clearInterval(wheelWatch);
    returnPointer();
  });

  // Held at the top and bottom, and at the sides if it can't be tucked, or a flick would lose
  // it off the screen; not where another screen is beyond, which it crosses to
  const holdOnScreen = () => {
    const b = screenBox();
    const open = openSides();
    const x = dragFrom.windowX + wheelAt.screenX - dragFrom.x;
    const y = dragFrom.windowY + wheelAt.screenY - dragFrom.y;
    const left = open.left && !wheelTucks ? b.left : -Infinity;
    const right = open.right && !wheelTucks ? b.right - W() : Infinity;
    wheelAt.screenX += clamp(x, left, right) - x;
    wheelAt.screenY += clamp(y, open.top ? b.top : -Infinity, open.bottom ? b.bottom - H() : Infinity) - y;
  };
  // How far it floats on once the fingers lift: it starts at the speed they were going (a
  // glide sets off at three times its average) and eases to a stop. Nowhere if they'd come to
  // rest first. Never more than half the window, so the pointer can stay over it.
  let coastId = 0;
  const coast = () => {
    const last = trail.at(-1);
    const first = last && trail.find(([time]) => last[0] - time <= 80);
    if (!last || first === last || Date.now() - last[0] > 60 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return [0, 0];
    }
    const share = COAST_MS / 3 / Math.max(last[0] - first[0], 16);
    const dx = (last[1] - first[1]) * share;
    const dy = (last[2] - first[2]) * share;
    const scale = Math.min(1, Math.min(COAST_REACH, W() / 2, H() / 2) / (Math.hypot(dx, dy) || 1));
    return [Math.round(dx * scale), Math.round(dy * scale)];
  };
  const dropWheel = () => {
    clearInterval(wheelWatch);
    const [dx, dy] = coast();
    // Not tucked by where it was going unless it was still going there, or if it was pulled
    // out of the other side
    if (!wheelTucks || Date.now() - (trail.at(-1)?.[0] ?? 0) > 100) {
      trail = [];
    }
    finishDrag(true);
    wheelAt = null;
    if (state !== "free") {
      return;
    }
    // Floating on, but not off the screen; and back onto it, if it's past a side but not far
    // enough to tuck
    const b = screenBox();
    const open = openSides();
    const x = clamp(lastX + dx, open.left ? b.left : -Infinity, open.right ? b.right - W() : Infinity);
    const y = clamp(lastY + dy, open.top ? b.top : -Infinity, open.bottom ? b.bottom - H() : Infinity);
    if (x !== lastX || y !== lastY) {
      const floats = dx || dy;
      if (floats) {
        keepPointerOver(x, y);
      }
      glide(x, y, floats ? COAST_MS : 160, null, false, [lastX, lastY]);
      coastId = floats ? glideId : 0;
    }
    updateButton();
  };
  const endWheel = () => {
    clearTimeout(wheelTimer);
    wheelSpent = false;
    if (wheelAt) {
      dropWheel();
    }
  };
  const waitForMore = (ms) => {
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(endWheel, ms);
    pointerUntil = Date.now() + ms + POINTER_AFTER_MS;
  };
  // Done, with the rest of the scroll (its momentum, or the fingers still going) kept from
  // whatever is under the pointer
  const spendWheel = () => {
    dropWheel();
    wheelSpent = true;
    waitForMore(WHEEL_END_MS);
    if (state === "tucked") {
      const b = screenBox();
      // (over the strip, or where the window will be if it's on its way out)
      const inside = root.hasAttribute("zia-emerging") ? MARGIN + 10 : 4;
      borrowPointer(spot === "left" ? b.left + inside : b.right - inside, lastY + H() / 2);
    }
  };
  const ENDED = 8 | 16; // lifted, or called off
  const startWheel = () => {
    // (caught as it floats, it carries on from there)
    [lastX, lastY] = animating ? glideAt : [window.screenX, window.screenY];
    glideId++;
    animating = false;
    // (peeking, or on its way out: it's all but out already)
    if (root.hasAttribute("zia-peeking") || root.hasAttribute("zia-emerging")) {
      clearTimeout(peekTimer);
      release();
    }
    // Pulled out of one side, a flick stops at the far one rather than tucking there
    wheelTucks = state === "free" && canTuck();
    wheelAt = { screenX: 0, screenY: 0 };
    restartDrag(wheelAt);
    dragFrom.windowX = lastX;
    dragFrom.windowY = lastY;
    dragMode = state === "free" ? "free" : null;
    trail = [];
    // Fingers lifted from rest send nothing here, but macOS has it as its latest event
    clearInterval(wheelWatch);
    if (mac) {
      wheelWatch = setInterval(() => {
        if (mac.scroll()?.phase & ENDED) {
          spendWheel();
        }
      }, 16);
    }
  };
  window.addEventListener(
    "wheel",
    (event) => {
      // (a pinch arrives as a wheel with Ctrl)
      if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || event.ctrlKey || document.fullscreenElement) {
        return;
      }
      const scroll = mac?.scroll();
      const BEGAN = 1;
      if (scroll && scroll.phase & BEGAN) {
        endWheel();
      }
      if (!wheelAt && !wheelSpent) {
        if (
          dragFrom ||
          scroll?.momentum ||
          !pref(TWO_FINGER_PREF, true) ||
          event.target.closest?.("#settings, .zia-pip-picker")
        ) {
          return;
        }
        startWheel();
      }
      event.preventDefault();
      // Momentum: the fingers have lifted. It floats on by itself, not by macOS's momentum,
      // which would take it much further
      if (scroll?.momentum || scroll?.phase & ENDED) {
        if (wheelAt) {
          spendWheel();
        }
        waitForMore(WHEEL_END_MS);
        return;
      }
      waitForMore(scroll?.phase && !wheelSpent ? WHEEL_HELD_MS : WHEEL_END_MS);
      if (wheelSpent) {
        return;
      }
      const way = (!mac || mac.natural ? -1 : 1) * WHEEL_GAIN;
      wheelAt.screenX += way * event.deltaX;
      wheelAt.screenY += way * event.deltaY;
      if (dragMode === "free") {
        holdOnScreen();
      } else if (!dragMode && Math.hypot(wheelAt.screenX, wheelAt.screenY) < WHEEL_SLACK) {
        return;
      }
      dragTo(wheelAt);
      if (dragMode === "free" && wheelTucks && pastSide() >= 1) {
        spendWheel();
      } else {
        keepPointerOver();
      }
    },
    { capture: true, passive: false }
  );
  // A press stops it, as it does a page's scroll
  window.addEventListener(
    "pointerdown",
    () => {
      if (wheelAt) {
        spendWheel();
      }
      if (animating && glideId === coastId) {
        glideId++;
        animating = false;
        [lastX, lastY] = glideAt;
      }
      returnPointer();
    },
    true
  );

  // A playlist moving on to its next video (or a video changing shape) has
  // Firefox fit the window to it again. Tucked, the window's middle is off
  // the screen, so Firefox took it for lost and put it back on screen at
  // its default size, and that move counted as dragging it out. Tucked, it
  // keeps its height, takes the new video's shape and stays tucked.
  const fitToVideo = window.resizeToVideo;
  if (typeof fitToVideo === "function") {
    window.resizeToVideo = function (rect) {
      if (state !== "tucked" || !spot || document.fullscreenElement || !(rect?.width > 0 && rect?.height > 0)) {
        return fitToVideo.apply(this, arguments);
      }
      const height = H();
      const width = Math.max(136, Math.round((height * rect.width) / rect.height));
      glideId++;
      animating = false;
      settleUntil = Date.now() + 800;
      window.resizeTo(width, height);
      const retuck = () => {
        if (state !== "tucked" || !spot) {
          return;
        }
        const [x, y] = tuckedPos(spot, root.hasAttribute("zia-nudged") ? NUDGE : 0);
        window.moveTo(x, y);
        lastX = x;
        lastY = y;
      };
      // (again once the new size has taken: a right tuck goes by it)
      retuck();
      requestAnimationFrame(retuck);
      setTimeout(retuck, 120);
      return undefined;
    };
  }

  // Opened by itself, it comes in from the nearer side of the screen, clearing as it does (or
  // only clears, with another screen at both). zia.uc.js has kept it out of sight till now, and
  // noted where it goes.
  const comeIn = () => {
    const home = window.__ziaPipHome;
    delete window.__ziaPipHome;
    const [x, y] = home || [window.screenX, window.screenY];
    if (!openedItself || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (home) {
        window.moveTo(x, y);
        [lastX, lastY] = home;
      }
      return;
    }
    root.setAttribute("zia-arriving", "");
    setTimeout(() => root.removeAttribute("zia-arriving"), 600);
    const side = nearestSide(x);
    const s = window.screen;
    const from = side === "left" ? s.left - W() : side ? s.left + s.width : x;
    window.moveTo(from, y);
    glide(x, y, 460, null, false, [from, y]);
  };
  comeIn();

  setInterval(() => {
    if (document.fullscreenElement) {
      if (state !== "free") {
        release();
      }
      return;
    }
    // Tucking switched off: what's tucked comes back out, or it'd be left off the screen with
    // nothing to bring it back by
    if (!canTuck()) {
      closePicker();
      if (state !== "free" && !dragFrom && !root.hasAttribute("zia-emerging")) {
        clearTimeout(peekTimer);
        slideOut();
      }
      trail = [];
      veil(0);
      root.removeAttribute("zia-leaving");
      return;
    }
    // Zia is moving the window itself: gliding it, or following a drag of
    // the tucked strip. The window's position can lag a moment behind, so
    // none of that counts as the window being dragged.
    if (animating || dragFrom) {
      return;
    }
    const x = window.screenX;
    const y = window.screenY;
    const now = Date.now();
    if (state === "tucked" && (now < settleUntil || (Math.abs(x - lastX) <= 1 && Math.abs(y - lastY) <= 1))) {
      lastX = x;
      lastY = y;
      return;
    }
    // Any other move is the window being dragged.
    if (x !== lastX || y !== lastY) {
      if (now - movedAt > 300) {
        trail = [];
      }
      lastX = x;
      lastY = y;
      movedAt = now;
      trail.push([now, x, y]);
      if (trail.length > 20) {
        trail.shift();
      }
      if (state !== "free") {
        release();
      }
      const past = pastSide();
      root.toggleAttribute("zia-leaving", past > 0);
      veil(past);
      updateButton();
      return;
    }
    // Just let go after a drag (never where Firefox first puts it): tuck if
    // it was thrown at a side.
    const sinceMove = now - movedAt;
    if (state === "free" && trail.length && sinceMove > 200) {
      const name = thrownTo();
      trail = [];
      if (name) {
        veil(1);
        tuck(name);
      } else {
        veil(0);
      }
      // Tucked, the strip's own frosting takes over; otherwise it clears
      setTimeout(() => root.removeAttribute("zia-leaving"), 120);
    }
  }, 40);
})();
