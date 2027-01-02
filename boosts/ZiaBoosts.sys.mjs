// Better boosts, the part every window shares: what a boost of Zia's looks like to a page, kept
// up to date in the pages it's on, and Zen's own boosts' ways in (the site panel, the address
// bar's command, the Library) opening Zia's panel (28zf-better-boosts.js) in place of Zen's.
//
// A boost is still one of Zen's, saved where Zen saves it. What only Zia can do is in its data
// under `zia` (EMPTY below), which Zen keeps and takes no notice of; fonts, tint, zap, size and
// code are Zen's own. With "Better boosts" off, Zen's editor opens and only Zen's parts show.

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  gZenBoostsManager: "resource:///modules/zen/boosts/ZenBoostsManager.sys.mjs",
});

const PREF = "zia.boosts.better";

const EMPTY = {
  recolour: false,
  palette: "",
  colours: null,
  keep: 0,
  pictures: "",
  corners: "",
  lines: 0,
  letters: 0,
  weight: 0,
  flat: false,
  still: false,
  underline: false,
  noScrollbar: false,
  loose: false,
};
const PARTS = ["page", "surface", "text", "link", "accent"];
const CHOICES = { pictures: ["dim", "grey", "hide"], corners: ["square", "soft", "round"] };
const RANGES = { keep: [0, 1], lines: [1.1, 2.4], letters: [-0.03, 0.12], weight: [0, 0.8] };

// (page, cards, text, links, accent; the light ones, then the dark)
const PALETTES = [
  ["paper", "Paper", "#f7f2e7 #ebe3d2 #38301f #97461a #cf7a48"],
  ["mist", "Mist", "#f0f5f8 #dfe8ef #20303c #1c6294 #6aa9d4"],
  ["blush", "Blush", "#fdf2f3 #f7dfe4 #42222b #ab3558 #e68aa3"],
  ["sage", "Sage", "#f1f5ec #dee8d5 #263220 #3c6e30 #82b573"],
  ["butter", "Butter", "#fffbea #f7efcb #3a3318 #7d6200 #efbf35"],
  ["ink", "Ink", "#ffffff #f1f1f1 #111111 #111111 #a8a8a8"],
  ["midnight", "Midnight", "#0f1320 #1a2034 #e4e8f5 #93b6ff #4666cf"],
  ["graphite", "Graphite", "#17181a #232528 #e8e8ea #a3c4ee #4f6f96"],
  ["forest", "Forest", "#101a14 #1b2a21 #dfebdf #8fd6a5 #33774f"],
  ["plum", "Plum", "#1a1220 #2a1e33 #f0e5f4 #dda6f0 #8a46a6"],
  ["ember", "Ember", "#1c1310 #2d1f19 #f6e7dd #ffb086 #b04b22"],
  ["contrast", "High contrast", "#000000 #161616 #ffffff #ffe14d #0a5fd6"],
].map(([id, name, colours]) => ({
  id,
  name,
  colours: Object.fromEntries(colours.split(" ").map((colour, i) => [PARTS[i], colour])),
}));

// ---------- colours as lightness, strength and hue (OKLCH)
const within = (low, value, high) => Math.min(high, Math.max(low, value));
function rgbOfLch(l, c, h) {
  const [a, b] = [c * Math.cos(h), c * Math.sin(h)];
  const [L, M, S] = [
    l + 0.3963377774 * a + 0.2158037573 * b,
    l - 0.1055613458 * a - 0.0638541728 * b,
    l - 0.0894841775 * a - 1.291485548 * b,
  ].map((one) => one ** 3);
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}
// the strongest a hue gets, this light, on any screen
function mostOf(l, h) {
  let [low, high] = [0, 0.4];
  for (let i = 0; i < 11; i++) {
    const c = (low + high) / 2;
    if (rgbOfLch(l, c, h).every((one) => one > -0.0005 && one < 1.0005)) {
      low = c;
    } else {
      high = c;
    }
  }
  return low;
}
function hexOfLch(l, c, h) {
  return `#${rgbOfLch(l, Math.min(c, mostOf(l, h)), h)
    .map((one) => within(0, one, 1))
    .map((one) => Math.round(255 * (one <= 0.0031308 ? 12.92 * one : 1.055 * one ** (1 / 2.4) - 0.055)))
    .map((one) => one.toString(16).padStart(2, "0"))
    .join("")}`;
}
function lchOf([r, g, b]) {
  const [R, G, B] = [r, g, b].map((one) => one / 255).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, c), Math.atan2(c, a)];
}
const lchOfHex = (hex) => lchOf([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

// ---------- the panel's pad: five colours that go together from two dots. The big one is the
// buttons' and links' hue and strength, the small one the page's, its cards' and its text's;
// each strength is a share of the most there can be (0 to 1), and hues are in radians.
// (how light a button is: nearer to where its hue is brightest, so yellow isn't brown)
const brightest = new Map();
function accentLight(h, light) {
  const key = Math.round(h * 20);
  if (!brightest.has(key)) {
    let best = [0, 0.6];
    for (let l = 0.4; l < 0.95; l += 0.03) {
      const c = mostOf(l, h);
      best = c > best[0] ? [c, l] : best;
    }
    brightest.set(key, best[1]);
  }
  return within(0.5, brightest.get(key) * 0.45 + (light ? 0.62 : 0.55) * 0.55, 0.8);
}
const TINTS = { light: [[0.975, -0.02, 0.045], [0.935, -0.025, 0.07], [0.27, 0, 0.045]], dark: [[0.185, 0.02, 0.05], [0.245, 0.025, 0.062], [0.945, 0, 0.022]] };
function padColours({ hue, strength, pageHue, pageStrength, light }) {
  const l = accentLight(hue, light);
  const link = light ? 0.47 : 0.82;
  const [page, surface, text] = TINTS[light ? "light" : "dark"].map(([at, by, most]) => hexOfLch(at + by * pageStrength, most * pageStrength, pageHue));
  return {
    page,
    surface,
    text,
    link: hexOfLch(link, Math.min(mostOf(link, hue) * 0.95, 0.17) * strength, hue),
    accent: hexOfLch(l, mostOf(l, hue) * 0.95 * strength, hue),
  };
}
// where the dots go for any five colours
function padOf(colours) {
  const [l, c, hue] = lchOfHex(colours.accent);
  const page = lchOfHex(colours.page);
  const surface = lchOfHex(colours.surface);
  const light = page[0] > lchOfHex(colours.text)[0];
  const strength = c < 0.006 ? 0 : within(0, c / (mostOf(l, hue) * 0.95 || 1), 1);
  const pageStrength = surface[1] < 0.004 ? 0 : within(0, surface[1] / TINTS[light ? "light" : "dark"][1][2], 1);
  return { hue, strength, pageHue: pageStrength ? surface[2] : hue, pageStrength, light };
}

// "My space": the open space's hue, in its light or dark
function spaceColours(win) {
  const colours = win?.gZenWorkspaces?.getActiveWorkspace?.()?.theme?.gradientColors ?? [];
  const main = (colours.find((one) => one.isPrimary) ?? colours[0])?.c;
  const [, chroma, hue] = Array.isArray(main) && main.length >= 3 ? lchOf(main) : [0, 0, 0];
  const strength = within(0, chroma * 6, 0.85);
  return padColours({ hue, strength, pageHue: hue, pageStrength: strength * 0.6, light: !!win?.document.documentElement.hasAttribute("zia-light") });
}

const isHex = (value) => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);

// A boost's own part, every value of a kind it should be: it comes from a file someone may have
// been sent, and ends up in a page's CSS.
function clean(data) {
  const out = { ...EMPTY };
  if (!data || typeof data !== "object") {
    return out;
  }
  for (const [name, empty] of Object.entries(EMPTY)) {
    if (typeof empty === "boolean") {
      out[name] = data[name] === true;
    }
  }
  for (const [name, list] of Object.entries(CHOICES)) {
    out[name] = list.includes(data[name]) ? data[name] : "";
  }
  for (const [name, [low, high]] of Object.entries(RANGES)) {
    out[name] = Number.isFinite(data[name]) && data[name] !== 0 ? Math.min(high, Math.max(low, data[name])) : 0;
  }
  out.palette = data.palette === "space" || PALETTES.some((one) => one.id === data.palette) ? data.palette : "";
  out.colours = PARTS.every((part) => isHex(data.colours?.[part]))
    ? Object.fromEntries(PARTS.map((part) => [part, data.colours[part].toLowerCase()]))
    : null;
  return out;
}

// (does it change anything, by itself? `keep` only goes with recolouring)
function hasLook(data) {
  return Object.entries(clean(data)).some(([name, value]) => !["palette", "colours", "keep"].includes(name) && value);
}

class Boosts {
  // (what each tab's page was last told, so only a change is sent)
  #told = new WeakMap();
  // sites shown as they are for a moment (the panel's eye)
  #held = new Set();
  // browsers that aren't tabs (the Library's own glance at a site)
  #extra = new Set();
  #started = false;

  PALETTES = PALETTES;
  PARTS = PARTS;
  clean = clean;
  spaceColours = spaceColours;
  padColours = padColours;
  padOf = padOf;
  lchOfHex = lchOfHex;
  hexOfLch = hexOfLch;
  mostOf = mostOf;
  hasLook = hasLook;

  anyColours() {
    const hue = Math.random() * Math.PI * 2;
    // (the page in the same hue, one beside it, or the one across from it)
    const turn = [0, 0.6, -0.6, Math.PI][Math.floor(Math.random() * 4)];
    return padColours({
      hue, strength: 0.5 + Math.random() * 0.5, pageHue: hue + turn, pageStrength: 0.2 + Math.random() * 0.8, light: Math.random() < 0.5,
    });
  }

  get on() {
    return Services.prefs.getBoolPref(PREF, true) && Services.prefs.getBoolPref("zen.boosts.enabled", true) && !Services.appinfo.inSafeMode;
  }

  get manager() {
    return lazy.gZenBoostsManager;
  }

  start() {
    if (this.#started) {
      return;
    }
    this.#started = true;
    const manager = lazy.gZenBoostsManager;
    const zens = manager.openBoostWindow;
    const boosts = this;
    manager.openBoostWindow = function (win, boost, uri, options = {}) {
      if (boosts.on && manager.canBoostSite(uri)) {
        try {
          const panel = win.ziaOpenBoost?.(boost, options.browser ?? null);
          if (panel) {
            return panel;
          }
        } catch (err) {
          console.error("[Zia] better boosts: panel", err);
        }
      }
      return zens.call(this, win, boost, uri, options);
    };
    // (kept for as long as Zen's running, as this file is)
    for (const topic of ["zen-boosts-update", "zen-space-gradient-update"]) {
      Services.obs.addObserver(this, topic);
    }
    for (const pref of [PREF, "zen.boosts.enabled"]) {
      Services.prefs.addObserver(pref, this);
    }
    this.refresh();
  }

  observe() {
    this.refresh();
  }

  browserOpened(browser) {
    this.#extra.add(browser);
  }

  browserClosed(browser) {
    this.#extra.delete(browser);
  }

  // The one to edit on a site that has some: what's on, or else the last made
  toEdit(domain) {
    const made = (lazy.gZenBoostsManager.loadBoostsFromStore(domain) ?? []).filter((one) => one.boostEntry.boostData.changeWasMade);
    const active = lazy.gZenBoostsManager.getActiveBoostId(domain);
    return made.find((one) => one.id === active) ?? made.at(-1) ?? null;
  }

  // Deletes a boost; what's handed back puts it where it was, and on again if it was on
  remove(domain, id) {
    const manager = lazy.gZenBoostsManager;
    if (!manager.registeredDomains.get(domain)?.boostEntries.has(id)) {
      return null;
    }
    // (one that's open in a panel is closed first, which saves it)
    Services.obs.notifyObservers(null, "zen-boosts-kill-editor");
    const { boostEntries, activeBoostId } = manager.registeredDomains.get(domain);
    const order = [...boostEntries.keys()];
    const boost = { id, domain, boostEntry: boostEntries.get(id) };
    manager.deleteBoost(boost);
    return () => {
      // (the site's own entry went with its last boost: Zen makes another with a new one)
      const fresh = manager.createNewBoost(domain);
      const entry = manager.registeredDomains.get(domain);
      entry.boostEntries.delete(fresh.id);
      entry.boostEntries.set(id, boost.boostEntry);
      const place = (one) => (order.includes(one) ? order.indexOf(one) : order.length);
      const sorted = [...entry.boostEntries].sort(([a], [b]) => place(a) - place(b));
      entry.boostEntries.clear();
      for (const [key, value] of sorted) {
        entry.boostEntries.set(key, value);
      }
      if (activeBoostId === id && !entry.activeBoostId) {
        manager.makeBoostActiveForDomain(domain, id);
      }
      manager.saveBoostToStore(boost);
    };
  }

  hold(domain, held) {
    this.#held[held ? "add" : "delete"](domain);
    this.refresh();
  }

  // A boost from a file, Zia's part with Zen's (Zen's own import leaves it out)
  importFile(win) {
    const { nsIFilePicker } = Ci;
    const picker = Cc["@mozilla.org/filepicker;1"].createInstance(nsIFilePicker);
    picker.init(win.browsingContext, "Import a Boost", nsIFilePicker.modeOpen);
    picker.appendFilter("JSON", "*.json");
    picker.appendFilters(nsIFilePicker.filterAll);
    return new Promise((resolve) => {
      picker.open(async (result) => {
        try {
          if (result !== nsIFilePicker.returnOK || !picker.file) {
            resolve(null);
            return;
          }
          resolve(this.fromFile(JSON.parse(await IOUtils.readUTF8(picker.file.path)), win));
        } catch (err) {
          win.gZenUIManager?.showToast("zen-boost-receive-error-toast");
          resolve(null);
        }
      });
    });
  }

  fromFile(saved, win) {
    const manager = lazy.gZenBoostsManager;
    if (manager.boostHasJS(saved)) {
      win.gZenUIManager?.showToast("zen-boost-import-js-toast");
      return null;
    }
    return { ...manager.boostDataFromShared(saved, saved?.boostName), zia: clean(saved?.zia) };
  }

  // what a page on this site is to look like, or null for as it is
  look(domain, win) {
    if (!domain || !this.on || this.#held.has(domain)) {
      return null;
    }
    const entry = lazy.gZenBoostsManager.registeredDomains.get(domain);
    const data = entry?.boostEntries.get(entry.activeBoostId)?.boostData;
    if (!data?.zia || !data.changeWasMade || !hasLook(data.zia)) {
      return null;
    }
    const { recolour, palette, colours, ...rest } = clean(data.zia);
    return { ...rest, colours: recolour ? (palette === "space" ? spaceColours(win) : colours) : null };
  }

  lookForContext(context) {
    const { top } = context;
    const browser = top.embedderElement;
    const look = this.look(hostOf(top.currentWindowGlobal?.documentURI), browser?.ownerGlobal);
    if (browser) {
      this.#told.set(browser, look ? JSON.stringify(look) : "");
    }
    return look;
  }

  // every open page that's to look different from how it was last told to
  refresh() {
    const any = this.on && [...lazy.gZenBoostsManager.registeredDomains.values()].some((entry) =>
      hasLook(entry.boostEntries.get(entry.activeBoostId)?.boostData.zia));
    const { sharedData } = Services.ppmm;
    if (any !== !!sharedData.get("zia:boosts")) {
      sharedData.set("zia:boosts", any);
      sharedData.flush();
    }
    const browsers = [...this.#extra];
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      browsers.push(...(win.gBrowser?.tabs ?? []).map((tab) => tab.linkedPanel && tab.linkedBrowser).filter(Boolean));
    }
    for (const browser of new Set(browsers)) {
      const context = browser.browsingContext;
      const domain = hostOf(context?.currentWindowGlobal?.documentURI);
      const look = any && domain ? this.look(domain, browser.ownerGlobal) : null;
      const text = look ? JSON.stringify(look) : "";
      if (text === (this.#told.get(browser) ?? "")) {
        continue;
      }
      this.#told.set(browser, text);
      for (const one of context?.getAllBrowsingContextsInSubtree() ?? []) {
        try {
          one.currentWindowGlobal?.getActor("ZiaBoosts").sendAsyncMessage("ZiaBoosts:Look", look);
        } catch (err) {
          // (a page with no helper: Firefox's own, or one on its way out)
        }
      }
    }
  }
}

function hostOf(uri) {
  try {
    return /^https?$/.test(uri?.scheme) ? uri.asciiHost : "";
  } catch (err) {
    return "";
  }
}

export const ZiaBoosts = new Boosts();
