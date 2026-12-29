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

  // Zia's own top bar: "Back to Tab", the site, the tuck button, "Minimise"
  // and "Close".
  // Firefox's corner buttons fight any restyling, so they're hidden and
  // ours press them.
  const topBar = make("div", "zia-pip-top", controls);
  const back = make("button", "zia-pip-pill zia-pip-back control-item", topBar);
  back.textContent = "Back to Tab";
  const host = make("div", "zia-pip-host control-item", topBar);
  let sourceBrowser = null;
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
  } catch (err) {
    console.debug("[Zia] picture-in-picture: site name", err);
  }
  const end = make("div", "zia-pip-end", topBar);
  const tuckButton = make("button", "zia-pip-pill zia-pip-tuck-button control-item", end);
  // Minimise puts picture-in-picture away and leaves the video playing in
  // its tab: Zen's own minimize button, which closes without the pause
  // Close does first
  const minimiseButton = make("button", "zia-pip-pill zia-pip-minimise control-item", end);
  minimiseButton.textContent = "Minimise";
  const closeButton = make("button", "zia-pip-pill zia-pip-close control-item", end);
  closeButton.textContent = "Close";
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

  // Sound and time, bottom left: Firefox's own mute button, volume line and
  // time, gathered into one group while Dia's look is on (and put back
  // where they were when it's off). Firefox only shows mute and volume
  // behind a pref; they work either way, so Zia shows them itself.
  const sound = make("div", "zia-pip-sound", controls);
  const soundParts = ["audio", "audio-scrubber", "timestamp"]
    .map((id) => document.getElementById(id))
    .filter(Boolean)
    .map((el) => ({ el, parent: el.parentNode, next: el.nextSibling, wasHidden: el.hidden }));
  const placeSound = (dia) => {
    for (const part of soundParts) {
      if (dia) {
        if (part.el.id !== "timestamp") {
          part.el.hidden = false;
        }
        sound.appendChild(part.el);
      } else if (part.el.parentNode === sound) {
        part.parent.insertBefore(part.el, part.next?.parentNode === part.parent ? part.next : null);
        if (part.el.id !== "timestamp") {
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
  const showCaptionsState = () => root.toggleAttribute("zia-cc-on", !!ccToggle?.checked);
  ccToggle?.addEventListener("change", showCaptionsState);
  showCaptionsState();

  const applyPrefs = () => {
    root.toggleAttribute("zia-dia", pref("zia.pip.dia-style", true));
    placeSound(root.hasAttribute("zia-dia"));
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
    const open = openSides();
    const off = offSides();
    return Math.max(0, ...SPOTS.filter((side) => open[side]).map((side) => off[side])) / TUCK_OFF;
  };

  // Where the window was let go: far enough past a side, or flicked at one
  const thrownTo = () => {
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
    if (open.left && (off.left >= TUCK_OFF || (vx < -FLING_SPEED && x - b.left < FLING_REACH))) {
      return "left";
    }
    if (open.right && (off.right >= TUCK_OFF || (vx > FLING_SPEED && b.right - (x + W()) < FLING_REACH))) {
      return "right";
    }
    return null;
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
    const b = screenBox();
    const nearest = window.screenX + W() / 2 < (b.left + b.right) / 2 ? ["left", "right"] : ["right", "left"];
    return nearest.find((name) => open[name]) || null;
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
  const glide = (x, y, duration = 280, done = null, spring = false) => {
    animating = true;
    const id = ++glideId;
    const fromX = window.screenX;
    const fromY = window.screenY;
    const start = performance.now();
    const step = (now) => {
      if (id !== glideId) {
        return;
      }
      const t = Math.min(1, (now - start) / duration);
      const eased = spring ? 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2) : 1 - Math.pow(1 - t, 3);
      window.moveTo(Math.round(fromX + (x - fromX) * eased), Math.round(fromY + (y - fromY) * eased));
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
  const tuck = (name) => {
    if (!name) {
      return;
    }
    state = "tucked";
    setSpot(name);
    root.removeAttribute("zia-nudged");
    root.removeAttribute("zia-peeking");
    root.removeAttribute("zia-emerging");
    closePicker();
    updateButton();
    glide(...tuckedPos(name), 360, null, true);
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
    if (!pref("zia.pip.tuck", true) || event.target === tuckButton || picker.contains(event.target)) {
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
  sliver.addEventListener("mouseenter", () => (pref("zia.pip.tuck-peek", false) ? peekSoon(true) : nudge(true)));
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
  const finishDrag = () => {
    const mode = dragMode;
    dragFrom = null;
    settleUntil = Date.now() + 300;
    dragMode = null;
    root.removeAttribute("zia-dragging");
    if (mode === "free") {
      // Let go: tucked if it was taken past a side or flicked at one,
      // otherwise it stays where it was dropped
      const name = thrownTo();
      trail = [];
      if (name) {
        veil(1);
        tuck(name);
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

  // Two fingers on a trackpad move the window, as in Arc and Dia: it goes with them, no
  // click needed, and a flick carries it on. They drag it as the pointer does the strip, so
  // all of that holds: taken far enough past a side it tucks, tucked it comes out or goes
  // along the side. A mouse's wheel, which counts in lines, does nothing.
  // A scroll reaches a window only while the pointer's over it, and this one moves out from
  // under the pointer: from there it carries on by itself, at the speed it had, slowing down
  // as a scroll does. (Taking the pointer along with it kept the scroll coming, but it isn't
  // where you left it then. And macOS's own events can't be listened to: a callback from
  // there into a script crashes Firefox.)
  const TWO_FINGER_PREF = "zia.pip.two-finger-drag";
  const WHEEL_END_MS = 200; // this long without a scroll, it's over
  const WHEEL_SLACK = 12; // a brush over the strip doesn't pull it out
  const COAST_MS = 325; // how fast it slows: to a third of its speed in this long
  const COAST_MAX = 4; // px per ms
  const COAST_STOP = 0.04;
  let wheelAt = null; // where a pointer would be, had it dragged as far as the fingers have
  let wheelSpent = false; // done with (it tucked, or a click stopped it), its momentum still coming
  let wheelTucks = false;
  let wheelTimer = 0;
  let wheelTrail = []; // [time, x, y] of the last few scrolls
  let coastId = 0;

  // With "natural scrolling" off, a scroll runs against the fingers. Firefox doesn't say
  // which it is, so macOS is asked.
  const naturalScroll = (() => {
    if (Services.appinfo.OS !== "Darwin") {
      return true;
    }
    let cf = null;
    try {
      const { ctypes } = ChromeUtils.importESModule("resource://gre/modules/ctypes.sys.mjs");
      cf = ctypes.open("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation");
      const ref = ctypes.voidptr_t;
      const string = cf.declare("CFStringCreateWithCString", ctypes.default_abi, ref, ref, ctypes.char.ptr, ctypes.uint32_t);
      const read = cf.declare("CFPreferencesGetAppBooleanValue", ctypes.default_abi, ctypes.uint8_t, ref, ref, ctypes.uint8_t.ptr);
      const free = cf.declare("CFRelease", ctypes.default_abi, ctypes.void_t, ref);
      const UTF8 = 0x08000100;
      const key = string(null, "com.apple.swipescrolldirection", UTF8);
      const app = string(null, "kCFPreferencesCurrentApplication", UTF8);
      const known = ctypes.uint8_t(0);
      const on = read(key, app, known.address());
      free(key);
      free(app);
      return !known.value || !!on;
    } catch (err) {
      console.debug("[Zia] picture-in-picture: scroll direction", err);
      return true;
    } finally {
      cf?.close();
    }
  })();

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
  const dropWheel = () => {
    coastId++;
    // (by how far past a side it is alone: the momentum has had its say)
    trail = [];
    finishDrag();
    wheelAt = null;
    if (state !== "free") {
      return;
    }
    // Not far enough past a side to tuck: back onto the screen
    const b = screenBox();
    const open = openSides();
    const x = clamp(window.screenX, open.left ? b.left : -Infinity, open.right ? b.right - W() : Infinity);
    const y = clamp(window.screenY, open.top ? b.top : -Infinity, open.bottom ? b.bottom - H() : Infinity);
    if (x !== window.screenX || y !== window.screenY) {
      glide(x, y, 220);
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
  const waitForMore = () => {
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(endWheel, WHEEL_END_MS);
  };
  const spendWheel = () => {
    dropWheel();
    wheelSpent = true;
    waitForMore();
  };
  const startWheel = () => {
    glideId++;
    animating = false;
    // (peeking, or on its way out: it's all but out already)
    if (root.hasAttribute("zia-peeking") || root.hasAttribute("zia-emerging")) {
      clearTimeout(peekTimer);
      release();
    }
    // Pulled out of one side, a flick stops at the far one rather than tucking there
    wheelTucks = state === "free" && pref("zia.pip.tuck", true);
    wheelAt = { screenX: 0, screenY: 0 };
    wheelTrail = [];
    restartDrag(wheelAt);
    dragMode = state === "free" ? "free" : null;
    trail = [];
  };
  const moveByFingers = (dx, dy) => {
    wheelAt.screenX += dx;
    wheelAt.screenY += dy;
    if (dragMode === "free") {
      holdOnScreen();
    } else if (!dragMode && Math.hypot(wheelAt.screenX, wheelAt.screenY) < WHEEL_SLACK) {
      return;
    }
    dragTo(wheelAt);
    if (dragMode === "free" && wheelTucks && pastSide() >= 1) {
      spendWheel();
    }
  };
  const coast = () => {
    const last = wheelTrail.at(-1);
    const recent = wheelTrail.filter(([time]) => last[0] - time <= 80);
    // (the first of them says when the rest began; on its own, it's a frame's worth)
    const counted = recent.length > 1 ? recent.slice(1) : recent;
    const time = recent.length > 1 ? Math.max(last[0] - recent[0][0], 1) : 16;
    let vx = counted.reduce((sum, [, x]) => sum + x, 0) / time;
    let vy = counted.reduce((sum, [, , y]) => sum + y, 0) / time;
    const over = Math.hypot(vx, vy) / COAST_MAX;
    if (over > 1) {
      vx /= over;
      vy /= over;
    }
    clearTimeout(wheelTimer);
    const id = ++coastId;
    let then = performance.now();
    const step = (now) => {
      if (id !== coastId) {
        return;
      }
      const passed = clamp(now - then, 0, 50);
      then = now;
      const slowed = Math.exp(-passed / COAST_MS);
      const far = COAST_MS * (1 - slowed);
      const [x, y] = [vx * far, vy * far];
      vx *= slowed;
      vy *= slowed;
      moveByFingers(x, y);
      if (id !== coastId) {
        return;
      }
      if (Math.hypot(vx, vy) < COAST_STOP) {
        endWheel();
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  };
  window.addEventListener(
    "wheel",
    (event) => {
      // (a pinch arrives as a wheel with Ctrl)
      if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || event.ctrlKey || document.fullscreenElement) {
        return;
      }
      if (!wheelAt && !wheelSpent) {
        if (dragFrom || !pref(TWO_FINGER_PREF, true) || event.target.closest?.("#settings, .zia-pip-picker")) {
          return;
        }
        startWheel();
      }
      event.preventDefault();
      // (the fingers have it again, if it was carrying on by itself)
      coastId++;
      waitForMore();
      if (wheelSpent) {
        return;
      }
      // (read before the window moves: they're worked out from where it is as they're read)
      const { screenX: x, screenY: y } = event;
      const way = naturalScroll ? -1 : 1;
      const [dx, dy] = [way * event.deltaX, way * event.deltaY];
      wheelTrail.push([event.timeStamp, dx, dy]);
      if (wheelTrail.length > 12) {
        wheelTrail.shift();
      }
      moveByFingers(dx, dy);
      if (wheelAt && dragMode && !(x >= lastX && x < lastX + W() && y >= lastY && y < lastY + H())) {
        coast();
      }
    },
    { capture: true, passive: false }
  );
  // A press stops it, as it does a page's scroll
  window.addEventListener("pointerdown", () => wheelAt && spendWheel(), true);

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

  setInterval(() => {
    const enabled = pref("zia.pip.tuck", true);
    if (!enabled || document.fullscreenElement) {
      if (state !== "free") {
        release();
      }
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
