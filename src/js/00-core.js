// Zia: built from src/js by scripts/build.sh. Edit the parts in src/js, not this file.
(() => {
  // Every mod switched off in Sine: it still runs their scripts, with no stylesheet. (Not in a
  // new window while others have Zia until Zen restarts: 28ze-switched-off)
  if (
    Services.prefs.getBoolPref("sine.mods.disable-all", false) &&
    ![...Services.wm.getEnumerator("navigator:browser")].some((win) => win !== window && win.__ziaLoaded)
  ) {
    return;
  }
  // the script is running: takes away the stylesheet's card saying it isn't (30-script-notice)
  document.documentElement?.setAttribute("zia-js", "");
  if (window.__ziaLoaded) {
    return;
  }

  const isLittleZenWindow = () =>
    document.documentElement?.getAttribute("zen-little-window") === "true" ||
    !!window._zenStartupLittleWindow;

  // Little Zen (a small window of its own, in Zen since 1.25b) gets only the toolbar in the
  // site's colour (#640, start() in 29-start): the rest of Zia is the main window's sidebar,
  // tabs and page card, which it doesn't have (#490).
  window.__ziaLoaded = true;

  const root = document.documentElement;
  const XHTML_NS = "http://www.w3.org/1999/xhtml";

  // Errors Zia can carry on past (a pref that isn't set, a tab that's gone)
  // are logged once per place at debug level instead of vanishing: visible in
  // the Browser Console, but not noisy.
  const notedErrors = new Set();
  function noteError(where, err) {
    if (notedErrors.has(where)) {
      return;
    }
    notedErrors.add(where);
    console.debug(`[Zia] ${where}:`, err);
  }

  // a setting (or several) watched for as long as the window is open
  function watchPrefs(names, fn) {
    for (const name of [names].flat()) {
      Services.prefs.addObserver(name, fn);
    }
    window.addEventListener("unload", () => {
      for (const name of [names].flat()) {
        Services.prefs.removeObserver(name, fn);
      }
    });
  }

  // an attribute or style property set to a value, or (null) removed
  function setAttr(el, name, value) {
    if (value == null) {
      el.removeAttribute(name);
    } else {
      el.setAttribute(name, value);
    }
  }
  function setStyle(el, name, value) {
    if (value == null) {
      el.style.removeProperty(name);
    } else {
      el.style.setProperty(name, value);
    }
  }

  // Where an element was last laid out, without making Firefox lay the page out again to answer:
  // for work done many times over while something moves (a drag, a folder opening), where asking
  // afresh between changes cost a layout every time (#645, #649)
  function boundsOf(el) {
    return window.windowUtils.getBoundsWithoutFlushing(el);
  }

  function setFlag(name, on) {
    if (on === root.hasAttribute(name)) {
      return;
    }
    setAttr(root, name, on ? "true" : null);
  }

  // Address bar position (an option): at the bottom of the page instead of the
  // top. Zen's single toolbar keeps its own layout.
  function urlbarAtBottom() {
    return root.getAttribute("zia-urlbar-position") === "bottom" && root.getAttribute("zen-single-toolbar") !== "true";
  }

  // An SVG file's text, ready to parse, or null if it isn't one. Firefox's
  // own icon sources can open with build lines (#filter, #include) that
  // aren't XML, and anything that isn't an SVG at all made the parser log
  // an XML parsing error to the console.
  function svgSourceOf(text) {
    if (typeof text !== "string") {
      return null;
    }
    const body = text.replace(/^\uFEFF/, "").replace(/^(?:[ \t]*#[^\n]*\n)+/, "").trimStart();
    return /^<(?:\?xml|!--|!DOCTYPE|svg)[\s>]/i.test(body) && /<svg[\s>]/i.test(body) ? body : null;
  }

