// Choosing a part of a page, to zap it, to keep only it, or to write code for it: the page's side
// of 28zf-better-boosts.js. The window draws the outline and the buttons, over the page, so a
// boost can't change how they look and the page never gets the click; this only says what's
// where. Places go back and forth as shares of the page's width and height, whatever its zoom.
//
// It looks inside web components, which Zen's own chooser can't (most of Reddit is made of
// them). Zen hides what's zapped with one rule for every tree of a page, so a selector is
// written from the top of the tree its element is in, and counted in all of them.

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  ZapDissolve: "resource:///modules/zen/boosts/ZenZapDissolve.sys.mjs",
});

const SHOWN = "zen-zap-unhide";
// what says which one it is: a post's or a link's own address first, as its place in a list is
// another's tomorrow (OWN: only ever this one, so never what those like it share)
const OWN = ["permalink", "post-id", "data-post-id", "data-fullname", "data-asin", "data-video-id", "href", "aria-label"];
const NAMED = ["data-testid", "data-test-id", "slot", "name", "role"];
// (made up by the site's tools, and different at the next visit)
const MADE_UP = /\d{3}|__|[a-z]\d+[a-z]|^(?:css|sc|jsx|svelte|emotion|r)-|[A-Z][a-z]?[A-Z0-9][a-z0-9]*[A-Z]|^:/;
const FOR_NOW = /^(?:is|has)-|hover|focus|active|open|selected|current|visible|loaded|loading|hidden/i;

export class BoostChooser {
  #win;
  #doc;
  #shown = [];

  constructor(win) {
    this.#win = win;
    this.#doc = win.document;
  }

  // ---------- what's at a place
  #up(el) {
    return el.parentElement ?? el.getRootNode().host ?? null;
  }

  #at(x, y, pierce) {
    let el = this.#doc.elementFromPoint(x, y);
    while (pierce && el) {
      const shadow = el.openOrClosedShadowRoot;
      const inner = shadow && !shadow.isUAWidget?.() ? shadow.elementFromPoint(x, y) : null;
      if (!inner || inner === el || !shadow.contains(inner)) {
        break;
      }
      el = inner;
    }
    return el;
  }

  #isPage(el) {
    return !el || el === this.#doc.body || el === this.#doc.documentElement;
  }

  // The one meant: of several the same size, one in the other, the outermost (so no gap's left
  // where it was), and never the whole page. `wider` is how many sizes up from there.
  #pick({ x, y, wider = 0, keep = false }) {
    const { innerWidth, innerHeight } = this.#win;
    let el = this.#at(x * innerWidth, y * innerHeight, !keep);
    if (this.#isPage(el)) {
      return null;
    }
    const size = (one) => one.getBoundingClientRect();
    // (a button's words or its icon are the button)
    const pressed = el.closest("button, [role=button], a, svg");
    if (pressed && size(pressed).height < 90) {
      el = pressed;
    }
    const same = (a, b) => !b.width || ["left", "top", "right", "bottom"].every((side) => Math.abs(a[side] - b[side]) < 3);
    const whole = (box) => box.width > innerWidth * 0.97 && box.height > innerHeight * 1.5;
    let steps = wider;
    for (let next = this.#up(el); !this.#isPage(next); next = this.#up(next)) {
      const box = size(next);
      if (!same(size(el), box) && (steps-- <= 0 || (!keep && whole(box)))) {
        break;
      }
      el = next;
    }
    return !keep && whole(size(el)) ? null : el;
  }

  #box(el) {
    const { innerWidth, innerHeight } = this.#win;
    let box = el.getBoundingClientRect();
    if (!box.width && !box.height) {
      // (one that's only its children: display: contents)
      const range = this.#doc.createRange();
      range.selectNodeContents(el);
      box = range.getBoundingClientRect();
    }
    return { x: box.left / innerWidth, y: box.top / innerHeight, width: box.width / innerWidth, height: box.height / innerHeight };
  }

  // ---------- a selector for it
  #trees() {
    const trees = [this.#doc];
    for (const tree of trees) {
      for (const el of tree.querySelectorAll("*")) {
        const shadow = el.openOrClosedShadowRoot;
        if (shadow && !shadow.isUAWidget?.()) {
          trees.push(shadow);
        }
      }
    }
    return trees;
  }

  #find(selector, trees) {
    try {
      return trees.flatMap((tree) => [...tree.querySelectorAll(selector)]);
    } catch (err) {
      return [];
    }
  }

  // ways to say which it is on its own, the surest to last first
  #names(el, own = true) {
    const escape = (text) => this.#win.CSS.escape(text);
    const tag = escape(el.localName);
    const names = [];
    if (own && el.id && el.id.length < 40 && !MADE_UP.test(el.id)) {
      names.push(`${tag}#${escape(el.id)}`);
    }
    for (const name of [...(own ? OWN : []), ...NAMED]) {
      const value = el.getAttribute(name);
      if (value && (OWN.includes(name) ? value.length < 300 && !/^(?:#|javascript:)/.test(value) : value.length < 60 && !MADE_UP.test(value))) {
        names.push(`${tag}[${name}=${JSON.stringify(value)}]`);
      }
    }
    const classes = [...el.classList].filter((one) => one.length < 40 && !MADE_UP.test(one) && !FOR_NOW.test(one)).slice(0, 4);
    if (classes.length) {
      names.push(`${tag}.${classes.map(escape).join(".")}`);
    }
    names.push(tag);
    return names;
  }

  #selectorFor(el, trees) {
    let best = "";
    let fewest = Infinity;
    const consider = (selector) => {
      const count = this.#find(selector, trees).length;
      if (count && count < fewest) {
        [best, fewest] = [selector, count];
      }
      return count === 1;
    };
    const names = this.#names(el);
    if (names.some(consider)) {
      return best;
    }
    // its place among those like it, then what it's in, and so on up
    let path = "";
    for (let one = el; one && !this.#isPage(one); one = one.parentElement) {
      const [name] = this.#names(one);
      const others = [...(one.parentNode?.children ?? [])].filter((other) => other.localName === one.localName);
      const place = others.length > 1 ? `:nth-of-type(${others.indexOf(one) + 1})` : "";
      if (path && consider(`${name} > ${path}`)) {
        break;
      }
      path = `${name}${name.includes("#") ? "" : place}${path ? ` > ${path}` : ""}`;
      if (consider(path)) {
        break;
      }
    }
    return best;
  }

  // the others of its kind on the page, if it's one of several
  #alike(el, trees) {
    const parent = el.parentElement;
    const names = this.#names(el, false);
    const plain = (name) => /^[a-z\d]+$/.test(name);
    const tries = names.filter((name) => !plain(name));
    if (parent && !this.#isPage(parent)) {
      tries.push(...this.#names(parent, false).filter((name) => !plain(name)).map((name) => `${name} > ${names.at(-1)}`));
    }
    const { width } = el.getBoundingClientRect();
    for (const selector of tries) {
      const found = this.#find(selector, trees);
      // (really of a kind: about as wide, and none of them in another)
      const near = found.filter((one) => one === el || Math.abs(one.getBoundingClientRect().width - width) <= width * 0.5 + 24);
      if (found.length > 1 && found.length < 1000 && near.length > found.length * 0.6 && !found.some((one) => one !== el && (one.contains(el) || el.contains(one)))) {
        return { selector, count: found.length };
      }
    }
    return null;
  }

  // ---------- what the window asks
  look(where) {
    const el = this.#pick(where);
    return el ? { box: this.#box(el) } : null;
  }

  take({ gone, ...where }) {
    const el = this.#pick(where);
    if (!el) {
      return null;
    }
    const trees = where.keep ? [this.#doc] : this.#trees();
    const selector = this.#selectorFor(el, trees);
    if (!selector) {
      return null;
    }
    const all = this.#find(selector, trees);
    const like = gone && all.length === 1 ? this.#alike(el, trees) : null;
    const ms = gone ? this.#dissolve(all) : 0;
    return { selector, count: all.length, like, ms };
  }

  // the rest of its kind, after it
  rest({ selector }) {
    const all = this.#find(selector, this.#trees()).filter((el) => el.getClientRects().length);
    return { ms: this.#dissolve(all) };
  }

  // Zen's own dust, for what's in sight; what's under it closes up while it's still in the air
  #dissolve(all) {
    const { innerHeight } = this.#win;
    const still = this.#win.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || !Services.prefs.getBoolPref("zen.boosts.dissolve-on-zap", true)) {
      return 0;
    }
    const seen = all.filter((el) => {
      const box = el.getBoundingClientRect();
      return box.width >= 1 && box.height >= 1 && box.bottom > 0 && box.top < innerHeight && box.width * box.height < 3e6;
    });
    for (const el of seen.slice(0, 5)) {
      const dust = new lazy.ZapDissolve(this.#doc);
      const done = () => {
        this.#clear(el);
        try {
          dust.tearDown();
        } catch (err) {}
      };
      dust.initialize().then(() => {
        dust.dissolve(el, () => {});
        el.style.setProperty("opacity", "0", "important");
        this.#win.setTimeout(done, 1700);
      }).catch(done);
    }
    return seen.length ? 420 : 0;
  }

  #clear(el) {
    el.style?.removeProperty("opacity");
    if (el.getAttribute("style") === "") {
      el.removeAttribute("style");
    }
  }

  // what's been zapped, there again for a moment to choose from
  show({ selectors }) {
    this.hide();
    const trees = this.#trees();
    for (const selector of selectors) {
      for (const el of this.#find(selector, trees)) {
        el.setAttribute(SHOWN, "true");
        this.#shown.push([el, selector]);
      }
    }
    return this.shown();
  }

  // (where they are now, each by which it is)
  shown() {
    return this.#shown.map(([el, selector]) => ({ selector, box: this.#box(el) })).filter(({ box }) => box.width && box.height).slice(0, 200);
  }

  hide() {
    for (const [el] of this.#shown) {
      el.removeAttribute(SHOWN);
    }
    this.#shown = [];
    return null;
  }

  // (the page is under the window's own glass while choosing: its scrolling is done for it)
  scroll({ x, y, dx, dy }) {
    const { innerWidth, innerHeight } = this.#win;
    for (let el = this.#at(x * innerWidth, y * innerHeight, true); !this.#isPage(el); el = this.#up(el)) {
      const { overflowX, overflowY } = this.#win.getComputedStyle(el);
      const before = [el.scrollLeft, el.scrollTop];
      const free = (way) => way === "auto" || way === "scroll";
      if ((dy && free(overflowY) && el.scrollHeight > el.clientHeight) || (dx && free(overflowX) && el.scrollWidth > el.clientWidth)) {
        el.scrollBy({ left: dx, top: dy, behavior: "instant" });
        if (el.scrollLeft !== before[0] || el.scrollTop !== before[1]) {
          return null;
        }
      }
    }
    this.#win.scrollBy({ left: dx, top: dy, behavior: "instant" });
    return null;
  }
}
