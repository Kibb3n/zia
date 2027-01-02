// Better boosts in the page (the window's side: boosts/ZiaBoosts.sys.mjs, 28zf-better-boosts.js).
//
// Zen's boosts lay a tint over every colour as it's painted. Here a boost that recolours changes
// the site's own colours instead: each rule in its stylesheets has its colours rewritten where
// they stand, by what they're for (a background, text or a line), so which rule wins is never
// touched. Three kinds of colour are met:
// - one written out (#fff): given a number, and the rule points at it (--zqc12), so a new
//   palette is one small sheet and not every rule again;
// - a variable (var(--bg)): the variable gets a twin for each use (--bg-zb as a background,
//   --bg-zt as text, --bg-zr as a line) beside each place it's set, and the rule points there;
// - one worked out from variables (rgb(var(--c) / .5)): worked out by CSS itself, by the same
//   sums as mapColour() below (TAILS).
// Everything's put back as it was when the boost goes.

import { BoostChooser } from "chrome://sine/content/zia/actors/ZiaBoostsChooser.sys.mjs?v=1";

const ROLES = new Map([["background-color", "b"]]);
for (const name of [
  "color", "fill", "stroke", "caret-color", "text-decoration-color", "-webkit-text-fill-color",
  "-webkit-text-stroke-color", "text-emphasis-color",
]) {
  ROLES.set(name, "t");
}
for (const name of [
  "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
  "border-block-start-color", "border-block-end-color", "border-inline-start-color", "border-inline-end-color",
  "outline-color", "column-rule-color",
]) {
  ROLES.set(name, "r");
}
// where a longhand's colour is written when its shorthand has a variable in it (the longhand
// itself then reads as empty)
const SIDES = ["top", "right", "bottom", "left"];
const SHORTHANDS = { "outline-color": ["outline"], "column-rule-color": ["column-rule"], "text-decoration-color": ["text-decoration"], "background-color": ["background"] };
for (const side of SIDES) {
  SHORTHANDS[`border-${side}-color`] = ["border-color", `border-${side}`, "border"];
}
for (const axis of ["block", "inline"]) {
  for (const end of ["start", "end"]) {
    SHORTHANDS[`border-${axis}-${end}-color`] = [`border-${axis}-${end}`, `border-${axis}-color`, `border-${axis}`];
  }
}
const KEPT_WORDS = new Set([
  "", "inherit", "initial", "unset", "revert", "revert-layer", "transparent", "currentcolor", "none", "auto",
  "context-fill", "context-stroke",
]);
const COLOUR_FUNCTION = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\($/i;
const TWIN = /-z[btr]$/;
const ATTRIBUTES = { fill: ["fill", "t"], stroke: ["stroke", "t"], bgcolor: ["background-color", "b"], color: ["color", "t"] };
const PAINTED = "[style], [fill], [stroke], [bgcolor], font[color]";
const MAX_INLINE = 4000;

// ---------- colour sums (OKLab: equal steps look equal)
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklabOf(r, g, b) {
  const [R, G, B] = [r, g, b].map((c) => toLinear(c / 255));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const oklabOfHex = (hex) => oklabOf(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const clamp = (low, value, high) => Math.min(high, Math.max(low, value));
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

// A colour of the site's as the palette has it. How far it is from the site's own background
// (d) says what it is: the page, a card on it, something strong. `flip` is a light site made
// dark or a dark one light, where backgrounds stay near the page's and text near the text's,
// so white words on a photo or a button can still be read; otherwise the site's own steps are
// kept as they were. Colourful ones go to the accent (links, for text), or stay as they are by
// `keep`. Any change here goes in TAILS too.
function mapColour([l, a, b, alpha], role, pal) {
  const d = Math.abs(l - pal.base);
  const chroma = Math.hypot(a, b);
  const strong = clamp(0, (chroma - 0.05) / 0.06, 1);
  let plain;
  if (role === "b") {
    // (on a dark site, what's darker than the page is sunk into it, and stays so)
    const sunk = pal.base < 0.5 && l < pal.base;
    const card = Math.min(1, d * 16) * (sunk ? -0.6 : 1);
    const reach = pal.flip ? clamp(0.25, 1.75 - 5 * alpha, 1) : 1;
    const far = sunk ? 0 : Math.min(1, Math.max(0, d - 0.1) * 1.35) * reach;
    plain = [0, 1, 2].map((i) => pal.page[i] + (pal.surface[i] - pal.page[i]) * card + (pal.text[i] - pal.surface[i]) * far);
  } else {
    const weight = role === "r" ? Math.min(0.85, d * 1.4) : pal.flip ? Math.min(1, Math.max(0.55, d * 1.5, 1.25 - d * 2.5)) : Math.min(1, d * 1.35);
    plain = [0, 1, 2].map((i) => pal.page[i] + (pal.text[i] - pal.page[i]) * weight);
  }
  const target = role === "t" ? pal.link : pal.accent;
  const bright = role === "t" ? pal.link[0] : target[0] + (l - 0.6) * 0.2;
  const own = role === "t" ? pal.link[0] : l;
  const colourful = [
    bright * (1 - pal.keep) + own * pal.keep,
    target[1] * (1 - pal.keep) + a * pal.keep,
    target[2] * (1 - pal.keep) + b * pal.keep,
  ];
  return [...[0, 1, 2].map((i) => plain[i] * (1 - strong) + colourful[i] * strong), alpha];
}

// The same in CSS, for a colour only the page knows: oklab(from <colour> TAIL). The palette is
// in variables on the root (rootVars).
const TAILS = (() => {
  const d = "abs(l - var(--zq-z))";
  const strong = "clamp(0,(hypot(a,b) - .05)/.06,1)";
  const sunk = "clamp(0,(var(--zq-z) - l)*var(--zq-u),1)";
  const tail = (role) => {
    const channel = (i) => {
      const plain =
        role === "b"
          ? `var(--zq-p${i}) + var(--zq-s${i})*min(1,${d}*16)*(1 - 1.6*${sunk}) + var(--zq-f${i})*(1 - ${sunk})*min(1,max(0,${d} - .1)*1.35)*max(var(--zq-n),clamp(.25,1.75 - 5*alpha,1))`
          : `var(--zq-p${i}) + var(--zq-t${i})*${
              role === "r" ? `min(.85,${d}*1.4)` : `min(1,max(var(--zq-g),${d}*var(--zq-h),var(--zq-g)*1.8182*(1.25 - ${d}*2.5)))`
            }`;
      const own = ["l", "a", "b"][i];
      const colourful =
        role === "t"
          ? i ? `var(--zq-l${i}) + ${own}*var(--zq-k)` : "var(--zq-l0)"
          : i ? `var(--zq-a${i}) + ${own}*var(--zq-k)` : "var(--zq-a0) + (l - .6)*var(--zq-m) + l*var(--zq-k)";
      return `calc((${plain})*(1 - ${strong}) + (${colourful})*${strong})`;
    };
    return `${channel(0)} ${channel(1)} ${channel(2)}/alpha)`;
  };
  return { b: tail("b"), t: tail("t"), r: tail("r") };
})();
// The words on something solid (a button, a tag), where one rule gives both: whichever of the
// palette's page and text stands out more from the background, by the same sums, as only the
// page knows what a button's variables come to. Where the background's a card's or clear, or a
// bright one that's kept its colour, they're the rule's own (wordsOn: the first colour laid
// over the second, which needs a twentieth: a smaller share is rounded away).
const ON_SOLID = (() => {
  const strong = "clamp(0,(hypot(a,b) - .05)/.06,1)";
  const solid = `clamp(0,(abs(l - var(--zq-p0)) - .1)*1000,1)*clamp(0,(alpha - .5)*1000,1)*max(var(--zq-o),1 - ${strong})`;
  const channel = (i) => `calc(var(--zq-w${i}) + var(--zq-v${i})*clamp(0,(var(--zq-q) - l)*1000,1))`;
  return `${channel(0)} ${channel(1)} ${channel(2)}/calc(${solid}))`;
})();
const wordsOn = (background, own) =>
  `oklab(from color-mix(in oklab,oklab(from ${background} ${ON_SOLID} 95%,${own} 5%) l a b/calc(min(1,alpha*20)))`;
const n4 = (value) => String(Math.round(value * 10000) / 10000);
function rootVars(pal) {
  const out = [`--zq-i:${pal.ownDark ? 0 : 1}`, `--zq-z:${n4(pal.base)}`, `--zq-u:${pal.base < 0.5 ? 1000 : 0}`, `--zq-k:${n4(pal.keep)}`, `--zq-m:${n4(0.2 * (1 - pal.keep))}`];
  out.push(pal.flip ? "--zq-n:0;--zq-g:.55;--zq-h:1.5" : "--zq-n:1;--zq-g:0;--zq-h:1.35");
  const [low, high] = pal.dark ? [pal.page, pal.text] : [pal.text, pal.page];
  out.push(`--zq-q:${n4((low[0] + high[0]) / 2 + 0.02)}`);
  for (const i of [0, 1, 2]) {
    out.push(`--zq-w${i}:${n4(low[i])}`, `--zq-v${i}:${n4(high[i] - low[i])}`);
    const off = i ? 1 - pal.keep : 1;
    out.push(
      `--zq-p${i}:${n4(pal.page[i])}`, `--zq-s${i}:${n4(pal.surface[i] - pal.page[i])}`, `--zq-f${i}:${n4(pal.text[i] - pal.surface[i])}`,
      `--zq-t${i}:${n4(pal.text[i] - pal.page[i])}`, `--zq-l${i}:${n4(pal.link[i] * off)}`, `--zq-a${i}:${n4(pal.accent[i] * (1 - pal.keep))}`
    );
  }
  return out.join(";");
}

// ---------- reading values
// where the bracket opened just before `from` closes
function closing(text, from) {
  let depth = 1;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const end = text.indexOf(c, i + 1);
      if (end < 0) {
        return text.length;
      }
      i = end;
    } else if (c === "(") {
      depth++;
    } else if (c === ")" && --depth === 0) {
      return i;
    }
  }
  return text.length;
}
// split at spaces or commas that aren't inside brackets
function split(text, comma) {
  const parts = [];
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === "(") {
      i = closing(text, i + 1);
    } else if (i === text.length || (comma ? c === "," : /[\s,/]/.test(c))) {
      const part = text.slice(start, i).trim();
      if (part) {
        parts.push(part);
      }
      start = i + 1;
    }
  }
  return parts;
}
// var(--name, fallback), when that's all there is
function soleVariable(text) {
  if (!/^var\(/i.test(text) || closing(text, 4) !== text.length - 1) {
    return null;
  }
  const inner = text.slice(4, -1);
  const comma = inner.indexOf(",");
  return comma < 0 ? { name: inner.trim() } : { name: inner.slice(0, comma).trim(), fallback: inner.slice(comma + 1).trim() };
}

class Recolour {
  #win;
  #doc;
  #look;
  #pal;
  #top;
  #base = null;
  #ownDark = false;
  // the colours written out, by role and value, and the rules for elements with colours of
  // their own (style="", fill=""): each numbered as it's first met
  #colours = new Map();
  #inline = new Map();
  #attributes = new Map();
  #fresh = [];
  #freshAuthor = [];
  #loaded = [];
  // each variable's settings (so a twin can be made when one's first wanted), the twins wanted,
  // and the elements that set variables in their own style
  #settings = new Map();
  #twins = new Set();
  #setters = new Set();
  // every rule changed, as it was written
  #before = new Map();
  #backgrounds = new WeakMap();
  #seen = new WeakMap();
  #read = new WeakSet();
  #masks = new Map();
  // what had a variable in it that no sheet has set yet, so whether it's a colour isn't known:
  // gone over again when it's set
  #unmet = new Set();
  #waiting = new Map();
  #observer = null;
  #roots = new WeakSet();
  #pending = false;
  #cost = 0;
  #timers = [];
  #gone = false;

  constructor(win, look, top) {
    this.#win = win;
    this.#doc = win.document;
    this.#top = top;
    this.#setPalette(look);
    this.#doc.styleSheetChangeEventsEnabled = true;
    this.#doc.shadowRootAttachedEventEnabled = true;
    const target = win.docShell.chromeEventHandler;
    this.target = target;
    target.addEventListener("StyleSheetApplicableStateChanged", this, true);
    target.addEventListener("shadowrootattached", this, true);
    for (const type of ["DOMContentLoaded", "load"]) {
      win.addEventListener(type, this, { once: true });
    }
    this.#observer = new win.MutationObserver((list) => this.#onMutations(list));
    this.#loadAll();
    this.#watch(this.#doc);
    this.#paintWithin(this.#doc);
    if (this.#doc.readyState === "loading") {
      this.#scan();
      this.#findBase();
    } else {
      // (turned on over a page that's open)
      this.#settle();
    }
    // (a site that builds its page with scripts, or swaps its theme, settles a little after)
    for (const ms of [600, 2500]) {
      this.#timers.push(win.setTimeout(() => this.#settle(), ms));
    }
  }

  update(look) {
    this.#setPalette(look);
    this.#loadAll();
  }

  handleEvent(event) {
    if (this.#gone || event.target?.ownerGlobal !== this.#win && event.target !== this.#doc) {
      return;
    }
    if (event.type === "shadowrootattached") {
      const root = event.composedTarget?.openOrClosedShadowRoot || event.target.openOrClosedShadowRoot;
      if (root) {
        this.#watch(root);
      }
      this.#soon();
    } else if (event.type === "load" || event.type === "DOMContentLoaded") {
      this.#settle();
    } else {
      // (at once: a sheet that's just arrived is painted next frame)
      this.#scan();
    }
  }

  stop() {
    this.#gone = true;
    this.target.removeEventListener("StyleSheetApplicableStateChanged", this, true);
    this.target.removeEventListener("shadowrootattached", this, true);
    for (const type of ["DOMContentLoaded", "load"]) {
      this.#win.removeEventListener(type, this);
    }
    this.#observer.disconnect();
    for (const timer of this.#timers) {
      this.#win.clearTimeout(timer);
    }
    for (const [style, text] of this.#before) {
      try {
        style.cssText = text;
      } catch (err) {}
    }
    for (const root of [this.#doc, ...this.#shadowRoots(this.#doc)]) {
      for (const el of root.querySelectorAll("[zia-boost]")) {
        el.removeAttribute("zia-boost");
      }
    }
    this.#unload();
  }

  // ---------- the palette, and the sheets that carry it
  #setPalette(look) {
    this.#look = look;
    const pal = { keep: look.keep };
    for (const name of ["page", "surface", "text", "link", "accent"]) {
      pal[name] = oklabOfHex(look.colours[name]);
    }
    pal.dark = pal.page[0] < pal.text[0];
    this.#pal = pal;
    this.#setBase(this.#base ?? this.#guessBase());
  }

  // (a page's own background before its stylesheets are in: what its last page had, or light)
  #guessBase() {
    return bases.get(this.#doc.location?.host) ?? 1;
  }

  #setBase(base) {
    this.#pal.ownDark = this.#ownDark;
    this.#pal.base = base;
    this.#pal.flip = base < 0.5 !== this.#pal.dark;
  }

  #colourText({ rgba, role }) {
    const lab = [...oklabOf(rgba.r, rgba.g, rgba.b), rgba.a];
    // (the dark veil behind a dialog stays one)
    if (role === "b" && this.#pal.dark && lab[0] < 0.25 && rgba.a >= 0.35 && rgba.a < 0.98) {
      return `rgba(${rgba.r},${rgba.g},${rgba.b},${n4(rgba.a)})`;
    }
    const [l, a, b] = mapColour(lab, role, this.#pal);
    return `oklab(${n4(l)} ${n4(a)} ${n4(b)}${rgba.a < 1 ? `/${n4(rgba.a)}` : ""})`;
  }

  #loadAll() {
    const old = this.#loaded;
    this.#loaded = [];
    const { colours, keep } = this.#look;
    const on = contrast(colours.page, colours.accent) > contrast(colours.text, colours.accent) ? colours.page : colours.text;
    const page = this.#top ? `background-color:${colours.page};` : "";
    const variables = [...this.#colours.values()].map((one) => `--zqc${one.id}:${this.#colourText(one)}`).join(";");
    this.#load(
      `:root{color-scheme:${this.#pal.dark ? "dark" : "light"}!important;${page}color:${colours.text};fill:${colours.text};accent-color:${colours.accent}!important;--zq-o:${keep > 0.5 ? 0 : 1};${rootVars(this.#pal)};${variables}}` +
        // (a frame of another scheme than its page's gets a backing of its own: none was see-through)
        `iframe{color-scheme:${this.#pal.dark ? "dark" : "light"}!important}a:any-link{color:${colours.link}}` +
        `:is(input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image]),textarea,select){background-color:${colours.surface};color:${colours.text}}` +
        `::selection{background-color:${colours.accent}!important;color:${on}!important}` +
        [...this.#inline.values()].map((one) => one.rule).join("")
    );
    if (this.#attributes.size) {
      this.#load([...this.#attributes.values()].join(""), true);
    }
    this.#fresh = [];
    this.#freshAuthor = [];
    // (the new ones first, then the old away: nothing's ever painted in between)
    this.#unload(old);
  }

  #load(css, author = false) {
    const { windowUtils } = this.#win;
    const kind = author ? windowUtils.AUTHOR_SHEET : windowUtils.USER_SHEET;
    // (never the same address twice: a sheet is taken away by its address)
    const url = `data:text/css;charset=utf-8,${encodeURIComponent(`/*${++sheetCount}*/${css}`)}`;
    windowUtils.loadSheetUsingURIString(url, kind);
    this.#loaded.push([url, kind]);
  }

  #unload(list = this.#loaded) {
    for (const [url, kind] of list) {
      try {
        this.#win.windowUtils.removeSheetUsingURIString(url, kind);
      } catch (err) {}
    }
  }

  // what's been met since the last sheet, in one more beside it (never all of it again: a page
  // that keeps adding to itself would be restyled whole each time)
  #flush() {
    if (this.#fresh.length) {
      const variables = this.#fresh.filter((one) => one.rgba).map((one) => `--zqc${one.id}:${this.#colourText(one)}`);
      const rules = this.#fresh.filter((one) => one.rule).map((one) => one.rule);
      this.#fresh = [];
      this.#load((variables.length ? `:root{${variables.join(";")}}` : "") + rules.join(""));
    }
    if (this.#freshAuthor.length) {
      this.#load(this.#freshAuthor.join(""), true);
      this.#freshAuthor = [];
    }
  }

  // ---------- one colour
  #literal(rgba, role) {
    const key = `${role}${rgba.r},${rgba.g},${rgba.b},${rgba.a}`;
    let one = this.#colours.get(key);
    if (!one) {
      one = { id: this.#colours.size + 1, rgba, role };
      this.#colours.set(key, one);
      this.#fresh.push(one);
    }
    return `var(--zqc${one.id})`;
  }

  // A value that's one colour, as this boost has it; null where it's to be left alone
  #one(text, role) {
    text = text.trim();
    if (KEPT_WORDS.has(text.toLowerCase()) || text.includes("--zq")) {
      return null;
    }
    const variable = soleVariable(text);
    if (variable) {
      if (TWIN.test(variable.name)) {
        return null;
      }
      this.#want(variable.name, role);
      const fallback = variable.fallback === undefined ? "" : `,${this.#one(variable.fallback, role) ?? variable.fallback}`;
      return `var(${variable.name}-z${role}${fallback})`;
    }
    const open = text.indexOf("(");
    const name = open > 0 ? text.slice(0, open + 1) : "";
    if (name && !COLOUR_FUNCTION.test(name)) {
      return null;
    }
    if (/^light-dark\($/i.test(name)) {
      // (the side the site itself would show: the page's scheme is the palette's now, not its own)
      const [light, dark] = split(text.slice(open + 1, -1), true).map((side) => this.#one(side, role) ?? side);
      return `color-mix(in oklab,${light} calc(var(--zq-i)*100%),${dark})`;
    }
    if (/^color-mix\($/i.test(name)) {
      // (each colour in it on its own)
      const parts = split(text.slice(open + 1, -1), true).map((part) => {
        if (/^in\s/i.test(part)) {
          return part;
        }
        const tokens = split(part, false);
        const at = tokens.findIndex((token) => !/^[\d.]+%$|^calc\(/i.test(token));
        tokens[at] = this.#one(tokens[at] || "", role) ?? tokens[at];
        return tokens.join(" ");
      });
      return `${name}${parts.join(",")})`;
    }
    if (!/var\(|currentcolor|env\(|attr\(/i.test(text)) {
      const rgba = InspectorUtils.colorToRGBA(text, this.#doc);
      return rgba && rgba.a > 0 ? this.#literal(rgba, role) : null;
    }
    if (!name || closing(text, open + 1) !== text.length - 1) {
      return null;
    }
    return `oklab(from ${text} ${TAILS[role]}`;
  }

  // ---------- variables
  // (does it hold a colour anywhere it's set? undefined: not met yet)
  #isColour(name, depth = 0) {
    const list = this.#settings.get(name);
    if (!list) {
      this.#unmet.add(name);
      return undefined;
    }
    return list.some(({ value }) => {
      const variable = soleVariable(value);
      return variable ? depth < 6 && !!this.#isColour(variable.name, depth + 1) : this.#looksColour(value);
    });
  }

  #looksColour(value) {
    const open = value.indexOf("(");
    if (open > 0) {
      return COLOUR_FUNCTION.test(value.slice(0, open + 1)) && closing(value, open + 1) === value.length - 1;
    }
    return /^(#[\da-f]{3,8}|[a-z]+)$/i.test(value) && !KEPT_WORDS.has(value.toLowerCase()) && !!InspectorUtils.colorToRGBA(value, this.#doc);
  }

  // run something that reads values, and again if it met a variable not set yet and one turns up
  #orLater(key, run) {
    this.#unmet.clear();
    run();
    if (this.#unmet.size) {
      this.#waiting.set(key, { names: new Set(this.#unmet), run });
    } else {
      this.#waiting.delete(key);
    }
  }

  #runWaiting(found) {
    const met = new Set(found.map(([name]) => name));
    for (const [key, { names, run }] of met.size ? [...this.#waiting] : []) {
      if ([...names].some((name) => met.has(name))) {
        this.#orLater(key, run);
      }
    }
  }

  // (a block as the site wrote it: one that's been changed has lost its shorthands)
  #asWritten(style) {
    const text = this.#before.get(style);
    if (text === undefined) {
      return style;
    }
    const copy = this.#doc.createElementNS("http://www.w3.org/1999/xhtml", "i").style;
    copy.cssText = text;
    return copy;
  }

  #want(name, role) {
    const key = name + role;
    if (this.#twins.has(key)) {
      return;
    }
    this.#twins.add(key);
    for (const setting of this.#settings.get(name) || []) {
      this.#twin(setting, name, role);
    }
  }

  #twin({ style, value, priority }, name, role) {
    // (one that isn't a colour is copied as it is: what it did, it still does)
    this.#write(style, `${name}-z${role}`, this.#copy(name, value, role), priority);
  }

  #copy(name, value, role) {
    return this.#one(value, role) ?? this.#mixed(name, value) ?? (value || " ");
  }

  #write(style, name, value, priority) {
    if (!this.#before.has(style)) {
      this.#before.set(style, style.cssText);
    }
    style.setProperty(name, value, priority);
  }

  // ---------- values with colours among other things (gradients, rings, borders in a variable)
  #within(text, role) {
    let out = "";
    let changed = false;
    for (let i = 0; i < text.length; ) {
      const rest = text.slice(i);
      const quoted = rest.match(/^(["']).*?\1/s);
      if (quoted) {
        out += quoted[0];
        i += quoted[0].length;
        continue;
      }
      const word = rest.match(/^(?:#[\da-f]{3,8}\b|-{0,2}[a-z_][\w-]*\(?)/i)?.[0];
      if (!word) {
        out += text[i++];
        continue;
      }
      let token = word;
      if (word.endsWith("(")) {
        const end = closing(text, i + word.length);
        const whole = text.slice(i, end + 1);
        if (/^url\($/i.test(word)) {
          token = whole;
        } else if (/^var\($/i.test(word)) {
          token = whole;
          const mapped = this.#isColour(soleVariable(whole)?.name) ? this.#one(whole, role) : null;
          changed ||= !!mapped;
          out += mapped ?? whole;
          i += whole.length;
          continue;
        } else if (COLOUR_FUNCTION.test(word)) {
          token = whole;
          const mapped = this.#one(whole, role);
          changed ||= !!mapped;
          out += mapped ?? whole;
          i += whole.length;
          continue;
        }
      } else if (word[0] === "#" || this.#looksColour(word)) {
        const mapped = this.#one(word, role);
        changed ||= !!mapped;
        out += mapped ?? word;
        i += word.length;
        continue;
      }
      out += token;
      i += token.length;
    }
    return changed ? out : null;
  }

  // a shadow with no blur is a line drawn round something; the rest are shadows, left dark
  #shadow(text) {
    let changed = false;
    const parts = split(text, true).map((part) => {
      const lengths = split(part, false).filter((token) => /^-?[\d.]+(?:[a-z]+)?$/i.test(token));
      const mapped = lengths.length >= 2 && !parseFloat(lengths[2] || 0) ? this.#within(part, "r") : null;
      changed ||= !!mapped;
      return mapped ?? part;
    });
    return changed ? parts.join(", ") : null;
  }

  // a gradient, a shadow or a whole border kept in a variable
  #mixed(name, value) {
    if (!/#|var\(|rgb|hsl|lab\(|lch\(|color/i.test(value) || soleVariable(value) || this.#looksColour(value)) {
      return null;
    }
    if (/gradient/i.test(name + value)) {
      return this.#within(value, "b");
    }
    const tokens = split(value, false);
    if (tokens.some((token) => /^(?:solid|dashed|dotted|double)$/.test(token))) {
      return this.#within(value, "r");
    }
    return tokens.length > 2 ? this.#shadow(value) : null;
  }

  #fromShorthand(style, name) {
    for (const shorthand of SHORTHANDS[name] || []) {
      const text = style.getPropertyValue(shorthand);
      if (!text || !text.includes("(")) {
        continue;
      }
      const tokens = split(text, false);
      if (shorthand === "border-color") {
        const side = SIDES.findIndex((one) => name.includes(one));
        return tokens[side] ?? tokens[side - 2] ?? tokens[0];
      }
      return tokens.findLast((token) => {
        const variable = soleVariable(token);
        return variable ? this.#isColour(variable.name) ?? !!(variable.fallback && this.#looksColour(variable.fallback)) : this.#looksColour(token);
      });
    }
    return null;
  }

  // ---------- one block of declarations: each change it needs handed to write(name, value, priority)
  #changes(style, write) {
    let background = null;
    let ink = null;
    const names = Array.from(style);
    // an icon cut out of its background by a mask: that colour's the icon's, as words' is
    const masked = names.includes("mask-image") && style.getPropertyValue("mask-image") !== "none";
    // (all read before any's written: writing one side of a shorthand loses what the others said)
    const texts = new Map();
    for (const name of names) {
      if (ROLES.has(name)) {
        texts.set(name, style.getPropertyValue(name) || this.#fromShorthand(style, name));
      } else if (name === "background-image" && !style.getPropertyValue(name)) {
        texts.set(name, style.getPropertyValue("background"));
      }
    }
    for (const name of names) {
      const role = masked && name === "background-color" ? "t" : ROLES.get(name);
      if (role) {
        const text = texts.get(name);
        if (!text) {
          continue;
        }
        if (name === "background-color") {
          background = text;
        } else if (name === "color") {
          ink = text;
        }
        const mapped = this.#one(text, role);
        if (mapped) {
          write(name, mapped, style.getPropertyPriority(name));
        }
      } else if (name === "background-image") {
        let text = style.getPropertyValue(name);
        if (!text && /gradient\(/i.test(texts.get(name) ?? "")) {
          text = split(texts.get(name), true)
            .map((layer) => split(layer, false).find((token) => /gradient\(|^url\(/i.test(token)) || "none")
            .join(",");
        }
        const mapped = /gradient\(/i.test(text) ? this.#within(text, "b") : null;
        if (mapped) {
          write(name, mapped, style.getPropertyPriority(name));
        }
      } else if (name === "box-shadow" || name === "text-shadow") {
        const text = style.getPropertyValue(name);
        const mapped = !text || text === "none" ? null : name === "box-shadow" ? this.#shadow(text) : this.#within(text, "b");
        if (mapped) {
          write(name, mapped, style.getPropertyPriority(name));
        }
      }
    }
    if (background && ink && !masked && !KEPT_WORDS.has(ink.trim().toLowerCase())) {
      const under = this.#one(background, "b");
      if (under) {
        write("color", wordsOn(under, this.#one(ink, "t") ?? ink), style.getPropertyPriority("color"));
      }
    }
  }

  // ---------- the site's stylesheets
  #styles(rules, out, depth = 0) {
    for (const rule of rules) {
      const { style } = rule;
      if (style && !this.#read.has(style)) {
        this.#read.add(style);
        if (rule.selectorText && style.getPropertyValue("mask-image").length > 4) {
          this.#masks.set(rule.selectorText, false);
        }
        out.push(style);
      }
      // (an @import's sheet comes with getAllStyleSheets only in some; here in any case)
      let inner = null;
      try {
        inner = rule.styleSheet?.cssRules || rule.cssRules;
      } catch (err) {}
      if (inner?.length && depth < 12) {
        this.#styles(inner, out, depth + 1);
      }
    }
  }

  #scan() {
    if (this.#gone) {
      return;
    }
    const started = this.#win.performance.now();
    const styles = [];
    for (const sheet of InspectorUtils.getAllStyleSheets(this.#doc, true)) {
      // (the browser's own, drawn over the page: never the site's)
      if (sheet.href?.startsWith("chrome:")) {
        continue;
      }
      let rules;
      try {
        rules = sheet.cssRules;
      } catch (err) {
        // (still loading: it says when it's in)
        continue;
      }
      const seen = this.#seen.get(sheet);
      if (!rules.length || (seen && seen.count === rules.length && seen.first === rules[0])) {
        continue;
      }
      this.#seen.set(sheet, { count: rules.length, first: rules[0] });
      this.#styles(rules, styles);
    }
    // every variable first: a rule can use one a later sheet sets
    const found = [];
    const painting = [];
    for (const style of styles) {
      let paints = false;
      for (const name of Array.from(style)) {
        if (!name.startsWith("--")) {
          paints = true;
          continue;
        }
        if (TWIN.test(name)) {
          continue;
        }
        const setting = { style, value: style.getPropertyValue(name).trim(), priority: style.getPropertyPriority(name) };
        const list = this.#settings.get(name);
        if (list) {
          list.push(setting);
        } else {
          this.#settings.set(name, [setting]);
        }
        found.push([name, setting]);
      }
      if (paints) {
        painting.push(style);
      }
    }
    for (const [name, setting] of found) {
      for (const role of ["b", "t", "r"]) {
        if (this.#twins.has(name + role)) {
          this.#twin(setting, name, role);
        }
      }
      this.#orLater(setting, () => {
        const mixed = this.#mixed(name, setting.value);
        if (mixed) {
          this.#write(setting.style, name, mixed, setting.priority);
        }
      });
    }
    for (const style of painting) {
      this.#orLater(style, () => {
        const written = this.#asWritten(style);
        const background = written.getPropertyValue("background-color") || this.#fromShorthand(written, "background-color");
        if (background) {
          this.#backgrounds.set(style, background);
        }
        this.#changes(written, (name, value, priority) => this.#write(style, name, value, priority));
      });
    }
    this.#runWaiting(found);
    for (const el of this.#setters) {
      if (el.isConnected) {
        this.#paint(el);
      } else {
        this.#setters.delete(el);
      }
    }
    this.#flush();
    this.#cost = this.#win.performance.now() - started;
  }

  // ---------- elements with colours of their own
  #paint(el) {
    for (const name in ATTRIBUTES) {
      const value = el.getAttribute?.(name);
      if (!value || (name === "color" && el.localName !== "font")) {
        continue;
      }
      const key = `${name}=${value}`;
      if (!this.#attributes.has(key) && this.#attributes.size < MAX_INLINE) {
        let rule = "";
        const [property, role] = ATTRIBUTES[name];
        const rgba = /^(?:#[\da-f]{3,8}|[a-z]+|rgba?\([^()]*\))$/i.test(value.trim()) && !KEPT_WORDS.has(value.trim().toLowerCase())
          ? InspectorUtils.colorToRGBA(value.trim(), this.#doc) : null;
        // (a logo's own colours stay: only its black, white and greys follow)
        if (rgba?.a && (role === "b" || name === "color" || Math.hypot(...oklabOf(rgba.r, rgba.g, rgba.b).slice(1)) < 0.05)) {
          rule = `:where([${name}=${JSON.stringify(value)}]){${property}:${this.#literal(rgba, role)}}`;
          this.#freshAuthor.push(rule);
        }
        this.#attributes.set(key, rule);
      }
    }
    const { style } = el;
    if (!style?.length) {
      if (el.hasAttribute?.("zia-boost")) {
        el.removeAttribute("zia-boost");
      }
      return;
    }
    const parts = [];
    for (const name of Array.from(style)) {
      if (name.startsWith("--") && !TWIN.test(name)) {
        this.#setters.add(el);
        const value = style.getPropertyValue(name).trim();
        for (const role of ["b", "t", "r"]) {
          if (this.#twins.has(name + role)) {
            parts.push(`${name}-z${role}:${this.#copy(name, value, role)}!important`);
          }
        }
      }
    }
    this.#unmet.clear();
    this.#changes(style, (name, value) => parts.push(`${name}:${value}!important`));
    if (this.#unmet.size) {
      this.#setters.add(el);
    }
    const text = parts.join(";");
    let one = this.#inline.get(text);
    if (text && !one && this.#inline.size < MAX_INLINE) {
      const id = this.#inline.size + 1;
      one = { id, rule: `[zia-boost="${id}"]{${text}}` };
      this.#inline.set(text, one);
      this.#fresh.push(one);
    }
    const mark = text && one ? String(one.id) : null;
    if (el.getAttribute("zia-boost") !== mark) {
      if (mark) {
        el.setAttribute("zia-boost", mark);
      } else {
        el.removeAttribute("zia-boost");
      }
    }
  }

  #paintWithin(root) {
    if (root.matches?.(PAINTED)) {
      this.#paint(root);
    }
    for (const el of root.querySelectorAll?.(PAINTED) || []) {
      this.#paint(el);
    }
  }

  *#shadowRoots(root) {
    for (const el of root.querySelectorAll("*")) {
      const shadow = el.openOrClosedShadowRoot;
      if (shadow && !shadow.isUAWidget?.()) {
        yield shadow;
        yield* this.#shadowRoots(shadow);
      }
    }
  }

  #watch(root) {
    if (this.#roots.has(root)) {
      return;
    }
    this.#roots.add(root);
    this.#observer.observe(root, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ["style", "fill", "stroke", "bgcolor", "class", "data-theme", "data-color-mode", "media", "disabled"],
    });
    if (root !== this.#doc) {
      this.#paintWithin(root);
    }
  }

  #onMutations(list) {
    for (const { type, target, attributeName, addedNodes } of list) {
      if (type === "childList") {
        for (const node of addedNodes) {
          if (node.nodeType === 1 && node.isConnected) {
            this.#paintWithin(node);
          }
        }
      } else if (ATTRIBUTES[attributeName] || attributeName === "style") {
        this.#paint(target);
      } else if (target === this.#doc.documentElement || target === this.#doc.body) {
        // (a theme swapped by a class on the page)
        this.#timers.push(this.#win.setTimeout(() => this.#findBase(), 120));
      }
    }
    this.#flush();
    this.#soon();
  }

  // (rules a script adds one by one say nothing: looked for once things have moved, never
  // more than an eighth of the time)
  #soon() {
    if (this.#pending) {
      return;
    }
    this.#pending = true;
    const run = () => {
      this.#pending = false;
      this.#scan();
    };
    if (this.#cost > 4 || this.#doc.hidden) {
      this.#win.setTimeout(run, Math.max(30, this.#cost * 8));
    } else {
      this.#win.requestAnimationFrame(run);
    }
  }

  #settle() {
    if (this.#gone) {
      return;
    }
    for (const root of this.#shadowRoots(this.#doc)) {
      this.#watch(root);
    }
    this.#scan();
    this.#findMasks();
    this.#findBase();
  }

  // Icons cut out by a mask in one rule and coloured by another: which rule colours them is only
  // known from the icons themselves.
  #findMasks() {
    const fresh = [...this.#masks].filter(([, done]) => !done).slice(0, 400);
    for (const [selector] of fresh) {
      const pseudo = selector.match(/::?(before|after)\b/)?.[1];
      let el = null;
      try {
        el = this.#doc.querySelector(pseudo ? selector.replace(/::?(?:before|after)\b/g, "") : selector);
      } catch (err) {}
      if (!el) {
        continue;
      }
      this.#masks.set(selector, true);
      const rules = InspectorUtils.getMatchingCSSRules(el, pseudo ? `::${pseudo}` : "");
      for (const { style } of Array.from(rules).reverse()) {
        const text = style && this.#backgrounds.get(style);
        if (text && !KEPT_WORDS.has(text.toLowerCase())) {
          const mapped = this.#one(text, "t");
          if (mapped) {
            this.#write(style, "background-color", mapped, style.getPropertyPriority("background-color"));
          }
          break;
        }
      }
    }
    this.#flush();
  }

  // ---------- how light the site's own page is
  #resolve(text, el, depth = 0) {
    const computed = this.#win.getComputedStyle(el);
    const filled = text.replace(/var\(\s*(--[^\s,)]+)\s*(?:,([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (all, name, fallback) =>
      computed.getPropertyValue(name).trim() || fallback?.trim() || "transparent");
    if (filled.includes("var(") && depth < 5) {
      return this.#resolve(filled, el, depth + 1);
    }
    const sides = filled.match(/^light-dark\((.*)\)$/is);
    return sides ? split(sides[1], true)[this.#ownDark ? 1 : 0] : filled;
  }

  #ownBackground(el) {
    const own = el.style?.getPropertyValue("background-color");
    const rules = own ? [] : InspectorUtils.getMatchingCSSRules(el);
    const texts = own ? [own] : Array.from(rules).reverse().map((rule) => rule.style && this.#backgrounds.get(rule.style)).filter(Boolean);
    for (const text of texts) {
      const word = text.toLowerCase();
      if (word === "transparent" || word === "initial" || word === "unset") {
        return null;
      }
      const rgba = InspectorUtils.colorToRGBA(this.#resolve(text, el), this.#doc);
      if (rgba) {
        return rgba.a > 0.5 ? oklabOf(rgba.r, rgba.g, rgba.b)[0] : null;
      }
    }
    return null;
  }

  // is the site dark by its own say (color-scheme, in its CSS or its head)?
  #findScheme() {
    const { documentElement } = this.#doc;
    const said = [...InspectorUtils.getMatchingCSSRules(documentElement)]
      .filter((rule) => !/^data:text\/css;charset=utf-8,%2F\*/.test(rule.parentStyleSheet?.href ?? ""))
      .map((rule) => rule.style?.getPropertyValue("color-scheme"))
      .filter(Boolean);
    const scheme = documentElement.style?.colorScheme || said.at(-1) || this.#doc.querySelector('meta[name="color-scheme"]')?.content || "";
    return /dark/.test(scheme) && (!/light/.test(scheme) || this.#win.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  #findBase() {
    const { body, documentElement } = this.#doc;
    if (this.#gone || !body) {
      return;
    }
    const ownDark = this.#findScheme();
    const swapped = ownDark !== this.#ownDark;
    this.#ownDark = ownDark;
    let base = this.#ownBackground(body) ?? this.#ownBackground(documentElement);
    if (base === null) {
      // (neither has one: the biggest thing on the page that has)
      const { innerWidth, innerHeight } = this.#win;
      for (const el of this.#doc.elementsFromPoint(innerWidth / 2, innerHeight / 2).reverse()) {
        const box = el.getBoundingClientRect();
        if (box.width > innerWidth * 0.8 && box.height > innerHeight * 0.8 && (base = this.#ownBackground(el)) !== null) {
          break;
        }
      }
    }
    if (base === null) {
      base = ownDark ? 0.2 : 1;
    }
    this.#base = base;
    if (swapped || Math.abs(base - this.#pal.base) > 0.005) {
      bases.set(this.#doc.location?.host, base);
      this.#setBase(base);
      this.#loadAll();
    }
  }
}

const bases = new Map();
let sheetCount = 0;

// ---------- the rest of a boost's look: plain CSS
const BLOCKS = ":is(p,li,dd,dt,blockquote,figcaption,td,article,[lang][dir=auto])";
function plainSheet(look) {
  const css = [];
  const everything = "*,*::before,*::after";
  if (look.corners) {
    const radius = { square: "0", soft: "8px", round: "18px" }[look.corners];
    css.push(
      look.corners === "square"
        ? `${everything}{border-radius:0!important}`
        : `:is(button,input:not([type=checkbox],[type=radio],[type=range]),textarea,select,img,video,picture,pre,dialog,[role=button],[role=dialog],[role=menu],[class*=card i],[class*=btn i],[class*=button i]){border-radius:${radius}!important}`
    );
  }
  if (look.flat) {
    css.push(`${everything}{box-shadow:none!important;text-shadow:none!important}`);
  }
  if (look.still) {
    css.push(
      `${everything}{animation-duration:.001s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:0s!important;transition-delay:0s!important;scroll-behavior:auto!important}`
    );
  }
  if (look.underline) {
    css.push("a:any-link{text-decoration-line:underline!important;text-underline-offset:.15em}");
  }
  if (look.noScrollbar) {
    css.push("*{scrollbar-width:none!important}");
  }
  if (look.lines) {
    css.push(`${BLOCKS}{line-height:${look.lines}!important}`);
  }
  if (look.letters) {
    css.push(`:root,body,${BLOCKS},:is(h1,h2,h3,h4,h5,h6,a){letter-spacing:${look.letters}em!important}`);
  }
  if (look.weight) {
    css.push(`:root{-webkit-text-stroke-width:${look.weight}px!important}`);
  }
  const pictures = {
    dim: "img,video,picture>img{filter:brightness(.72)!important}",
    grey: "img,video,picture>img{filter:grayscale(1)!important}",
    hide: "img,picture,video{visibility:hidden!important}",
  }[look.pictures];
  if (pictures) {
    css.push(pictures);
  }
  if (look.loose) {
    css.push("[zia-boost-bar=sticky]{position:relative!important;inset:auto!important}[zia-boost-bar=fixed]{position:absolute!important}");
  }
  return css.join("\n");
}

export class ZiaBoostsChild extends JSWindowActorChild {
  #recolour = null;
  #plain = null;
  #loosening = null;
  #chooser = null;

  handleEvent(event) {
    if (event.type === "pageshow" ? !event.persisted : event.target !== this.document) {
      return;
    }
    // (so a page costs nothing when there's no such boost)
    if (!Services.cpmm.sharedData.get("zia:boosts")) {
      if (event.type === "pageshow") {
        this.#show(null);
      }
      return;
    }
    const asked = this.sendQuery("ZiaBoosts:Get").then(
      (look) => this.#show(look),
      () => {}
    );
    if (event.type === "DOMDocElementInserted") {
      // the page waits for its boost, a millisecond or so, so it never shows without it first
      try {
        this.document.blockParsing(asked, { blockScriptCreated: false });
      } catch (err) {}
    }
  }

  receiveMessage(message) {
    if (message.name === "ZiaBoosts:Look") {
      this.#show(message.data);
      return null;
    }
    // (something being zapped, focused or picked on the page: 28zf has the rest of it)
    if (message.name === "ZiaBoosts:Choose") {
      this.#chooser ??= new BoostChooser(this.contentWindow);
      return this.#chooser[message.data.ask](message.data);
    }
    return null;
  }

  didDestroy() {
    this.#recolour = null;
  }

  #show(look) {
    const win = this.contentWindow;
    if (!win || !this.document?.documentElement) {
      return;
    }
    try {
      if (!look?.colours) {
        this.#recolour?.stop();
        this.#recolour = null;
      } else if (this.#recolour) {
        this.#recolour.update(look);
      } else {
        this.#recolour = new Recolour(win, look, this.browsingContext.top === this.browsingContext);
      }
    } catch (err) {
      console.error("[Zia] better boosts: recolour", err);
    }
    const css = look ? plainSheet(look) : "";
    const { windowUtils } = win;
    const old = this.#plain;
    if (css !== (old?.css ?? "")) {
      this.#plain = css ? { css, url: `data:text/css;charset=utf-8,${encodeURIComponent(css)}` } : null;
      if (css) {
        windowUtils.loadSheetUsingURIString(this.#plain.url, windowUtils.USER_SHEET);
      }
      if (old) {
        windowUtils.removeSheetUsingURIString(old.url, windowUtils.USER_SHEET);
      }
    }
    this.#loosen(!!look?.loose && this.browsingContext.top === this.browsingContext);
  }

  // Bars that stay along the top as you scroll go up with the page: looked for along the top
  // edge, as the page loads and as it's scrolled.
  #loosen(on) {
    const win = this.contentWindow;
    if (on === !!this.#loosening) {
      return;
    }
    if (!on) {
      win.clearTimeout(this.#loosening.timer);
      win.removeEventListener("scroll", this.#loosening.look, true);
      this.#loosening = null;
      for (const el of this.document.querySelectorAll("[zia-boost-bar]")) {
        el.removeAttribute("zia-boost-bar");
      }
      return;
    }
    const state = { timer: 0, look: null, tries: 0 };
    const find = () => {
      const { innerWidth, innerHeight } = win;
      for (const el of this.document.elementsFromPoint(innerWidth / 2, 4)) {
        const { position } = win.getComputedStyle(el);
        if (position !== "fixed" && position !== "sticky") {
          continue;
        }
        const box = el.getBoundingClientRect();
        // (a bar: across the page, and not the page itself or a dialog over it)
        if (box.width >= innerWidth * 0.5 && box.height <= innerHeight * 0.35) {
          el.setAttribute("zia-boost-bar", position);
        }
      }
    };
    state.look = () => {
      win.clearTimeout(state.timer);
      state.timer = win.setTimeout(find, 80);
    };
    this.#loosening = state;
    win.addEventListener("scroll", state.look, { capture: true, passive: true });
    const again = () => {
      if (this.#loosening === state && state.tries++ < 6) {
        find();
        state.timer = win.setTimeout(again, 500);
      }
    };
    again();
  }
}
