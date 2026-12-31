// An easel's page: the canvas, its tools and everything on it. Sizes, colours and keys are Arc's,
// as measured for Cra (NOTICE.md). The easel itself is a plain object, saved as JSON by
// EaselStore.sys.mjs; x is measured from the title's middle, so an easel is centred however wide
// the page is, and y from a little over the title. The canvas goes on every way from there.
import { dressOf, gridOf, isDark, lookOf } from "./themes.js";
import { LINES, SOLIDS, WIDTHS, boundsOf, boxed, dashOf, endsOf, lineOf, middleOf, routeOf, smooth, solidOf, spotOf, spun, tieTo, touches, wayOf } from "./shapes.js";
import { HOLDERS, canOf, lookRows, styleOf, styleRows } from "./panels.js";
import { glyph, hasGlyph } from "./glyphs.js";
import { asList, boldened, boxAt, drawLines, isBlank, isBold, pasted, readLines, ticked, typeIn } from "./lists.js";

const { EaselStore: store, EASEL_CHANGED } = ChromeUtils.importESModule("chrome://sine/content/zia/easel/EaselStore.sys.mjs?v=3");

const id = location.hash.slice(1);
// (drawn without its tools, for a picture of it: exporting, and the Library's cover)
const still = location.search.startsWith("?still");
// (asked for each time: a tab can be dragged to another window)
const browserWindow = () => window.browsingContext.topChromeWindow;
const isMac = AppConstants().platform === "macosx";
const root = document.documentElement;
const $ = (selector) => document.querySelector(selector);
const scroller = $("#scroller");
const canvas = $("#canvas");
const world = $("#world");
const over = $("#over");
const titleBox = $("#title");
root.toggleAttribute("still", still);
root.toggleAttribute("clear", location.search === "?still&clear");

function AppConstants() {
  return ChromeUtils.importESModule("resource://gre/modules/AppConstants.sys.mjs").AppConstants;
}

const ROOM = 4000; // past the furthest thing on the canvas, every way
const TITLE = { width: 894, top: 52, size: 34 };
const TEXT = { size: 18, step: 4, min: 10, max: 96 };
const PLACED = 200;
const LINK = { w: 459, h: 324 };
const SNAP = 6;
const SMALLEST = 16;
const FONTS = ["standard", "serif", "wide", "mono", "hand"];
const PALETTES = {
  vibrant: {
    gray: "#BBBBBB", pink: "#FF994E", red: "#F53714", yellow: "#FFD335", lightGreen: "#34E895", darkGreen: "#107A00",
    lightBlue: "#00C7F3", darkBlue: "#3139FB", purple: "#C0009F",
  },
  chill: {
    gray: "#BBBBBB", pink: "#F2C2AC", red: "#D74807", yellow: "#C2A12A", lightGreen: "#D0D87F", darkGreen: "#1D5914",
    lightBlue: "#55A2BD", darkBlue: "#3139FB", purple: "#A6729D",
  },
};
// (Arc's pink is an orange: named as it looks)
const COLOR_NAMES = {
  black: "Black", white: "White", gray: "Gray", pink: "Orange", red: "Red", yellow: "Yellow", lightGreen: "Light green",
  darkGreen: "Dark green", lightBlue: "Light blue", darkBlue: "Dark blue", purple: "Purple",
};
const FIRST_COLOR = { rectangle: "lightGreen", ellipse: "red", diamond: "yellow", arrow: "lightBlue", line: "black", freehand: "black", note: "yellow" };
// [name, label, its key, and the number that picks it too, as in Excalidraw]
const TOOLS = [
  ["pointer", "Select", "v", "1"], ["hand", "Move around (or hold Space)", "h"], ["image", "Image", "i", "9"], ["text", "Text", "t", "8"], ["note", "Sticky note", "n"], ["ellipse", "Ellipse", "o", "4"],
  ["rectangle", "Rectangle", "r", "2"], ["diamond", "Diamond", "d", "3"], ["line", "Line", "l", "6"], ["arrow", "Arrow", "a", "5"], ["freehand", "Draw", "p", "7"], ["eraser", "Eraser", "e", "0"],
];
const PASSING = new Set(["pointer", "hand", "eraser"]); // tools that draw nothing
const icon = (name) => `chrome://sine/content/zia/easel/icons/${name}.svg`;

let easel;
let dark = true;
let zoom = 1;
let tool = "pointer";
let picked = null; // an item's id when it's the only one picked, or "title"
const picks = new Set(); // the ids of all the items picked
let optionsOpen = false; // how things look is being set: only once asked for, and until they're clicked away from
let keepTool = false; // a tool stays in hand once it has drawn something
let spaceHeld = false;
let editing = null;
let typing = null; // and what does it, for a text (lists.js)
let cropping = null; // the id of a picture being cropped
let half = 0; // from the canvas's left edge to where x is 0, on the canvas
let rise = 0; // and from its top to where y is 0
const undone = [];
const done = [];
const drawn = new Map(); // an item's id: its element

const itemOf = (which) => easel.items.find((item) => item.id === which);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const pickedItems = () => easel.items.filter((item) => picks.has(item.id));
// what's picked, set: nothing, "title", or items by id, each with the rest of its group
function choose(which) {
  picks.clear();
  const ids = which && which !== "title" ? [which].flat() : [];
  const groups = new Set(ids.map((one) => itemOf(one)?.group).filter(Boolean));
  for (const item of easel.items) {
    if (ids.includes(item.id) || groups.has(item.group)) {
      picks.add(item.id);
    }
  }
  picked = which === "title" ? "title" : picks.size === 1 ? [...picks][0] : null;
  if (cropping && picked !== cropping) {
    stopCropping();
  }
}
// the box round some things, turned or not
function around(things) {
  const boxes = things.map(boundsOf);
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
}
const hexOf = (name, isDark = dark) => {
  if (/^#[0-9a-f]{6}$/i.test(name)) {
    return name;
  }
  if (name === "black" || name === "white") {
    return (name === "black") === isDark ? "#FFFFFF" : "#000000";
  }
  return PALETTES[easel.palette === "chill" ? "chill" : "vibrant"][name] || "#BBBBBB";
};
// black or white, whichever reads better on a color that lets some of the easel through
const inkOn = (name, solid = 1) => {
  const under = dark ? 24 : 255;
  const parts = [1, 3, 5].map((at) => Math.round(parseInt(hexOf(name).slice(at, at + 2), 16) * solid + under * (1 - solid)));
  return isDark(`#${parts.map((part) => part.toString(16).padStart(2, "0")).join("")}`) ? "#FFFFFF" : "#000000";
};
const colorOf = (name, isDark = dark) => {
  const hex = hexOf(name, isDark);
  if (name !== "lightGreen" && name !== "lightBlue") {
    return hex;
  }
  // (Arc keeps these two in Display P3)
  const part = (at) => (parseInt(hex.slice(at, at + 2), 16) / 255).toFixed(4);
  return `color(display-p3 ${part(1)} ${part(3)} ${part(5)})`;
};

function make(tag, className, attributes = {}) {
  const el = document.createElement(tag);
  el.className = className;
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  return el;
}
function drawSvg(tag, attributes = {}) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  return el;
}
function iconImage(name) {
  return make("img", "icon", { src: icon(name), alt: "", draggable: "false" });
}

// ---------- The easel's theme: by default the space's own colours, as the window has them
let space = { dark: true, backdrop: "", accent: "" };
let worn = "";
function wear() {
  const theirs = browserWindow().document.documentElement;
  const says = theirs.getAttribute("zen-should-be-dark-mode");
  const valueOf = (el, name) => (el && browserWindow().getComputedStyle(el).getPropertyValue(name).trim()) || "";
  space = {
    dark: theirs.hasAttribute("zia-light") ? false : says ? says === "true" : matchMedia("(prefers-color-scheme: dark)").matches,
    // (the space's gradient is on the element Zen paints it with; the window itself only has a grey)
    backdrop: valueOf(paintOf(theirs.ownerDocument), "--zen-main-browser-background") || valueOf(theirs, "--zen-main-browser-background") || "transparent",
    accent: valueOf(theirs, "--zen-primary-color") || "rgb(120, 120, 128)",
  };
  const look = lookOf(easel);
  const dress = dressOf(look, space);
  const now = JSON.stringify([dress, look.pattern, space.dark]);
  if (now === worn) {
    return;
  }
  worn = now;
  const wasDark = dark;
  dark = dress.dark;
  root.toggleAttribute("light", !dark);
  root.dataset.pattern = look.pattern;
  drawGrid();
  for (const name of ["backdrop", "veil", "accent"]) {
    root.style.setProperty(`--${name}`, dress[name]);
  }
  if (!still) {
    colorTab();
  }
  if (easel && dark !== wasDark) {
    render();
  }
}
const paintOf = (doc) => doc.getElementById("zen-browser-background");

// The tab's icon, in the easel's colour as a site's is in its own: a plain grey one left the open
// tab without the glow others have (it's taken from the icon), and looked asleep. As light as
// the sidebar needs, whatever the easel is.
const SQUIGGLE = "M2.2 6.6C3.6 4.4 6 2.2 7 3c1.300 1-3.600 5.500-2.700 6.500 1 1.100 5-4.900 6.300-3.900 1.200.9-3.100 5-2.200 6 .9.900 3.200-2.400 4.300-1.700.8.500-.1 1.700.3 2.100.300.300.700.200 1-.1";
function colorTab() {
  root.style.setProperty("--tab-light", space.dark ? 0.8 : 0.52);
  const swatch = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  swatch.fillStyle = getComputedStyle($("#tab-ink")).color;
  swatch.fillRect(0, 0, 1, 1);
  const [r, g, b] = swatch.getImageData(0, 0, 1, 1).data;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 16 16" fill="none" stroke="rgb(${r}, ${g}, ${b})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${SQUIGGLE}"/></svg>`;
  $("link[rel=icon]").href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

let followed = null; // the window whose colours these are, and what tells of their changing
let colors = null;
function followWindow() {
  const now = browserWindow();
  if (still || !now || now === followed) {
    return;
  }
  colors?.disconnect();
  followed = now;
  colors = new now.MutationObserver(() => requestAnimationFrame(wear));
  colors.observe(now.document.documentElement, { attributes: true, attributeFilter: ["style", "zia-light", "zen-should-be-dark-mode"] });
  const paint = paintOf(now.document);
  if (paint) {
    colors.observe(paint, { attributes: true, attributeFilter: ["style"] });
  }
  wear();
}

// ---------- Undo: the easel as it was before each step
const KEPT = ["title", "titleFont", "titleSize", "palette", "thumbnail", "look", "items"];
const snapshot = () => JSON.stringify(Object.fromEntries(KEPT.map((key) => [key, easel[key]])));

function step(before) {
  if (before !== snapshot()) {
    done.push(before);
    if (done.length > 200) {
      done.shift();
    }
    undone.length = 0;
    changed();
  }
}
function change(edit) {
  const before = snapshot();
  edit();
  step(before);
}
function travel(from, to) {
  if (!from.length) {
    return;
  }
  stopEditing();
  to.push(snapshot());
  const then = JSON.parse(from.pop());
  for (const key of KEPT) {
    easel[key] = then[key];
  }
  if (picked !== "title") {
    choose([...picks]);
  }
  wear();
  changed();
}
const undo = () => travel(done, undone);
const redo = () => travel(undone, done);

let saveTimer = 0;
let coverTimer = 0;
function changed() {
  page.changedAt = Date.now();
  render();
  showView();
  showLook();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
  clearTimeout(coverTimer);
  coverTimer = setTimeout(drawCover, 2500);
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  return store.save(easel, page).catch((err) => console.error("[Zia] Couldn't save the easel:", err));
}

// ---------- Where things are
const viewWidth = () => scroller.clientWidth / zoom;
const viewHeight = () => scroller.clientHeight / zoom;

function toWorld(event) {
  const box = canvas.getBoundingClientRect();
  return { x: (event.clientX - box.left) / zoom - half, y: (event.clientY - box.top) / zoom - rise };
}
function middleOfView() {
  return { x: (scroller.scrollLeft + scroller.clientWidth / 2) / zoom - half, y: (scroller.scrollTop + scroller.clientHeight / 2) / zoom - rise };
}

// Open on every side: room past the furthest things on it, which grows as they're put further out.
// Drawn for a picture of itself, only as much as is on it.
let widened = 0;
function sizeCanvas() {
  const boxes = easel.items.map(boundsOf);
  const [across, up] = still ? [60 + widened, widened] : [Math.max(ROOM, viewWidth()), Math.max(ROOM, viewHeight())];
  const now = Math.max(TITLE.width / 2, ...boxes.map((box) => Math.max(-box.x, box.x + box.w))) + across;
  const above = Math.max(0, ...boxes.map((box) => (still && box.y < 0 ? 60 : 0) - box.y)) + up;
  const below = Math.max(TITLE.top + titleBox.offsetHeight, ...boxes.map((box) => box.y + box.h)) + (still ? 60 + widened : up);
  canvas.style.width = `${now * 2 * zoom}px`;
  canvas.style.height = `${(above + below) * zoom}px`;
  world.style.transform = `translate(${now * zoom}px, ${above * zoom}px) scale(${zoom})`;
  over.style.transform = `translate(${now * zoom}px, ${above * zoom}px)`;
  // what's in view stays where it is as the room round it changes; at first, the title at the top
  const by = half ? [now - half, above - rise] : [now - viewWidth() / 2, above];
  half = now;
  rise = above;
  drawGrid();
  if (!still && (by[0] || by[1])) {
    scroller.scrollBy({ left: by[0] * zoom, top: by[1] * zoom, behavior: "instant" });
  }
}

// the pattern behind it all, from the middle out: the same numbers things snap to
const gridNow = () => gridOf(lookOf(easel).pattern, zoom);
function drawGrid() {
  const [across, down] = (gridNow() || [20, 20]).map((gap) => gap * zoom);
  canvas.style.setProperty("--across", across ? `${across}px` : "100%");
  canvas.style.setProperty("--down", `${down}px`);
  canvas.style.setProperty("--from", `${across ? (half * zoom) % across : 0}px`);
  canvas.style.setProperty("--fall", `${(rise * zoom) % down}px`);
}

// (in steps too small to see, at which each gap in the pattern is a whole number of sixtieths of a
// pixel. Firefox rounds it to one, and over the hundreds between the canvas's edge and its middle
// the dots would end up beside what's snapped to them)
let asked = 1; // before that's done, for a slow pinch to add up
function setZoom(to, at = null) {
  asked = clamp(to, 0.1, 4);
  const steps = asked < 0.4 ? 3000 : 600;
  const next = Math.round(asked * steps) / steps;
  if (next === zoom) {
    return;
  }
  const box = scroller.getBoundingClientRect();
  const x = at ? at.clientX - box.left : box.width / 2;
  const y = at ? at.clientY - box.top : box.height / 2;
  const point = { x: (scroller.scrollLeft + x) / zoom - half, y: (scroller.scrollTop + y) / zoom - rise };
  zoom = next;
  sizeCanvas();
  scroller.scrollLeft = (point.x + half) * zoom - x;
  scroller.scrollTop = (point.y + rise) * zoom - y;
  place();
  showView();
}

// all of it in view, or what's picked
function zoomToFit() {
  const boxes = picks.size ? pickedItems() : [boxOf("title"), ...easel.items];
  const box = around(boxes);
  setZoom(clamp(Math.min((scroller.clientWidth - 80) / box.w, (scroller.clientHeight - 80) / box.h), 0.1, picks.size ? 2 : 1));
  scroller.scrollLeft = (box.x + box.w / 2 + half) * zoom - scroller.clientWidth / 2;
  scroller.scrollTop = (box.y + box.h / 2 + rise) * zoom - scroller.clientHeight / 2;
}

// ---------- Drawing (the shapes themselves are shapes.js's)
const strokeOf = (item) => (WIDTHS[item.width] || WIDTHS.medium) * (item.type === "freehand" ? 1.6 : 1);

const FILLED = 0.75; // how solid a shape's fill is
function drawShape(el, item) {
  const color = colorOf(item.color);
  const width = strokeOf(item);
  const pen = { fill: "none", stroke: color, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" };
  const dash = dashOf(item.dash, width);
  const svg = drawSvg("svg", { width: item.w, height: item.h });
  const hollow = item.fill === "none";
  if (SOLIDS.has(item.type)) {
    const { area, edge, hatching } = solidOf(item, width);
    const fill = hollow ? null : item.fill && item.fill !== "same" ? colorOf(item.fill) : color;
    if (hollow) {
      svg.append(drawSvg("path", { d: area, class: "grip" }));
    } else if (hatching) {
      // (what's between the lines can still be taken hold of)
      svg.append(drawSvg("path", { d: area, fill: "transparent" }), drawSvg("path", { d: hatching, ...pen, stroke: fill, "stroke-width": Math.max(1, width * 0.6) }));
    } else {
      svg.append(drawSvg("path", { d: area, fill, "fill-opacity": FILLED }));
    }
    svg.append(drawSvg("path", { d: edge, ...pen, ...(dash ? { "stroke-dasharray": dash } : { "stroke-linejoin": item.round ? "round" : "miter" }) }));
  } else {
    const { path, ends } = LINES.has(item.type) ? lineOf(item) : { path: item.paths.map(smooth).join(""), ends: [] };
    // (a wider, unseen line under it, so a thin one is easy to take hold of)
    const line = drawSvg("path", { d: path, ...pen, ...(dash ? { "stroke-dasharray": dash } : {}) });
    svg.append(drawSvg("path", { d: path, class: "grip" }), line);
    svg.append(...ends.map((end) => drawSvg("path", { d: end.path, ...pen, ...(end.filled ? { fill: color } : {}) })));
    const label = LINES.has(item.type) && drawLabel(el, item);
    if (label) {
      // (the line stops for its label)
      const mask = drawSvg("mask", { id: `gap-${item.id}`, maskUnits: "userSpaceOnUse", x: -200, y: -200, width: item.w + 400, height: item.h + 400 });
      mask.append(drawSvg("rect", { x: -200, y: -200, width: item.w + 400, height: item.h + 400, fill: "#fff" }), drawSvg("rect", { ...label, rx: 4, fill: "#000" }));
      svg.prepend(mask);
      line.setAttribute("mask", `url(#gap-${item.id})`);
    }
  }
  el.toggleAttribute("hollow", hollow);
  const old = el.querySelector(":scope > svg");
  old ? old.replaceWith(svg) : el.prepend(svg);
  if (SOLIDS.has(item.type)) {
    const seen = hollow || (item.fillStyle && item.fillStyle !== "solid");
    drawWords(el, item, seen ? "" : inkOn(item.fill && item.fill !== "same" ? item.fill : item.color, FILLED));
  }
}

// ---------- The words in a shape or on a note, or an arrow's label: an element within the item's
// own. A text is all words, so there it's the item's.
const wordsOf = (which) => {
  const el = drawn.get(which);
  return which === "title" ? titleBox : el?.classList.contains("text") ? el : el?.querySelector(":scope > .words");
};
function drawWords(el, item, ink = "") {
  let words = el.querySelector(":scope > .words");
  if (!item.text && editing !== item.id) {
    words?.remove();
    return null;
  }
  if (!words) {
    words = make("div", "text words");
    el.append(words);
  }
  dressText(words, styleOf(item, "font"), styleOf(item, "size"));
  words.style.color = ink;
  words.style.textAlign = LINES.has(item.type) ? "center" : styleOf(item, "align");
  writeIn(words, item);
  return words;
}
function writeIn(words, item) {
  const now = JSON.stringify([item.text, item.marks]);
  if (editing !== item.id && words.written !== now) {
    drawLines(words, readLines(item.text || "", item.marks));
    words.written = now;
  }
}
// halfway along the line, and the box it takes up there
function drawLabel(el, item) {
  const words = drawWords(el, item);
  if (!words) {
    return null;
  }
  const way = wayOf(item);
  const lengths = way.slice(1).map((point, i) => Math.hypot(point[0] - way[i][0], point[1] - way[i][1]));
  let left = lengths.reduce((sum, one) => sum + one, 0) / 2;
  const at = Math.max(0, lengths.findIndex((length) => (left -= length) <= 0));
  const part = lengths[at] ? 1 + left / lengths[at] : 0;
  const [x, y] = [0, 1].map((axis) => way[at][axis] + (way[at + 1][axis] - way[at][axis]) * part);
  const [w, h] = [words.offsetWidth, words.offsetHeight];
  words.style.left = `${x - w / 2}px`;
  words.style.top = `${y - h / 2}px`;
  return { x: x - w / 2, y: y - h / 2, width: w, height: h };
}
// how tall a shape has to be for all that's written in it. (Its words keep to the box that fits
// in it: easel.css has the same shares.)
const ROOMY = { ellipse: 0.146, diamond: 0.25 };
function tallEnough(item) {
  const words = item.type !== "text" && !LINES.has(item.type) && HOLDERS.has(item.type) && wordsOf(item.id);
  if (!words?.firstElementChild) {
    return 0;
  }
  drawn.get(item.id).style.width = `${item.w}px`;
  const [first, last] = [words.firstElementChild, words.lastElementChild];
  return Math.ceil((last.offsetTop + last.offsetHeight - first.offsetTop) / (1 - 2 * (ROOMY[item.type] || 0))) + 2 * (item.type === "note" ? 14 : 8);
}
function drawNote(el, item) {
  el.style.background = colorOf(styleOf(item, "color"));
  drawWords(el, item, inkOn(styleOf(item, "color")));
}

function dressText(el, font, size) {
  el.dataset.font = FONTS.includes(font) ? font : "standard";
  el.style.fontSize = `${size}px`;
}

function drawText(el, item) {
  dressText(el, item.font, item.size);
  el.style.width = item.fixed ? `${item.w}px` : "";
  el.style.color = item.color ? colorOf(item.color) : "";
  el.style.textAlign = item.align || "";
  writeIn(el, item);
}

function drawPicture(el, item) {
  let img = el.querySelector(".frame > img");
  if (!img) {
    img = make("img", "", { draggable: "false" });
    const frame = make("div", "frame");
    frame.append(img);
    el.replaceChildren(frame);
  }
  // (all of it is there, as big as it'd be, and the frame shows the part that's kept)
  const crop = cropOf(item);
  const whole = { left: `${(-crop.x / crop.w) * 100}%`, top: `${(-crop.y / crop.h) * 100}%`, width: `${100 / crop.w}%`, height: `${100 / crop.h}%` };
  Object.assign(img.style, whole);
  let rest = el.querySelector(".rest");
  if (cropping !== item.id) {
    rest?.remove();
  } else {
    if (!rest) {
      rest = make("img", "rest", { src: store.pictureUrl(easel.id, item.file), alt: "", draggable: "false" });
      el.prepend(rest);
    }
    Object.assign(rest.style, whole);
  }
  const src = store.pictureUrl(easel.id, item.file);
  if (img.src !== src) {
    img.src = src;
  }
  img.alt = item.alt || "";
  el.toggleAttribute("round", !!item.round);
}

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (err) {
    return url;
  }
};
// a site's icon: the one kept with the item, or the one the browser has for the page
const siteIcon = (item) => (item.icon ? store.pictureUrl(easel.id, item.icon) : `page-icon:${item.url}`);
const VIDEO_HOSTS = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|twitch\.tv|dailymotion\.com)$/;

// ---------- Links to other easels: a card with the other's cover and name, as they are now
let others = []; // every easel, as the store's list has them
async function readOthers() {
  others = await store.list();
}
function drawEaselLink(el, item) {
  const other = others.find((one) => one.id === item.easel);
  const name = other?.title || "Deleted easel";
  const cover = other?.cover ? store.pictureUrl(other.id, other.cover) : "";
  const top = el.querySelector(".link-picture");
  let img = top.querySelector(".cover");
  if (!cover) {
    img?.remove();
  } else if (img?.src !== cover) {
    img ??= make("img", "cover", { alt: "", draggable: "false" });
    img.src = cover;
    top.append(img);
  }
  el.querySelector(".site").src = icon("easel");
  el.querySelector(".name").textContent = name;
  el.querySelector("[data-act=open]").hidden = !other;
  el.title = name;
}

function drawLink(el, item) {
  if (!el.firstChild) {
    const bar = make("div", "link-bar");
    const open = make("button", "chip", { "aria-label": "Open", "data-act": "open" });
    open.append(iconImage("open"));
    bar.append(make("img", "site", { alt: "", draggable: "false" }), make("span", "name"), open);
    el.append(make("div", "link-picture"), bar);
  }
  if (item.easel) {
    drawEaselLink(el, item);
    return;
  }
  const top = el.querySelector(".link-picture");
  if (item.file && !top.querySelector(".cover")) {
    top.append(make("img", "cover", { src: store.pictureUrl(easel.id, item.file), alt: "", draggable: "false" }));
  }
  if (VIDEO_HOSTS.test(hostOf(item.url)) && !top.querySelector(".video")) {
    const video = make("div", "video");
    video.append(iconImage("play"));
    top.append(video);
  }
  el.querySelector(".site").src = siteIcon(item);
  el.querySelector(".name").textContent = item.title || hostOf(item.url);
  el.title = `${item.title || hostOf(item.url)}\n${item.url}`;
}

function drawCapture(el, item) {
  if (!el.firstChild) {
    const bar = make("div", "capture-bar");
    const live = make("button", "chip", { "data-act": "live" });
    live.append(iconImage("play"));
    const open = make("button", "chip", { "aria-label": "Open", "data-act": "open" });
    open.append(iconImage("open"));
    bar.append(make("img", "site", { alt: "", draggable: "false" }), make("span", "name"), live, open);
    el.append(make("div", "capture-view"), bar);
  }
  const view = el.querySelector(".capture-view");
  let img = view.querySelector("img");
  if (!img) {
    img = make("img", "", { src: store.pictureUrl(easel.id, item.file), draggable: "false" });
    view.append(img);
  }
  img.alt = item.alt || item.title || "";
  el.querySelector(".site").src = siteIcon(item);
  el.querySelector(".name").textContent = item.title || hostOf(item.url);
  const live = el.querySelector("[data-act=live]");
  live.hidden = !item.area;
  live.setAttribute("aria-label", item.live ? "Show screenshot" : "Show live website");
  const wants = icon(item.live ? "pause" : "play");
  if (live.firstChild.getAttribute("src") !== wants) {
    live.firstChild.setAttribute("src", wants);
  }
}

const DRAW = {
  rectangle: drawShape, ellipse: drawShape, diamond: drawShape, arrow: drawShape, line: drawShape, freehand: drawShape,
  note: drawNote, text: drawText, image: drawPicture, link: drawLink, capture: drawCapture,
};

function render() {
  root.dataset.tool = tool;
  document.title = easel.title || store.UNTITLED;
  dressText(titleBox, easel.titleFont, easel.titleSize || TITLE.size);
  if (editing !== "title" && titleBox.textContent !== easel.title) {
    titleBox.textContent = easel.title;
  }
  const here = new Set(easel.items.map((item) => item.id));
  for (const [which, el] of drawn) {
    if (!here.has(which)) {
      el.remove();
      drawn.delete(which);
    }
  }
  const paint = (item, index) => {
    let el = drawn.get(item.id);
    // (a link that turned out to be a picture is made anew)
    if (el && !el.classList.contains(item.type)) {
      el.remove();
      el = null;
    }
    if (!el) {
      el = make("div", `item ${item.type}`, { "data-id": item.id });
      drawn.set(item.id, el);
      world.append(el);
    }
    // (stacked by z-index: moved about in the page, a live website would load again)
    el.style.zIndex = index + 1;
    el.style.left = `${item.x}px`;
    el.style.top = `${item.y}px`;
    if (item.type !== "text") {
      el.style.width = `${item.w}px`;
      el.style.height = `${item.h}px`;
    }
    el.style.rotate = item.turn ? `${item.turn}deg` : "";
    el.style.opacity = item.opacity ? item.opacity / 100 : "";
    el.toggleAttribute("locked", !!item.locked);
    DRAW[item.type](el, item);
    if (item.type === "text") {
      item.w = el.offsetWidth;
      item.h = el.offsetHeight;
    } else if (item.h < tallEnough(item)) {
      item.h = tallEnough(item);
      el.style.height = `${item.h}px`;
      DRAW[item.type](el, item);
    }
  };
  // (lines last: they go to where the others are, and a text's size is known once it's drawn)
  easel.items.forEach((item, index) => !LINES.has(item.type) && paint(item, index));
  stick();
  easel.items.forEach((item, index) => LINES.has(item.type) && paint(item, index));
  sizeCanvas();
  place();
}

// ---------- Over the canvas: the outline and handles of what's picked, its colours or text
// buttons, and the guides
let guides = [];

function boxOf(which) {
  if (which === "title") {
    return { x: -TITLE.width / 2, y: TITLE.top, w: TITLE.width, h: titleBox.offsetHeight };
  }
  return itemOf(which);
}
const RESIZES = new Set(["image", "rectangle", "ellipse", "diamond", "freehand", "capture", "text", "note"]);
const ALL_EDGES = ["n", "e", "s", "w"];
const FROM_EDGES = { rectangle: ALL_EDGES, ellipse: ALL_EDGES, diamond: ALL_EDGES, note: ALL_EDGES, text: ["e", "w"] };

function put(el, { x, y, w, h, turn }) {
  el.style.rotate = turn ? `${turn}deg` : "";
  el.style.left = `${x * zoom}px`;
  el.style.top = `${y * zoom}px`;
  if (w !== undefined) {
    el.style.width = `${w * zoom}px`;
    el.style.height = `${h * zoom}px`;
  }
  return el;
}

function place() {
  if (still) {
    return;
  }
  // (nothing left to set the look of: next time something's picked, it's only picked)
  optionsOpen &&= picked === "title" || styled().length > 0 || !!drag;
  for (const [which, el] of drawn) {
    el.toggleAttribute("picked", picks.has(which));
  }
  const parts = [];
  const box = picked && boxOf(picked);
  if (box) {
    const type = picked === "title" ? "text" : box.type;
    const outline = put(make("div", `outline ${type}`), box);
    outline.toggleAttribute("cropping", !!cropping);
    for (const edge of cropping ? ALL_EDGES : FROM_EDGES[picked === "title" ? "" : type] || []) {
      outline.append(make("div", "edge", { "data-grab": edge }));
    }
    if (RESIZES.has(type)) {
      for (const corner of ["nw", "ne", "sw", "se"]) {
        outline.append(make("div", "corner", picked === "title" ? { "data-at": corner } : { "data-at": corner, "data-grab": corner }));
      }
    }
    if (LINES.has(type)) {
      const way = wayOf(box);
      for (const [end, [x, y]] of [["start", way[0]], ["end", way.at(-1)]]) {
        const dot = make("div", "corner tip", { "data-grab": end });
        dot.style.left = `${x * zoom}px`;
        dot.style.top = `${y * zoom}px`;
        outline.append(dot);
      }
    } else if (picked !== "title" && !box.live && !cropping) {
      outline.append(turner());
    }
    parts.push(outline);
    if (picked === "title" && optionsOpen) {
      parts.push(textButtons(box));
    }
  } else if (picks.size > 1) {
    const items = pickedItems();
    parts.push(...items.map((item) => put(make("div", "outline one"), item)));
    const outline = put(make("div", "outline many"), around(items));
    for (const corner of ["nw", "ne", "sw", "se"]) {
      outline.append(make("div", "corner", { "data-at": corner, "data-grab": corner }));
    }
    outline.append(turner());
    parts.push(outline);
  }
  // (what an end would stick to, let go there)
  for (const { id: which } of (drag?.tied || []).filter(Boolean)) {
    parts.push(put(make("div", `outline tied ${itemOf(which).type}`), itemOf(which)));
  }
  if (drag?.kind === "marquee" && drag.box) {
    parts.push(put(make("div", "marquee"), drag.box));
  }
  for (const guide of guides) {
    const upright = guide.axis === "x";
    parts.push(put(make("div", `guide ${upright ? "upright" : "level"}`), upright ? { x: guide.at, y: guide.from, w: 0, h: guide.to - guide.from } : { x: guide.from, y: guide.at, w: guide.to - guide.from, h: 0 }));
  }
  over.replaceChildren(...parts);
  showStyle();
  placeOptions();
  placeLives();
}

// ---------- The Style button goes beside what's picked, and its panel beyond it. Whichever side has
// room, and least on it: the right if there's nothing in it. (With a tool in hand and nothing
// picked there's nothing to be beside, so it's on the toolbar.)
const ASIDE = { gap: 16, button: 36, between: 6, panel: 218, edge: 8, top: 16, bottom: 70 };
const aside = $("#aside");
aside.append(glyph("style"));
aside.addEventListener("mousedown", (event) => event.preventDefault());
aside.addEventListener("click", toggleOptions);
let sided = { of: "", side: "right" }; // the side it's on, and what it's beside

function placeOptions() {
  const onBar = bar.querySelector("[data-act=style]");
  onBar.hidden = picked === "title" || !styled().length || picks.size > 0;
  const things = picked === "title" ? [boxOf("title")] : pickedItems();
  const [wide, tall] = [scroller.clientWidth, scroller.clientHeight];
  const seen = ({ x, y, w, h }) => ({
    left: (x + half) * zoom - scroller.scrollLeft, top: (y + rise) * zoom - scroller.scrollTop,
    right: (x + w + half) * zoom - scroller.scrollLeft, bottom: (y + h + rise) * zoom - scroller.scrollTop,
  });
  const at = things.length ? seen(around(things)) : null;
  // (out of the way while it's moved or sized, and gone with it when it's scrolled out of sight)
  const away = !!at && ((!!drag && drag.kind !== "pan") || at.right < 0 || at.left > wide || at.bottom < 0 || at.top > tall);
  aside.hidden = !at || away;
  stylePanel.toggleAttribute("away", away);
  for (const button of [onBar, aside]) {
    button.setAttribute("aria-pressed", optionsOpen);
  }
  if (!at) {
    sided.of = "";
    for (const name of ["left", "top", "bottom"]) {
      stylePanel.style.removeProperty(name);
    }
    return;
  }
  if (away) {
    // (let go of somewhere else, its side is chosen again)
    sided.of = drag ? "" : sided.of;
    return;
  }

  const { gap, button, between, panel, edge, top, bottom } = ASIDE;
  const open = !stylePanel.hidden;
  const y = clamp(at.top, top, Math.max(top, tall - bottom - button));
  const high = Math.max(button, open ? stylePanel.offsetHeight : 0);
  const spot = (side, width) => (side === "right" ? { left: at.right + gap, right: at.right + gap + width } : { left: at.left - gap - width, right: at.left - gap });
  const fits = (side, width) => spot(side, width).left >= edge && spot(side, width).right <= wide - edge;
  const all = button + between + panel;
  // (it keeps to its side as the canvas is scrolled, while there's room there)
  const of = picked || [...picks].join();
  if (sided.of !== of || !fits(sided.side, open ? all : button)) {
    const others = easel.items.filter((item) => !picks.has(item.id)).map((item) => seen(boundsOf(item)));
    const covers = (side, width, height) => {
      const { left, right } = spot(side, width);
      return others.reduce((sum, one) => sum + Math.max(0, Math.min(right, one.right) - Math.max(left, one.left)) * Math.max(0, Math.min(y + height, one.bottom) - Math.max(y, one.top)), 0);
    };
    // what's worst first: no room for the button, none for the panel, then what each would cover
    const against = (side) => [!fits(side, button), !fits(side, all), covers(side, button, button), covers(side, all, high)].map(Number);
    const [right, left] = [against("right"), against("left")];
    const differs = right.findIndex((much, i) => Math.abs(much - left[i]) > 0.5);
    sided = { of, side: differs >= 0 && right[differs] > left[differs] ? "left" : "right" };
  }
  const { side } = sided;
  // (no room on either side: over the thing itself, by its edge)
  const x = clamp(spot(side, button).left, edge, Math.max(edge, wide - edge - button));
  aside.style.left = `${x}px`;
  aside.style.top = `${y}px`;
  if (open) {
    const beyond = side === "right" ? x + button + between : x - between - panel;
    const within = side === "right" ? x - between - panel : x + button + between;
    const inView = (left) => left >= edge && left + panel <= wide - edge;
    stylePanel.style.left = `${inView(beyond) || !inView(within) ? clamp(beyond, edge, Math.max(edge, wide - edge - panel)) : within}px`;
    stylePanel.style.top = `${clamp(y, top, Math.max(top, tall - bottom - high))}px`;
    stylePanel.style.bottom = "auto";
  }
}

// what's taken hold of to turn it
const turner = () => make("div", "corner turner", { "data-grab": "turn", title: "Rotate (double-click to straighten)" });

function textButtons(box) {
  const pill = make("div", "pill", { role: "toolbar", "aria-label": "Text" });
  for (const [act, label] of [["bigger", "Bigger"], ["font", "Font"], ["smaller", "Smaller"]]) {
    const button = make("button", "", { "data-act": act, "aria-label": label });
    if (act === "font") {
      button.textContent = "Aa";
      button.dataset.font = (picked === "title" ? easel.titleFont : box.font) || "standard";
    } else {
      button.append(iconImage(act === "bigger" ? "plus" : "minus"));
    }
    pill.append(button);
  }
  put(pill, { x: box.x, y: box.y });
  // (kept in view beside a box that starts at the page's edge)
  const room = (box.x + half) * zoom - scroller.scrollLeft;
  pill.style.marginInlineStart = `${-Math.min(48, Math.max(0, room - 4))}px`;
  return pill;
}

over.addEventListener("mousedown", (event) => {
  // (typing goes on as the text's buttons are pressed)
  if (event.target.closest("button")) {
    event.preventDefault();
  }
});
over.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }
  change(() => {
    const isTitle = picked === "title";
    const owner = isTitle ? easel : itemOf(picked);
    const [font, size] = isTitle ? ["titleFont", "titleSize"] : ["font", "size"];
    if (button.dataset.act === "font") {
      owner[font] = FONTS[(FONTS.indexOf(owner[font] || "standard") + 1) % FONTS.length];
    } else {
      const by = button.dataset.act === "bigger" ? TEXT.step : -TEXT.step;
      owner[size] = clamp((owner[size] || TITLE.size) + by, isTitle ? 14 : TEXT.min, TEXT.max);
    }
  });
});

function pick(which) {
  if (editing && editing !== which) {
    stopEditing();
  }
  choose(which);
  place();
}

// ---------- The Style panel: how what's picked looks, or what the tool in hand will draw
const PEN = "zia.easels.pen";
const stylePanel = $("#style");
const lookPanel = $("#look");
let adjusting = null; // the easel before a slider or a color began to be dragged

// what each kind of thing was last given, for the next one drawn
const pen = (() => {
  try {
    return JSON.parse(Services.prefs.getStringPref(PEN, "{}")) || {};
  } catch (err) {
    return {};
  }
})();
const penOf = (type) => ({ ...(FIRST_COLOR[type] ? { color: FIRST_COLOR[type] } : {}), ...pen[type] });

// what the panel is for: the items picked, or one yet to be drawn
const styled = () => (picks.size ? pickedItems() : PASSING.has(tool) || tool === "image" ? [] : [{ type: tool, ...penOf(tool) }]);

// Picking something is for moving it or writing in it, so how it looks waits for the Style button
function toggleOptions() {
  optionsOpen = !optionsOpen;
  place();
}

let styleShown = "";
function showStyle() {
  // (as it was while something's dragged)
  if (adjusting || drag || !easel) {
    return;
  }
  const items = optionsOpen ? styled() : [];
  const keys = new Set(items.flatMap(canOf));
  if (!picks.size) {
    // (made of a text that's there)
    keys.delete("list");
    keys.delete("format");
  }
  const value = (key) => {
    if (typing && (key === "list" || key === "format")) {
      return key === "list" ? typing.kind() : typing.isBold();
    }
    const all = items.filter((item) => canOf(item).includes(key)).map((item) => styleOf(item, key));
    return all.every((one) => one === all[0]) ? all[0] : undefined;
  };
  const what = {
    keys, value, count: picks.size, grouped: picks.size > 0 && isGroup(),
    paint: { colorOf, dark, names: COLOR_NAMES }, typing: !!typing, crops: !!picked && itemOf(picked)?.type === "image",
  };
  const now = JSON.stringify([[...keys].map((key) => [key, value(key)]), what.count, what.grouped, what.typing, what.crops, dark, easel.palette]);
  stylePanel.hidden = !items.length || !(keys.size || picks.size);
  if (stylePanel.hidden || now === styleShown) {
    return;
  }
  styleShown = now;
  refill(stylePanel, styleRows(what));
}
// (the keyboard stays where it was in a panel that's drawn again)
function refill(panel, rows) {
  const { set, value, look, act } = panel.contains(document.activeElement) ? document.activeElement.dataset : {};
  const top = panel.scrollTop;
  panel.replaceChildren(...rows);
  panel.scrollTop = top;
  if (set || look || act) {
    [...panel.querySelectorAll("button, input")].find((one) => one.dataset.set === set && one.dataset.value === value && one.dataset.look === look && one.dataset.act === act)?.focus({ preventScroll: true });
  }
}

// a list made of the lines being typed in, or of all of what's picked
function setList(kind) {
  if (typing) {
    typing.list(kind);
  } else {
    change(() => {
      for (const item of listable()) {
        item.text = asList(item.text, kind);
      }
    });
  }
}
const listable = () => pickedItems().filter((item) => item.text && canOf(item).includes("list"));
const written = () => pickedItems().filter((item) => item.text && canOf(item).includes("format"));
function embolden() {
  if (typing) {
    typing.embolden();
    showStyle();
    return;
  }
  const items = written();
  const on = !items.every((item) => isBold(item.text, item.marks));
  change(() => items.forEach((item) => setMarks(item, boldened(item.text, item.marks, on))));
}
function setMarks(item, marks) {
  if (marks.length) {
    item.marks = marks;
  } else {
    delete item.marks;
  }
}
// the words picked out made a link, or the link the caret's in changed
async function linkWords() {
  const mine = typing;
  if (!mine) {
    return;
  }
  const link = mine.link();
  const answer = await ask({ title: "Link", text: "The address these words go to. Leave it empty for no link.", field: link.url, confirm: "Save" });
  if (typing !== mine) {
    return;
  }
  const typedIt = answer?.trim();
  const url = typedIt && webAddress(/^[a-z][a-z0-9+.-]*:/i.test(typedIt) ? typedIt : `https://${typedIt}`);
  mine.setLink(link, answer === null || (typedIt && !url) ? null : url || "");
}
function setStyle(key, value, live = false) {
  if (key === "list") {
    setList(value);
    return;
  }
  const before = adjusting ?? snapshot();
  const items = pickedItems().filter((item) => canOf(item).includes(key));
  for (const item of items) {
    item[key] = value;
  }
  if (live) {
    adjusting = before;
    render();
    return;
  }
  adjusting = null;
  const types = picks.size ? new Set(items.map((item) => item.type)) : canOf({ type: tool }).includes(key) ? [tool] : [];
  for (const type of types) {
    pen[type] = { ...pen[type], [key]: value };
  }
  Services.prefs.setStringPref(PEN, JSON.stringify(pen));
  step(before);
  showStyle();
  placeOptions();
}

for (const panel of [stylePanel, lookPanel]) {
  panel.addEventListener("mousedown", (event) => {
    // (typing goes on, and the canvas keeps the keys)
    if (event.target.closest("button")) {
      event.preventDefault();
    }
  });
}
stylePanel.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button?.dataset.set) {
    setStyle(button.dataset.set, JSON.parse(button.dataset.value));
  } else if (button) {
    ACTS[button.dataset.act]();
  }
});
const inputValue = (input) => (input.type === "range" ? Number(input.value) : input.value);
stylePanel.addEventListener("input", (event) => {
  setStyle(event.target.dataset.set, inputValue(event.target), true);
  const number = event.target.closest(".row").querySelector("output");
  if (number) {
    number.textContent = `${event.target.value}%`;
  }
});
stylePanel.addEventListener("change", (event) => setStyle(event.target.dataset.set, inputValue(event.target)));

const ACTS = {
  bold: embolden, link: linkWords, crop: () => startCropping(picked),
  duplicate, trash: removePicked, group: groupPicked, ungroup: ungroupPicked, lock: lockPicked,
  back: () => restack("back"), backward: () => restack("backward"), forward: () => restack("forward"), front: () => restack("front"),
  ...Object.fromEntries(["alignLeft", "alignCenter", "alignRight", "alignTop", "alignMiddle", "alignBottom", "spreadAcross", "spreadDown"].map((name) => [name, () => lineUp(name)])),
};

// ---------- The Theme panel
const LOOK = "zia.easels.look";
function toggleLook(open = lookPanel.hidden) {
  lookPanel.hidden = !open;
  bar.querySelector("[data-act=theme]").setAttribute("aria-pressed", open);
  if (open) {
    showLook();
  }
  placeLives();
}
function showLook() {
  if (lookPanel.hidden || adjusting) {
    return;
  }
  const look = lookOf(easel);
  const first = JSON.stringify(lookOf({ look: store.firstLook() }));
  refill(lookPanel, lookRows({ look, space, palette: easel.palette === "chill" ? "chill" : "vibrant", gridSnap: snapsToGrid(), isFirst: first === JSON.stringify(look) }));
}
function setLook(key, value, live = false) {
  if (key === "gridSnap") {
    easel.gridSnap = value;
    if (!value || gridNow()) {
      save();
      return;
    }
    // (nothing's drawn to snap to: dots, then)
    [key, value] = ["pattern", "dots"];
  }
  const before = adjusting ?? snapshot();
  if (key === "palette") {
    easel.palette = value;
  } else {
    // (a color of your own is picked by choosing it)
    easel.look = { ...lookOf(easel), [key]: value, ...(key === "paper" ? { theme: "own" } : {}) };
  }
  wear();
  if (live) {
    adjusting = before;
    return;
  }
  adjusting = null;
  step(before);
  showLook();
}
lookPanel.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button?.dataset.look) {
    setLook(button.dataset.look, button.dataset.value);
  } else if (button?.dataset.act === "firstLook") {
    Services.prefs.setStringPref(LOOK, JSON.stringify(lookOf(easel)));
    showLook();
  }
});
lookPanel.addEventListener("input", (event) => event.target.type === "color" && setLook("paper", event.target.value, true));
lookPanel.addEventListener("change", (event) => setLook(event.target.dataset.look, event.target.type === "checkbox" ? event.target.checked : event.target.value));
document.addEventListener("pointerdown", (event) => {
  if (!lookPanel.hidden && !event.target.closest("#look, #tools")) {
    toggleLook(false);
  }
}, true);

// ---------- Undo, redo and zoom, in the other corner
const view = $("#view");
for (const [act, label] of [["undo", "Undo"], ["redo", "Redo"], [], ["zoomOut", "Zoom out", "minus"], ["zoom", "Back to 100%"], ["zoomIn", "Zoom in", "plus"], ["fit", "Zoom to fit"]]) {
  if (!act) {
    view.append(make("span", "line"));
    continue;
  }
  const button = make("button", act === "zoom" ? "tool number" : "tool", { "data-act": act, "aria-label": label, title: label });
  if (act !== "zoom") {
    button.append(glyph({ zoomOut: "minus", zoomIn: "plus" }[act] || act));
  }
  view.append(button);
}
function showView() {
  view.querySelector("[data-act=zoom]").textContent = `${Math.round(zoom * 100)}%`;
  view.querySelector("[data-act=undo]").disabled = !done.length;
  view.querySelector("[data-act=redo]").disabled = !undone.length;
}
view.addEventListener("mousedown", (event) => event.preventDefault());
view.addEventListener("click", (event) => {
  const acts = { undo, redo, zoomOut: () => setZoom(zoom / 1.25), zoomIn: () => setZoom(zoom * 1.25), zoom: () => setZoom(1), fit: zoomToFit };
  acts[event.target.closest("button")?.dataset.act]?.();
});

// ---------- The toolbar
const bar = $("#tools");
const FILES = new Set(["arrow"]); // (whose icon is a file, though there's a smaller one by the name)
for (const [name, label, key] of TOOLS) {
  const button = make("button", "tool", { "data-tool": name, "aria-label": label, title: `${label} (${key.toUpperCase()})` });
  button.append(hasGlyph(name) && !FILES.has(name) ? glyph(name) : iconImage(name));
  if (name !== "pointer") {
    const hint = make("span", "key", { "aria-hidden": "true" });
    hint.textContent = key;
    button.append(hint);
  }
  bar.append(button);
}
bar.append(make("span", "line"));
for (const [act, label, name] of [["keep", "Keep the tool after drawing (Q)", "lock"], ["duplicate", "Duplicate", "duplicate"], ["theme", "Theme and background", "theme"], ["style", "Style options", "style"]]) {
  const button = make("button", "tool", { "data-act": act, "aria-label": label, title: label });
  button.append(glyph(name));
  bar.append(button);
}
bar.addEventListener("mousedown", (event) => event.preventDefault());
const BAR = {
  duplicate,
  theme: () => toggleLook(),
  keep() {
    keepTool = !keepTool;
    showTool();
  },
  style: toggleOptions,
};
bar.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button?.dataset.act) {
    BAR[button.dataset.act]();
  } else if (button) {
    useTool(button.dataset.tool);
  }
});

function useTool(name) {
  stopEditing();
  stopCropping();
  stroke = null;
  if (name === "image") {
    $("#file").click();
    name = "pointer";
  }
  tool = name;
  if (tool !== "pointer" && tool !== "hand") {
    choose(null);
  }
  showTool();
  place();
}
function showTool() {
  root.dataset.tool = tool;
  for (const button of bar.querySelectorAll("[data-tool]")) {
    button.setAttribute("aria-pressed", button.dataset.tool === tool);
  }
  bar.querySelector("[data-act=keep]").setAttribute("aria-pressed", keepTool);
}
$("#file").addEventListener("change", (event) => {
  addPictures([...event.target.files]);
  event.target.value = "";
});

// ---------- Text
function startEditing(which, select = false) {
  choose(which);
  if (editing !== which) {
    stopEditing();
    editing = which;
    startEditing.before = snapshot();
    const item = itemOf(which);
    if (item && !wordsOf(which)) {
      DRAW[item.type](drawn.get(which), item); // (with somewhere to write)
    }
  }
  const el = wordsOf(which);
  if (!el.hasAttribute("contenteditable")) {
    el.setAttribute("contenteditable", "plaintext-only");
    if (which !== "title") {
      typing = typeIn(el, { text: itemOf(which).text || "", marks: itemOf(which).marks }, (text, marks) => typed(itemOf(which), text, marks));
    }
    // (a snapshot's title or text is the element's while it's typed in)
  }
  place();
  el.focus({ preventScroll: true });
  if (select) {
    getSelection().selectAllChildren(el);
  }
}

const typedIn = (el) => el.innerText.replace(/\n$/, "");

function stopEditing() {
  if (!editing) {
    return;
  }
  const which = editing;
  const el = wordsOf(which);
  const before = startEditing.before;
  const { text, marks } = typing?.stop() || {};
  editing = null;
  typing = null;
  el.removeAttribute("contenteditable");
  getSelection().removeAllRanges();
  if (which === "title") {
    easel.title = typedIn(el).trim() || store.UNTITLED;
  } else {
    const item = itemOf(which);
    item.text = text;
    setMarks(item, marks);
    el.written = null;
    if (isBlank(text) && item.type === "text") {
      easel.items = easel.items.filter((one) => one !== item);
      choose(null);
    } else if (isBlank(text)) {
      delete item.text;
      delete item.marks;
    }
  }
  scroller.focus({ preventScroll: true });
  step(before);
  render();
}

world.addEventListener("input", () => {
  if (editing === "title") {
    easel.title = typedIn(titleBox).trim() || store.UNTITLED;
    document.title = easel.title;
    place();
    saveSoon();
  }
});
function typed(item, text, marks) {
  item.text = text;
  setMarks(item, marks);
  render();
  saveSoon();
}
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
}
// (what kind of list the caret's in, as it moves)
document.addEventListener("selectionchange", () => typing && optionsOpen && showStyle());

function addText(at, { text, marks = [] } = { text: "" }) {
  const item = { id: store.newId(), type: "text", x: at.x, y: at.y - 14, w: 240, h: 27, text, size: TEXT.size, font: "standard", ...penOf("text") };
  setMarks(item, marks);
  if (text) {
    change(() => easel.items.push(item));
    pick(item.id);
    return;
  }
  // (nothing typed, nothing added: its step is the typing's)
  const before = snapshot();
  easel.items.push(item);
  render();
  startEditing(item.id);
  startEditing.before = before;
}

// ---------- Pointer: picking, moving, resizing and drawing
let drag = null;
let stroke = null; // the drawing under way with the pen, taking each stroke near it
const NEAR = 120;

// (the press is the canvas's own: it's the mouse event that would move the focus, off a text just
// begun, and stopping this one doesn't stop that)
let held = false;
scroller.addEventListener("mousedown", (event) => held && event.preventDefault());

scroller.addEventListener("pointerdown", (event) => {
  held = false;
  const pans = event.button === 1 || (event.button === 0 && (spaceHeld || tool === "hand"));
  if ((event.button !== 0 && !pans) || event.target.closest(".pill")) {
    return;
  }
  // (the scrollbars)
  const area = scroller.getBoundingClientRect();
  if (event.clientX - area.left > scroller.clientWidth || event.clientY - area.top > scroller.clientHeight) {
    return;
  }
  const at = toWorld(event);
  if (pans) {
    drag = { kind: "pan", from: { x: scroller.scrollLeft + event.clientX, y: scroller.scrollTop + event.clientY } };
    root.setAttribute("panning", "");
    hold(event);
    return;
  }
  if (tool === "eraser") {
    drag = { kind: "erase", gone: new Set(), before: snapshot() };
    hold(event);
    erase(event);
    return;
  }
  const grab = event.target.closest("[data-grab]")?.dataset.grab;
  // (what's locked is part of the canvas)
  const el = event.target.closest(".item:not([locked]), #title");
  const which = el === titleBox ? "title" : el?.dataset.id;

  if (tool === "pointer") {
    if (event.target.closest("button")) {
      return;
    }
    if (cropping) {
      if (grab || which === cropping) {
        drag = { kind: "crop", at, grab, from: structuredClone(itemOf(cropping)), before: snapshot() };
        hold(event);
        return;
      }
      stopCropping();
    }
    // (a to-do's box: ticked, and the text left as it was, picked or not)
    // (locked or not: a list that's pinned down is still one to work through)
    const listed = event.target.closest(".item")?.dataset.id;
    const box = grab || event.shiftKey ? -1 : tickAt(listed, at);
    if (box >= 0) {
      held = true;
      if (editing === listed) {
        typing.tick(box);
      } else {
        stopEditing();
        change(() => (itemOf(listed).text = ticked(itemOf(listed).text, box)));
      }
      return;
    }
    const web = event.target.closest(".web")?.dataset.url;
    if (editing && editing === which && !grab) {
      // (by the words, in what they're in: the typing goes on)
      held = !event.target.closest(".text");
      if (web && isFree(event)) {
        held = true;
        browserWindow().ZiaEasels.openLink(web);
      }
      return;
    }
    if (grab) {
      const items = pickedItems();
      const from = picked ? structuredClone(itemOf(picked)) : around(items);
      // (taken hold of a little off the edge, it doesn't jump to the pointer)
      const on = upright(at, from);
      const slip = grab === "start" || grab === "end" ? { x: 0, y: 0 } : { x: grab.includes("e") ? on.x - from.x - from.w : on.x - from.x, y: grab.includes("s") ? on.y - from.y - from.h : on.y - from.y };
      drag = { kind: grab === "turn" ? "turn" : "resize", at, grab, from, slip, items: structuredClone(items), before: snapshot() };
    } else if (which && which !== "title" && event.shiftKey) {
      const group = itemOf(which).group;
      const those = easel.items.filter((item) => item.id === which || (group && item.group === group)).map((item) => item.id);
      pick(picks.has(which) ? [...picks].filter((one) => !those.includes(one)) : [...picks, ...those]);
      held = true;
      scroller.focus({ preventScroll: true });
      return;
    } else if (which && which !== "title") {
      const again = picked === which;
      if (!picks.has(which)) {
        pick(which);
      }
      drag = { kind: "move", at, which, copies: event.altKey, from: around(pickedItems()), was: placesOf(pickedItems()), before: snapshot(), again, web: event.altKey ? null : web };
    } else {
      // (the title's box is far wider than its words: a drag from there is one from the canvas, and
      // only a click goes into it)
      stopEditing();
      drag = { kind: "marquee", at, title: which === "title", kept: event.shiftKey ? [...picks] : [] };
      pick(drag.kept);
    }
  } else if (tool === "text") {
    held = true;
    tool = "pointer";
    showTool();
    addText(at);
    return;
  } else {
    const from = tool === "freehand" ? at : onGrid(at, event);
    drag = { kind: "draw", at: from, points: [[from.x, from.y]], startTie: LINES.has(tool) ? tieAt(at, event) : null, before: snapshot() };
  }
  hold(event);
});
// which line of a text has its box at a point, or -1
function tickAt(which, at) {
  const item = itemOf(which);
  const words = item?.text && wordsOf(which);
  if (!words) {
    return -1;
  }
  const on = upright(at, item);
  const [left, top] = item.type === "text" ? [0, 0] : [words.offsetLeft, words.offsetTop];
  return boxAt(words, on.x - item.x - left, on.y - item.y - top);
}
function hold(event) {
  held = true;
  scroller.focus({ preventScroll: true });
  scroller.setPointerCapture(event.pointerId);
  drag.pointer = event;
}
const placesOf = (items) => new Map(items.map(({ id: which, x, y }) => [which, { x, y }]));

// (Cmd or Ctrl held: moved freely)
const isFree = (event) => (isMac ? event.metaKey : event.ctrlKey);
// To the dots or lines that are drawn, and only those: a plain easel has nothing to snap to, and
// a lined one only its lines, so things stay where they are across.
const snapsToGrid = () => !!easel.gridSnap && !!gridNow();
const onGrid = (at, event) => {
  if (!snapsToGrid() || isFree(event)) {
    return at;
  }
  const [x, y] = gridNow().map((gap, i) => (gap ? Math.round([at.x, at.y][i] / gap) * gap : [at.x, at.y][i]));
  return { x, y };
};

scroller.addEventListener("pointermove", (event) => {
  if (!drag) {
    return;
  }
  drag.pointer = event;
  const at = toWorld(event);
  if (!drag.moved && Math.hypot(event.clientX - (drag.x ??= event.clientX), event.clientY - (drag.y ??= event.clientY)) < 3 && drag.kind !== "draw") {
    return;
  }
  drag.moved = true;
  if (drag.kind === "move") {
    move(at, event);
  } else if (drag.kind === "resize") {
    resize(at, event);
  } else if (drag.kind === "crop") {
    crop(at);
  } else if (drag.kind === "turn") {
    turnTo(at, event);
  } else if (drag.kind === "pan") {
    scroller.scrollTo({ left: drag.from.x - event.clientX, top: drag.from.y - event.clientY, behavior: "instant" });
  } else if (drag.kind === "erase") {
    erase(event);
  } else if (drag.kind === "marquee") {
    sweepUp(at);
  } else {
    draw(at, event);
  }
});

// everything the box dragged out touches, and what was picked before with Shift held
function sweepUp(at) {
  const box = { x: Math.min(at.x, drag.at.x), y: Math.min(at.y, drag.at.y), w: Math.abs(at.x - drag.at.x), h: Math.abs(at.y - drag.at.y) };
  drag.box = box;
  const touched = easel.items.filter((item) => !item.locked && touches(box, item));
  choose([...drag.kept, ...touched.map((item) => item.id)]);
  place();
}

// whatever the eraser passes over fades, and goes as it's let go
function erase(event) {
  const passed = event.getCoalescedEvents?.() || [];
  for (const { clientX, clientY } of passed.length ? passed : [event]) {
    const el = document.elementFromPoint(clientX, clientY)?.closest(".item:not([locked])");
    const group = el && itemOf(el.dataset.id)?.group;
    for (const item of el ? easel.items.filter((one) => one.id === el.dataset.id || (group && one.group === group)) : []) {
      drag.gone.add(item.id);
      drawn.get(item.id).setAttribute("going", "");
    }
  }
}

function move(at, event) {
  if (drag.copies) {
    // Alt held as it's picked up: a copy goes, and this one stays
    drag.copies = false;
    const originals = pickedItems();
    const copies = retie(regroup(originals.map((item) => ({ ...structuredClone(item), id: store.newId() }))), originals);
    easel.items.push(...copies);
    choose(copies.map((item) => item.id));
    drag.was = placesOf(copies);
  }
  loosen();
  const { from, was } = drag;
  const box = { ...from, x: from.x + at.x - drag.at.x, y: from.y + at.y - drag.at.y };
  guides = [];
  Object.assign(box, onGrid(box, event));
  if (easel.guides !== false && !isFree(event)) {
    // (whichever way the grid leaves free)
    snap(box, ["x", "y"].filter((axis, i) => !snapsToGrid() || !gridNow()[i]));
  }
  for (const item of pickedItems()) {
    item.x = was.get(item.id).x + box.x - from.x;
    item.y = was.get(item.id).y + box.y - from.y;
  }
  render();
}

// onto the nearest edge or middle of the others, within a few points
function snap(item, axes) {
  const others = [boxOf("title"), ...easel.items.filter((one) => !picks.has(one.id)).map(boundsOf)];
  const lines = (box, axis) => (axis === "x" ? [box.x, box.x + box.w / 2, box.x + box.w] : [box.y, box.y + box.h / 2, box.y + box.h]);
  for (const axis of axes) {
    let best = null;
    // (the middle of the easel itself is a line too)
    const theirs = others.flatMap((box) => lines(box, axis)).concat(axis === "x" ? [0] : []);
    for (const mine of lines(item, axis)) {
      for (const at of theirs) {
        if (Math.abs(at - mine) <= SNAP / zoom && Math.abs(at - mine) < Math.abs(best?.by ?? Infinity)) {
          best = { by: at - mine, at };
        }
      }
    }
    if (!best) {
      continue;
    }
    item[axis] += best.by;
    const across = axis === "x" ? ["y", "h"] : ["x", "w"];
    const sharing = [item, ...others].filter((box) => lines(box, axis).some((line) => Math.abs(line - best.at) < 0.5));
    guides.push({
      axis, at: best.at,
      from: Math.min(...sharing.map((box) => box[across[0]])),
      to: Math.max(...sharing.map((box) => box[across[0]] + box[across[1]])),
    });
  }
}

// ---------- Turning. An item's `turn` is in degrees, about its middle; a line's points are turned
// themselves, and a live website stays upright (it's shown by the window, which can't turn it).
function turnAbout(items, [cx, cy], by) {
  loosen();
  for (const was of items) {
    const item = itemOf(was.id);
    if (LINES.has(was.type)) {
      Object.assign(item, boxed(was.paths.map((points) => points.map(([x, y]) => spun([x + was.x, y + was.y], [cx, cy], by)))));
      continue;
    }
    const [x, y] = spun(middleOf(was), [cx, cy], by);
    Object.assign(item, { x: x - was.w / 2, y: y - was.h / 2 });
    if (!was.live) {
      setTurn(item, (was.turn || 0) + by);
    }
  }
}
function setTurn(item, to) {
  const turn = +((((to % 360) + 540) % 360) - 180).toFixed(1);
  if (turn) {
    item.turn = turn;
  } else {
    delete item.turn;
  }
}
function turnTo(at, event) {
  const { items, from } = drag;
  const middle = middleOf(from);
  const angle = (point) => (Math.atan2(point.y - middle[1], point.x - middle[0]) * 180) / Math.PI;
  let by = angle(at) - angle(drag.at);
  // to every 15° with Shift held; without, just upright and the quarters take hold
  const now = (items.length === 1 && items[0].turn) || 0;
  const nearest = (step) => Math.round((now + by) / step) * step - now;
  if (event.shiftKey) {
    by = nearest(15);
  } else if (Math.abs(nearest(90) - by) < 3 && !isFree(event)) {
    by = nearest(90);
  }
  turnAbout(items, middle, by);
  render();
}
function turnBy(degrees) {
  const items = structuredClone(pickedItems());
  change(() => turnAbout(items, middleOf(around(items)), degrees));
}
function straighten() {
  change(() => pickedItems().forEach((item) => delete item.turn));
}
// a point as it'd be if what it's by weren't turned
function upright(at, box) {
  const [x, y] = box.turn ? spun([at.x, at.y], middleOf(box), -box.turn) : [at.x, at.y];
  return { x, y };
}
// a turned box with its size changed has another middle, which it turns about: moved, so the side
// that isn't being pulled stays where it was
function settle(item, from) {
  if (from.turn) {
    const [x, y] = spun(middleOf(item), middleOf(from), from.turn);
    Object.assign(item, { x: x - item.w / 2, y: y - item.h / 2 });
  }
}

// ---------- Lines and arrows that stick to things: an end let go on one (or by its edge) stays
// with it as it's moved, sized or turned. `startTie` and `endTie` say what to and where on it.
const GAP = 6;
const TIES = ["startTie", "endTie"];
const tiesOf = (item) => TIES.map((key) => item[key] && itemOf(item[key].id) && item[key]).map((tie) => tie || null);
// what's topmost there that a line can stick to (Cmd or Ctrl held: nothing)
function tieAt(at, event) {
  if (isFree(event)) {
    return null;
  }
  for (const item of easel.items.toReversed()) {
    const tie = LINES.has(item.type) || item.type === "freehand" ? null : tieTo(item, [at.x, at.y], 10 / zoom);
    if (tie) {
      return tie;
    }
  }
  return null;
}
function tie(item, startTie, endTie) {
  // (not both ends to one thing: that's a line drawn on it)
  const apart = startTie?.id !== endTie?.id;
  for (const [key, to] of [["startTie", startTie], ["endTie", endTie]]) {
    if (to && apart) {
      item[key] = to;
    } else {
      delete item[key];
    }
  }
}

function stick() {
  for (const item of easel.items) {
    const ties = LINES.has(item.type) ? tiesOf(item) : [];
    if (!ties.some(Boolean)) {
      continue;
    }
    // (while something's dragged, always from the line as it was, so it comes out of it unworn)
    let from = item;
    if (drag) {
      drag.lines ??= new Map();
      from = drag.lines.get(item.id) || structuredClone(item);
      drag.lines.set(item.id, from);
    }
    const endsNow = (one) => [one.paths[0][0], one.paths[0].at(-1)].map(([x, y]) => [x + one.x, y + one.y]);
    const now = endsNow(item);
    const boxes = ties.map((one) => one && itemOf(one.id));
    const to = endsOf(routeOf(item), ties.map((one, i) => (one ? spotOf(boxes[i], one) : now[i])), boxes, GAP);
    if (to.some((point, i) => Math.hypot(point[0] - now[i][0], point[1] - now[i][1]) > 0.3)) {
      const points = routeOf(from) === "hand" ? from.paths[0].map(([x, y]) => [x + from.x, y + from.y]) : endsNow(from);
      Object.assign(item, boxed([fitted(points, to)]));
    }
  }
}
// a line's points, turned and stretched so its ends are where they're to be
function fitted(points, [a, b]) {
  const [from, to] = [points[0], points.at(-1)];
  const [ax, ay, bx, by] = [to[0] - from[0], to[1] - from[1], b[0] - a[0], b[1] - a[1]];
  const length = ax * ax + ay * ay;
  if (length < 1) {
    return [a, b];
  }
  const [cos, sin] = [(ax * bx + ay * by) / length, (ax * by - ay * bx) / length];
  return points.map(([x, y]) => [a[0] + (x - from[0]) * cos - (y - from[1]) * sin, a[1] + (x - from[0]) * sin + (y - from[1]) * cos]);
}
// a line moved by itself lets go; moved with something it's stuck to, it holds on
function loosen() {
  for (const item of pickedItems()) {
    if (LINES.has(item.type) && !tiesOf(item).some((one) => one && picks.has(one.id))) {
      tie(item, null, null);
    }
  }
}
// copies of lines stick to the copies of what the lines were stuck to
function retie(copies, originals) {
  const ids = new Map(originals.map((item, i) => [item.id, copies[i].id]));
  for (const item of copies) {
    const [start, end] = TIES.map((key) => (item[key] && ids.has(item[key].id) ? { ...item[key], id: ids.get(item[key].id) } : null));
    tie(item, start, end);
  }
  return copies;
}

// a line by one of its ends: the whole of it turns and stretches after, about the other
function reshape(item, at, event) {
  const { from, grab } = drag;
  const points = (routeOf(from) === "hand" ? from.paths[0] : [from.paths[0][0], from.paths[0].at(-1)]).map(([x, y]) => [x + from.x, y + from.y]);
  const [moving, fixed] = grab === "end" ? [points.at(-1), points[0]] : [points[0], points.at(-1)];
  const to = event.shiftKey ? turned(fixed, [at.x, at.y]) : [at.x, at.y];
  const [ax, ay, bx, by] = [moving[0] - fixed[0], moving[1] - fixed[1], to[0] - fixed[0], to[1] - fixed[1]];
  if ((!ax && !ay) || Math.hypot(bx, by) < 4) {
    return;
  }
  Object.assign(item, boxed([fitted(points, grab === "end" ? [fixed, to] : [to, fixed])]));
  const now = event.shiftKey ? null : tieAt(at, event);
  tie(item, grab === "start" ? now : from.startTie, grab === "end" ? now : from.endTie);
  drag.tied = [item[grab === "start" ? "startTie" : "endTie"]];
}
// the way from one point to another, at the nearest 15°
function turned(from, to) {
  const angle = Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) / (Math.PI / 12)) * (Math.PI / 12);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return [from[0] + length * Math.cos(angle), from[1] + length * Math.sin(angle)];
}

const stretched = (paths, across, down) => paths.map((points) => points.map(([x, y]) => [+(x * across).toFixed(1), +(y * down).toFixed(1)]));

// several at once: all of it bigger or smaller, from the corner across
function resizeMany(at) {
  loosen();
  const { grab, from, items } = drag;
  const [west, north] = [grab.includes("w"), grab.includes("n")];
  const by = Math.max(0.05, (west ? from.x + from.w - at.x : at.x - from.x) / (from.w || 1), (north ? from.y + from.h - at.y : at.y - from.y) / (from.h || 1));
  const [x, y] = [west ? from.x + from.w : from.x, north ? from.y + from.h : from.y];
  for (const was of items) {
    const item = itemOf(was.id);
    Object.assign(item, { x: x + (was.x - x) * by, y: y + (was.y - y) * by, w: was.w * by, h: was.h * by });
    if (was.paths) {
      item.paths = stretched(was.paths, by, by);
    }
    if (was.text) {
      Object.assign(item, { size: clamp(styleOf(was, "size") * by, 4, 400), ...(was.type === "text" ? { fixed: true } : {}) });
    }
  }
  render();
}

function resize(pointer, event) {
  const { grab, from, slip } = drag;
  const on = upright(pointer, from);
  const free = { x: on.x - slip.x, y: on.y - slip.y };
  const at = from.turn ? free : onGrid(free, event);
  const item = itemOf(picked);
  if (!item) {
    resizeMany(at);
    return;
  }
  if (grab === "start" || grab === "end") {
    reshape(item, at, event);
    render();
    return;
  }
  const right = from.x + from.w;
  const bottom = from.y + from.h;
  let w = from.w;
  let h = from.h;
  const least = item.type === "text" ? 48 : SMALLEST;
  if (grab.includes("e")) {
    w = Math.max(least, at.x - from.x);
  } else if (grab.includes("w")) {
    w = Math.max(least, right - at.x);
  }
  if (item.type === "text") {
    // (its width only: it's as tall as its text)
    Object.assign(item, { fixed: true, w, h: from.h, x: grab.includes("w") ? right - w : from.x, y: from.y });
    settle(item, from);
    render();
    return;
  }
  if (grab.includes("s")) {
    h = Math.max(least, at.y - from.y);
  } else if (grab.includes("n")) {
    h = Math.max(least, bottom - at.y);
  }
  const keepsShape = item.type === "image" || item.type === "capture" || event.shiftKey;
  if (keepsShape && grab.length === 2) {
    const ratio = from.w / from.h;
    if (w / ratio >= h) {
      h = w / ratio;
    } else {
      w = h * ratio;
    }
  }
  Object.assign(item, { w, h, x: grab.includes("w") ? right - w : from.x, y: grab.includes("n") ? bottom - h : from.y });
  if (from.paths) {
    item.paths = stretched(from.paths, w / from.w, h / from.h);
  }
  const tall = tallEnough(item);
  if (tall > item.h) {
    Object.assign(item, { h: tall, y: grab.includes("n") ? bottom - tall : from.y });
  }
  settle(item, from);
  render();
}

function draw(pointer, event) {
  const at = tool === "freehand" ? pointer : onGrid(pointer, event);
  let { x, y } = at;
  const start = drag.at;
  if (LINES.has(tool) || tool === "freehand") {
    // (every point the pointer passed through, not only one a frame)
    const passed = event.getCoalescedEvents?.() || [];
    for (const one of passed.length ? passed : [event]) {
      const point = toWorld(one);
      const last = drag.points.at(-1);
      if (Math.hypot(point.x - last[0], point.y - last[1]) >= 2 / zoom) {
        drag.points.push([point.x, point.y]);
      }
    }
    if (LINES.has(tool) && at !== pointer) {
      drag.points[drag.points.length > 1 ? drag.points.length - 1 : 1] = [x, y];
    }
    if (event.shiftKey) {
      drag.points = [drag.points[0], tool === "freehand" ? [x, y] : turned(drag.points[0], [x, y])];
    }
  } else if (event.shiftKey) {
    const side = Math.max(Math.abs(x - start.x), Math.abs(y - start.y));
    x = start.x + side * Math.sign(x - start.x || 1);
    y = start.y + side * Math.sign(y - start.y || 1);
  }
  drag.to = { x, y };
  const item = shapeFrom(drag);
  if (!item) {
    return;
  }
  easel.items = easel.items.filter((one) => one.id !== drag.id);
  item.id = drag.id ??= store.newId();
  if (LINES.has(tool)) {
    tie(item, drag.startTie, event.shiftKey ? null : tieAt(pointer, event));
    drag.tied = TIES.map((key) => item[key]);
    drag.lines = null; // (its way is still being drawn)
  }
  // (drawn afresh, as its lines change with every move)
  drawn.get(item.id)?.remove();
  drawn.delete(item.id);
  easel.items.push(item);
  render();
}

// Drawn along the hand's way; one that hardly strays from straight is straight
function straightened(points) {
  const [ax, ay] = points[0];
  const [bx, by] = points.at(-1);
  const length = Math.hypot(bx - ax, by - ay);
  const strays = Math.max(...points.map(([x, y]) => Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / (length || 1)));
  return length && strays < Math.max(4, length * 0.05) ? [points[0], points.at(-1)] : points;
}

function shapeFrom({ at, to, points }) {
  const style = penOf(tool);
  if (LINES.has(tool) || tool === "freehand") {
    if (points.length < 2) {
      return null;
    }
    const way = tool === "freehand" ? points : routeOf({ type: tool, ...style }) === "hand" ? straightened(points) : [points[0], points.at(-1)];
    return { type: tool, ...style, ...boxed([way]) };
  }
  return { type: tool, ...style, x: Math.min(at.x, to.x), y: Math.min(at.y, to.y), w: Math.abs(to.x - at.x), h: Math.abs(to.y - at.y) };
}

function endDrag() {
  if (!drag) {
    return;
  }
  const { kind, before, at, again, moved, gone, web, title } = drag;
  const which = kind === "move" ? drag.which : drag.id;
  drag = null;
  guides = [];
  if (kind === "pan") {
    root.removeAttribute("panning");
    return;
  }
  if (kind === "marquee") {
    place();
    if (title && !moved) {
      startEditing("title", easel.title === store.UNTITLED);
    }
    return;
  }
  if (kind === "erase") {
    easel.items = easel.items.filter((item) => !gone.has(item.id));
    step(before);
    return;
  }
  if (kind === "draw") {
    let item = itemOf(which);
    if (tool === "freehand") {
      if (item) {
        joinStroke(item);
      }
      step(before);
      return;
    }
    if (!item || item.w + item.h < 6) {
      easel.items = easel.items.filter((one) => one.id !== which);
      item = null;
      if (SOLIDS.has(tool) || tool === "note") {
        item = { id: store.newId(), type: tool, ...penOf(tool), x: at.x - PLACED / 2, y: at.y - PLACED / 2, w: PLACED, h: PLACED };
        easel.items.push(item);
      }
    }
    const drew = tool;
    if (!keepTool) {
      tool = "pointer";
      showTool();
      choose(item?.id || null);
    }
    if (drew === "note" && item && !keepTool) {
      // (made to be written on: its step is the note and what's written)
      render();
      startEditing(item.id);
      startEditing.before = before;
      return;
    }
  } else if (kind === "move" && !moved) {
    if (picks.size > 1 && !itemOf(which).group) {
      // (a click on one of several picks just that one)
      pick(which);
      return;
    }
    if (web) {
      browserWindow().ZiaEasels.openLink(web);
      step(before);
      return;
    }
    // (a second click on a text goes into it)
    if (again && ["text", "note"].includes(itemOf(picked)?.type)) {
      startEditing(picked);
      return;
    }
  }
  step(before);
  render();
}
scroller.addEventListener("pointerup", endDrag);
scroller.addEventListener("pointercancel", endDrag);

// Handwriting is many strokes and one drawing: a stroke that starts by the last ones, the pen
// not put down since, joins them
function joinStroke(item) {
  const into = stroke && itemOf(stroke);
  const same = (key) => styleOf(into, key) === styleOf(item, key);
  const near =
    into && !into.turn && CAN.freehand.every(same) &&
    item.x < into.x + into.w + NEAR && item.x + item.w > into.x - NEAR &&
    item.y < into.y + into.h + NEAR && item.y + item.h > into.y - NEAR;
  if (!near) {
    stroke = item.id;
    return;
  }
  const out = (one) => one.paths.map((points) => points.map(([x, y]) => [x + one.x, y + one.y]));
  Object.assign(into, boxed([...out(into), ...out(item)]));
  easel.items = easel.items.filter((one) => one !== item);
}

// ---------- Cropping a picture: `crop` is the part of it that's kept, as shares of the whole. All of
// it shows while that's being set; its edges are pulled in, or the picture dragged behind them.
const cropOf = (item) => item.crop || { x: 0, y: 0, w: 1, h: 1 };
function startCropping(which) {
  if (itemOf(which)?.type !== "image") {
    return;
  }
  stopEditing();
  choose(which);
  cropping = which;
  optionsOpen = false;
  render();
}
function stopCropping() {
  if (cropping) {
    cropping = null;
    render();
  }
}
function crop(at) {
  const { from, grab } = drag;
  const item = itemOf(cropping);
  if (!item) {
    return;
  }
  const was = cropOf(from);
  // the whole picture, on the easel
  const [w, h] = [from.w / was.w, from.h / was.h];
  const [left, top] = [from.x - was.x * w, from.y - was.y * h];
  const [on, start] = [upright(at, from), upright(drag.at, from)];
  const [dx, dy] = [on.x - start.x, on.y - start.y];
  let box = { x: from.x, y: from.y, w: from.w, h: from.h };
  const least = Math.min(SMALLEST, w, h);
  if (!grab) {
    const [x, y] = [clamp(was.x - dx / w, 0, 1 - was.w), clamp(was.y - dy / h, 0, 1 - was.h)];
    item.crop = { ...was, x, y };
    render();
    return;
  }
  let [right, bottom] = [from.x + from.w, from.y + from.h];
  if (grab.includes("w")) {
    box.x = clamp(from.x + dx, left, right - least);
  } else if (grab.includes("e")) {
    right = clamp(right + dx, from.x + least, left + w);
  }
  if (grab.includes("n")) {
    box.y = clamp(from.y + dy, top, bottom - least);
  } else if (grab.includes("s")) {
    bottom = clamp(bottom + dy, from.y + least, top + h);
  }
  box = { ...box, w: right - box.x, h: bottom - box.y };
  Object.assign(item, box, { crop: { x: (box.x - left) / w, y: (box.y - top) / h, w: box.w / w, h: box.h / h } });
  settle(item, from);
  render();
}
function uncrop(item) {
  const from = structuredClone(item);
  const was = cropOf(item);
  const [w, h] = [item.w / was.w, item.h / was.h];
  Object.assign(item, { x: item.x - was.x * w, y: item.y - was.y * h, w, h });
  delete item.crop;
  settle(item, from);
}

// by the edge of the page, what's dragged takes the canvas along
setInterval(() => {
  if (!drag?.moved || (drag.kind !== "move" && drag.kind !== "resize")) {
    return;
  }
  const area = scroller.getBoundingClientRect();
  const { clientX, clientY } = drag.pointer;
  const by = (value, low, high) => (value < low + 24 ? value - low - 24 : value > high - 24 ? value - high + 24 : 0);
  const [dx, dy] = [by(clientX, area.left, area.right), by(clientY, area.top, area.bottom)];
  if (dx || dy) {
    scroller.scrollBy(clamp(dx, -14, 14), clamp(dy, -14, 14));
    (drag.kind === "move" ? move : resize)(toWorld(drag.pointer), drag.pointer);
  }
}, 16);

scroller.addEventListener("dblclick", (event) => {
  // (the pointer was held by the canvas, so that's what the event is on)
  const on = document.elementFromPoint(event.clientX, event.clientY);
  if (tool === "pointer" && on?.closest(".turner")) {
    straighten();
    return;
  }
  const item = itemOf(on?.closest(".item")?.dataset.id);
  if (tool !== "pointer" || item?.locked || on?.closest("button, .corner, .edge")) {
    return;
  }
  if (!item) {
    // (on the bare canvas: a text there, as in Excalidraw)
    if (on === canvas || on === scroller) {
      // (in a shape with nothing filling it, that's what's written in)
      const at = toWorld(event);
      const shape = easel.items.findLast((one) => SOLIDS.has(one.type) && !one.locked && tieTo(one, [at.x, at.y], 0));
      shape ? startEditing(shape.id) : addText(at);
    }
    return;
  }
  if (item.type === "image") {
    startCropping(item.id);
  } else if (HOLDERS.has(item.type)) {
    if (tickAt(item.id, toWorld(event)) < 0) {
      startEditing(item.id);
    }
  } else if (item.type === "link" || (item.type === "capture" && !item.live)) {
    openPage(item, event);
  }
});
world.addEventListener("click", (event) => {
  const act = event.target.closest("button")?.dataset.act;
  const item = act && itemOf(event.target.closest(".item").dataset.id);
  if (act === "open") {
    openLinked(item);
  } else if (act === "live") {
    toggleLive(item);
  }
});
// (as Arc's opens in a Peek, Zen's Glance)
function openLinked(item) {
  if (item.easel) {
    browserWindow().ZiaEasels.open(item.easel);
  } else {
    browserWindow().ZiaEasels.openLink(item.url, item.container);
  }
}
function openPage(item, event) {
  if (item.easel) {
    if (others.some((one) => one.id === item.easel)) {
      openLinked(item);
    }
    return;
  }
  browserWindow().ZiaEasels.peek(item.url, item.container, event);
}

scroller.addEventListener("wheel", (event) => {
  // (a pinch arrives as a wheel with Ctrl)
  if (event.ctrlKey) {
    event.preventDefault();
    setZoom(asked * Math.exp(-clamp(event.deltaY, -40, 40) * 0.01), event);
  }
}, { passive: false });
scroller.addEventListener("scroll", () => (picked || picks.size ? place() : placeLives()), { passive: true });
let lastWide = 0;
new ResizeObserver(() => {
  if (!easel) {
    return;
  }
  // (what's in the middle stays there)
  if (lastWide && !still) {
    scroller.scrollLeft += (lastWide - scroller.clientWidth) / 2;
  }
  lastWide = scroller.clientWidth;
  followWindow();
  sizeCanvas();
  place();
}).observe(scroller);

// ---------- Live websites: the captured part of the page, loaded over its picture. Firefox only
// lets a window hold another page, not a page in a tab, so they're in the window, in a layer on
// this tab that follows the canvas. Whatever is over a capture here (its bar, the toolbar, what's
// stacked on it) is cut out of the layer, and shows through.
const lives = new Map(); // an item's id: { box, live }
let liveLayer = null;

function liveHome() {
  const stack = window.docShell?.chromeEventHandler?.closest?.(".browserStack");
  if (!stack) {
    return null;
  }
  if (liveLayer?.parentNode !== stack) {
    dropLives();
    liveLayer = stack.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "div");
    liveLayer.className = "zia-easel-live";
    // (one that crashes isn't the tab crashing: it goes back to its picture)
    liveLayer.addEventListener("oop-browser-crashed", (event) => {
      event.stopPropagation();
      const which = [...lives].find(([, one]) => one.live === event.target)?.[0];
      if (itemOf(which)) {
        itemOf(which).live = false;
        changed();
      }
    });
    stack.append(liveLayer);
  }
  return liveLayer;
}
function dropLives() {
  liveLayer?.remove();
  liveLayer = null;
  lives.clear();
}

function goLive(item) {
  const doc = liveLayer.ownerDocument;
  const box = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  const live = doc.createXULElement("browser");
  for (const [name, value] of Object.entries({
    type: "content", remote: "true", maychangeremoteness: "true", messagemanagergroup: "zia-easel",
    disableglobalhistory: "true", nodefaultsrc: "true", ...(item.container ? { usercontextid: item.container } : {}),
  })) {
    live.setAttribute(name, value);
  }
  box.append(live);
  liveLayer.append(box);
  const settle = async () => {
    // (the page put back where it was captured, again as it grows)
    for (const wait of [0, 700, 1800]) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        await live.browsingContext?.currentWindowGlobal?.getActor("ZiaEasel").sendQuery("Zia:EaselScroll", item.scroll);
      } catch (err) {
        return;
      }
      if (live.isConnected) {
        box.setAttribute("ready", "");
      }
    }
  };
  live.ziaListener = {
    QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
    onStateChange(progress, request, flags) {
      const { STATE_STOP, STATE_IS_WINDOW } = Ci.nsIWebProgressListener;
      if (progress.isTopLevel && flags & STATE_STOP && flags & STATE_IS_WINDOW && live.currentURI?.spec !== "about:blank" && !box.hasAttribute("ready")) {
        settle();
      }
    },
  };
  live.addProgressListener(live.ziaListener, Ci.nsIWebProgress.NOTIFY_STATE_WINDOW);
  live.mute?.();
  live.fixupAndLoadURIString(item.url, { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
  lives.set(item.id, { box, live });
}

// What's left of a w by h box without the holes, as a path: a grid along the holes' edges, less
// the squares in one (holes can overlap, which rules out a path with holes in it)
function cutOut(w, h, holes) {
  const edges = (all, most) => [...new Set([0, most, ...all.map((at) => clamp(Math.round(at), 0, most))])].sort((a, b) => a - b);
  const xs = edges(holes.flatMap((hole) => [hole.left, hole.right]), w);
  const ys = edges(holes.flatMap((hole) => [hole.top, hole.bottom]), h);
  let path = "";
  for (let row = 0; row < ys.length - 1; row++) {
    let from = null;
    for (let column = 0; column < xs.length; column++) {
      const [x, y] = [xs[column], ys[row]];
      const open = column < xs.length - 1 && !holes.some((hole) => Math.round(hole.left) <= x && Math.round(hole.right) > x && Math.round(hole.top) <= y && Math.round(hole.bottom) > y);
      if (open) {
        from ??= x;
      } else if (from !== null) {
        path += `M${from} ${y}H${x}V${ys[row + 1]}H${from}Z`;
        from = null;
      }
    }
  }
  return `path("${path || "M0 0"}")`;
}

function placeLives() {
  if (still) {
    return;
  }
  const wanted = easel.items.filter((item) => item.type === "capture" && item.live && item.area && /^https?:/.test(item.url));
  for (const [which, { box }] of lives) {
    if (!wanted.some((item) => item.id === which)) {
      box.remove();
      lives.delete(which);
    }
  }
  if (!wanted.length || !liveHome()) {
    return;
  }
  liveLayer.hidden = !!$("dialog");
  // (the page can be zoomed, and the window not)
  const much = window.devicePixelRatio / browserWindow().devicePixelRatio;
  const bars = [...document.querySelectorAll("#tools, #view, #style, #look, #aside, .pill, .corner")];
  for (const item of wanted) {
    if (!lives.has(item.id)) {
      goLive(item);
    }
    const { box, live } = lives.get(item.id);
    const el = drawn.get(item.id);
    const at = el.getBoundingClientRect();
    const above = easel.items.slice(easel.items.indexOf(item) + 1).map((one) => drawn.get(one.id));
    const over = [...bars, ...above, ...(el.matches(":hover, [picked]") ? [el.querySelector(".capture-bar")] : [])];
    const holes = over.map((one) => one.getBoundingClientRect()).filter((hole) => hole.width && hole.right > at.left && hole.left < at.right && hole.bottom > at.top && hole.top < at.bottom);
    const scale = (item.w * zoom * much) / item.area.w;
    Object.assign(box.style, {
      left: `${at.left * much}px`, top: `${at.top * much}px`, width: `${at.width * much}px`, height: `${at.height * much}px`, borderRadius: `${10 * zoom * much}px`,
      clipPath: holes.length ? cutOut(Math.ceil(at.width * much), Math.ceil(at.height * much), holes.map((hole) => ({
        left: (hole.left - at.left) * much, right: (hole.right - at.left) * much, top: (hole.top - at.top) * much, bottom: (hole.bottom - at.top) * much,
      }))) : "",
    });
    // (picked, the page there takes the clicks)
    box.toggleAttribute("picked", item.id === picked && !drag && tool === "pointer");
    live.style.width = `${item.viewport.w}px`;
    live.style.height = `${item.viewport.h}px`;
    live.style.transform = `translate(${-item.area.x * scale}px, ${-item.area.y * scale}px) scale(${scale})`;
  }
}
// (its bar comes and goes with the pointer)
world.addEventListener("pointerover", () => lives.size && placeLives());
world.addEventListener("pointerout", () => lives.size && requestAnimationFrame(placeLives));

const LIVE_ASKED = "zia.easels.live-asked";
async function toggleLive(item) {
  if (!item.live && !Services.prefs.getBoolPref(LIVE_ASKED, false)) {
    const answer = await ask({
      ribbon: "Experimental", icon: "play", title: "Replace this screenshot with the live website?",
      text: "See an up-to-date, interactive view of whatever you've captured. This does not work on all sites. You can always flip back to the screenshot by pressing", after: "pause", confirm: "Make it Live", tick: "Don't ask again",
    });
    if (!answer) {
      return;
    }
    if (answer.ticked) {
      Services.prefs.setBoolPref(LIVE_ASKED, true);
    }
  }
  change(() => {
    item.live = !item.live;
    if (item.live) {
      delete item.turn;
    }
  });
}
function reloadLive() {
  for (const { box, live } of lives.values()) {
    box.removeAttribute("ready");
    live.reload();
  }
  return lives.size > 0;
}
document.addEventListener("visibilitychange", () => {
  for (const { live } of lives.values()) {
    live.docShellIsActive = !document.hidden;
  }
});

// Esc, taken before the browser has it: closing a dialog that was opened over a text being
// written, as Link's is, the browser's own Esc brought the whole of it down. (Not while an input
// method is composing, whose Esc it is.) Gives back what stops it.
function onEscape(leave) {
  const taken = (event) => {
    if (event.key === "Escape" && !event.isComposing) {
      event.preventDefault();
      event.stopImmediatePropagation();
      leave();
    }
  };
  window.addEventListener("keydown", taken, true);
  return () => window.removeEventListener("keydown", taken, true);
}

// ---------- A question over the easel, as Arc asks before a capture goes live. Its answer is null,
// what's in its field, or whether its box is ticked.
function ask({ title, text = "", after = "", field = null, tick = "", confirm, ribbon = "", icon: picture = "" }) {
  return new Promise((resolve) => {
    const dialog = make("dialog", "ask", { "aria-label": title });
    const heading = make("h2", "");
    heading.textContent = title;
    if (ribbon) {
      const band = make("div", "ribbon");
      band.textContent = ribbon;
      dialog.append(band);
    }
    if (picture) {
      const tile = make("div", "ask-icon");
      tile.append(iconImage(picture));
      dialog.append(tile);
    }
    dialog.append(heading);
    if (text) {
      const words = make("p", "");
      words.textContent = text;
      if (after) {
        words.append(" ", iconImage(after), ".");
      }
      dialog.append(words);
    }
    const input = field === null ? null : make("textarea", "", { rows: 3 });
    if (input) {
      input.value = field;
      dialog.append(input);
    }
    const row = make("div", "ask-buttons");
    const button = (label, key, className, answer) => {
      const el = make("button", className);
      const hint = make("kbd", "");
      hint.textContent = key;
      el.append(label, hint);
      el.addEventListener("click", () => end(answer()));
      return el;
    };
    const box = make("input", "", { type: "checkbox" });
    if (tick) {
      const label = make("label", "check");
      label.append(box, tick);
      row.append(label);
    }
    const yes = () => (input ? input.value : { ticked: box.checked });
    row.append(button("Cancel", "esc", "", () => null), button(confirm, "↩", "primary", yes));
    dialog.append(row);
    const end = (answer) => {
      noEscape();
      dialog.remove();
      placeLives();
      scroller.focus({ preventScroll: true });
      resolve(answer);
    };
    const noEscape = onEscape(() => end(null));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      end(null);
    });
    dialog.addEventListener("keydown", (event) => {
      event.stopPropagation();
      // (on a button, Return presses that one)
      if (event.key === "Enter" && !event.shiftKey && !event.target.closest("button")) {
        event.preventDefault();
        end(yes());
      }
    });
    document.body.append(dialog);
    dialog.showModal();
    placeLives();
    (input || row.lastChild).focus();
  });
}

// ---------- Pictures and links
async function addPictures(files, at = middleOfView()) {
  const added = [];
  let failed = 0;
  for (const file of files) {
    if (!file.type.startsWith("image/")) {
      continue;
    }
    try {
      const name = await store.addPicture(easel.id, file);
      const { w, h } = await sizeOfPicture(name);
      const shift = added.length * 24;
      added.push({ id: store.newId(), type: "image", file: name, w, h, x: at.x - w / 2 + shift, y: at.y - h / 2 + shift });
    } catch (err) {
      console.error("[Zia] Couldn't add a picture to the easel:", err);
      failed++;
    }
  }
  if (added.length) {
    change(() => easel.items.push(...added));
    pick(added.at(-1).id);
  }
  if (failed) {
    const what = failed > 1 ? `${failed} pictures` : "That picture";
    Services.prompt.alert(browserWindow(), "Add Picture", `${what} couldn't be added. An easel takes PNG, JPEG, GIF, WebP, AVIF and SVG pictures.`);
  }
}

function webAddress(text) {
  const trimmed = (text || "").trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) {
    return null;
  }
  try {
    return new URL(trimmed).href;
  } catch (err) {
    return null;
  }
}

// a website's address, or another easel's
const addressOf = (text) => webAddress(text) || (store.idOf(text?.trim()) ? text.trim() : null);

async function addLink(url, at = middleOfView()) {
  const other = store.idOf(url);
  const item = { id: store.newId(), type: "link", url, ...(other ? { easel: other } : {}), ...LINK, x: at.x - LINK.w / 2, y: at.y - LINK.h / 2 };
  change(() => easel.items.push(item));
  pick(item.id);
  if (other) {
    return;
  }
  // Its title and picture, read off the page once, without its cookies. (Filled in wherever
  // the card then is, moved or undone and redone, and not a step of its own.)
  const found = await readPage(url).catch(() => null);
  const size = found?.picture && (await sizeOfPicture(found.picture).catch(() => null));
  const mine = itemOf(item.id);
  if (!found || !mine || (found.picture && !size)) {
    return;
  }
  const fill = (one) => {
    if (!found.picture) {
      Object.assign(one, found);
      return;
    }
    // The address of a picture: the card gives way to the picture itself, kept with the easel
    const [x, y] = middleOf(one);
    Object.assign(one, { type: "image", file: found.picture, ...size, x: x - size.w / 2, y: y - size.h / 2 });
    delete one.url;
  };
  fill(mine);
  // (and in the steps so far, or undoing another would bring back the empty card)
  for (const steps of [done, undone]) {
    steps.forEach((was, i) => {
      const then = JSON.parse(was);
      const one = then.items.find((other) => other.id === item.id);
      if (one) {
        fill(one);
        steps[i] = JSON.stringify(then);
      }
    });
  }
  drawn.get(mine.id)?.replaceChildren();
  changed();
}

// as big as it is, or as fits
async function sizeOfPicture(name) {
  const img = new Image();
  img.src = store.pictureUrl(easel.id, name);
  await img.decode();
  // (a drawing without a size of its own says 0)
  const [w, h] = [img.naturalWidth || 300, img.naturalHeight || 300];
  const scale = Math.min(1, 560 / w, 560 / h);
  return { w: w * scale, h: h * scale };
}

// A picture from what an address answered with, by what it says it is, or by its name where the
// server only says it's a file
const BY_NAME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon" };
function pictureType(answer, url) {
  const says = (answer.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (says.startsWith("image/")) {
    return says === "image/jpg" ? "image/jpeg" : says;
  }
  const name = new URL(url).pathname.split(".").pop().toLowerCase();
  return !says || says === "application/octet-stream" || says === "binary/octet-stream" ? BY_NAME[name] || null : null;
}

const PAGE_LIMIT = 2_000_000;
const PICTURE_LIMIT = 15_000_000;
async function readPage(url) {
  const get = (address) => fetch(address, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(12000) });
  const answer = await get(url);
  const type = answer.ok && pictureType(answer, url);
  if (type) {
    const blob = Number(answer.headers.get("content-length")) > PICTURE_LIMIT ? null : await answer.blob();
    return blob && blob.size <= PICTURE_LIMIT ? { picture: await store.addPicture(easel.id, new Blob([blob], { type })) } : null;
  }
  if (!answer.ok || !/html/.test(answer.headers.get("content-type") || "")) {
    return null;
  }
  // (parsed as a page of its own: nothing in it runs or loads)
  const doc = new DOMParser().parseFromString((await answer.text()).slice(0, PAGE_LIMIT), "text/html");
  const meta = (...names) => names.map((name) => doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content")?.trim()).find(Boolean);
  const picture = async (address) => {
    try {
      const full = new URL(address, answer.url || url);
      if (!/^https?:$/.test(full.protocol)) {
        return null;
      }
      const got = await get(full.href);
      const blob = got.ok ? await got.blob() : null;
      return blob && blob.size < PICTURE_LIMIT && !blob.type.includes("svg") ? await store.addPicture(easel.id, blob) : null;
    } catch (err) {
      return null;
    }
  };
  const cover = meta("og:image", "og:image:url", "twitter:image");
  const mark = doc.querySelector('link[rel~="apple-touch-icon"], link[rel~="icon"]')?.getAttribute("href") || "/favicon.ico";
  const found = { title: meta("og:title", "twitter:title") || doc.title.trim() || null, file: cover ? await picture(cover) : null, icon: await picture(mark) };
  return Object.fromEntries(Object.entries(found).filter(([, value]) => value));
}

// ---------- Copying and pasting
const clipboard = Cc["@mozilla.org/widget/clipboard;1"].getService(Ci.nsIClipboard);
// (what's on it now, whose `valid` goes once something else is copied. Firefox's count of what was
// copied is gone, and without it a copied picture came back as a new one, at its full size)
const clipboardNow = () => {
  try {
    return clipboard.getDataSnapshotSync(["text/plain", "image/png"], Ci.nsIClipboard.kGlobalClipboard);
  } catch (err) {
    return null;
  }
};

function copyPicked(data) {
  const items = pickedItems();
  if (!items.length) {
    return false;
  }
  const item = items[0];
  const text = items.map((one) => one.text || one.url).filter(Boolean).join("\n") || easel.title;
  store.clipboard = { from: easel.id, items: structuredClone(items), text, now: null };
  data.setData("text/plain", text);
  // (for other apps too, once the browser has put it there)
  const note = store.clipboard;
  setTimeout(async () => {
    if (items.length === 1 && (item.type === "image" || item.type === "capture") && !item.file.endsWith(".svg")) {
      try {
        const img = drawn.get(item.id)?.querySelector("img:not(.rest)");
        const kept = cropOf(item);
        const [across, down] = [img.naturalWidth, img.naturalHeight];
        const paper = new OffscreenCanvas(Math.max(1, Math.round(across * kept.w)), Math.max(1, Math.round(down * kept.h)));
        paper.getContext("2d").drawImage(img, -across * kept.x, -down * kept.y);
        await navigator.clipboard.write([new ClipboardItem({ "image/png": await paper.convertToBlob() })]);
      } catch (err) {
        console.error("[Zia] Couldn't copy the picture:", err);
      }
    }
    note.now = clipboardNow();
  }, 50);
  return true;
}

document.addEventListener("copy", (event) => {
  if (!editing && copyPicked(event.clipboardData)) {
    event.preventDefault();
  }
});
document.addEventListener("cut", (event) => {
  if (!editing && copyPicked(event.clipboardData)) {
    event.preventDefault();
    removePicked();
  }
});
document.addEventListener("paste", (event) => {
  if (editing || event.target.closest?.("dialog")) {
    return;
  }
  event.preventDefault();
  paste([...event.clipboardData.files], event.clipboardData.getData("text/plain"), middleOfView());
});
async function paste(files, text, at) {
  const own = store.clipboard;
  // Still what was copied off an easel, if nothing has been copied since
  if (own && (own.now ? own.now.valid : own.text === text)) {
    const items = retie(regroup(await store.bring(own.items, own.from, easel.id)), own.items);
    const box = around(items);
    // by the ones it's a copy of, or from another easel, in the middle
    const original = own.from === easel.id && itemOf(own.items[0].id);
    const by = original ? { x: original.x + 20 - items[0].x, y: original.y + 20 - items[0].y } : { x: at.x - box.x - box.w / 2, y: at.y - box.h / 2 - box.y };
    for (const item of items) {
      item.x += by.x;
      item.y += by.y;
      delete item.locked;
    }
    change(() => easel.items.push(...items));
    pick(items.map((item) => item.id));
    return;
  }
  takeIn(files, text, at);
}

// (from the menu: a page's own copy and paste only answer to the keys)
const byMenu = {
  copy: () => copyPicked({ setData: (type, text) => browserWindow().ZiaEasels.copy(text) }),
  async paste(at) {
    const files = [];
    let text = "";
    for (const item of await navigator.clipboard.read()) {
      const image = item.types.find((type) => type.startsWith("image/"));
      if (image) {
        files.push(new File([await item.getType(image)], "picture", { type: image }));
      }
      if (item.types.includes("text/plain")) {
        text = await (await item.getType("text/plain")).text();
      }
    }
    await paste(files, text, at);
  },
};

// (a picture written out as text, data:image/png;base64,...)
function pictureInText(text) {
  const [, type, data] = /^data:(image\/[a-z+.-]+);base64,([a-z0-9+/=\s]+)$/i.exec(text?.trim() || "") || [];
  try {
    return data ? new File([Uint8Array.from(atob(data.replace(/\s+/g, "")), (letter) => letter.charCodeAt(0))], "picture", { type: type.toLowerCase() }) : null;
  } catch (err) {
    return null;
  }
}

const MOST_LINKS = 20;
function takeIn(files, text, at) {
  const kept = files.filter((file) => /\.easel$/i.test(file.name));
  if (kept.length) {
    kept.forEach((file) => browserWindow().ZiaEasels.openFile(file));
    return;
  }
  const written = pictureInText(text);
  if (written) {
    files = [written];
  }
  const url = addressOf(text);
  // several addresses, one to a line, are as many things
  const lines = (text || "").trim().split(/\s*\n\s*/);
  const urls = lines.length > 1 && lines.length <= MOST_LINKS && lines.every(addressOf) ? lines.map(addressOf) : [];
  if (files.some((file) => file.type.startsWith("image/"))) {
    addPictures(files, at);
  } else if (url) {
    addLink(url, at);
  } else if (urls.length) {
    urls.forEach((one, i) => addLink(one, { x: at.x + i * 28, y: at.y + i * 28 }));
  } else if (text?.trim()) {
    addText(at, pasted(text.trim()));
  }
}

scroller.addEventListener("dragover", (event) => event.preventDefault());
scroller.addEventListener("drop", (event) => {
  if (editing) {
    return;
  }
  event.preventDefault();
  const data = event.dataTransfer;
  const link = (data.getData("text/uri-list") || data.getData("text/x-moz-url")).split("\n").find((line) => addressOf(line));
  takeIn([...data.files], link || data.getData("text/plain"), toWorld(event));
});

// (a copy of a group is a group of its own)
function regroup(items) {
  const groups = new Map();
  for (const item of items) {
    if (item.group) {
      groups.set(item.group, groups.get(item.group) || store.newId());
      item.group = groups.get(item.group);
    }
  }
  return items;
}
function duplicate() {
  const originals = pickedItems();
  const copies = retie(regroup(originals.map((item) => ({ ...structuredClone(item), id: store.newId(), x: item.x + 20, y: item.y + 20 }))), originals);
  if (copies.length) {
    change(() => easel.items.push(...copies));
    pick(copies.map((item) => item.id));
  }
}
function removePicked() {
  if (picks.size) {
    change(() => (easel.items = easel.items.filter((item) => !picks.has(item.id))));
    pick(null);
  }
}
function restack(where) {
  change(() => {
    const [mine, rest] = [pickedItems(), easel.items.filter((item) => !picks.has(item.id))];
    if (where === "front" || where === "back") {
      easel.items = where === "front" ? [...rest, ...mine] : [...mine, ...rest];
      return;
    }
    // one step: past the next thing that isn't picked too
    const items = where === "forward" ? [...easel.items].reverse() : [...easel.items];
    for (let i = 1; i < items.length; i++) {
      if (picks.has(items[i].id) && !picks.has(items[i - 1].id)) {
        [items[i - 1], items[i]] = [items[i], items[i - 1]];
      }
    }
    easel.items = where === "forward" ? items.reverse() : items;
  });
}
const isGroup = () => {
  const groups = new Set(pickedItems().map((item) => item.group));
  return groups.size === 1 && !groups.has(undefined);
};
function groupPicked() {
  if (picks.size > 1) {
    const group = store.newId();
    change(() => pickedItems().forEach((item) => (item.group = group)));
  }
}
function ungroupPicked() {
  change(() => pickedItems().forEach((item) => delete item.group));
}
function lockPicked() {
  change(() => pickedItems().forEach((item) => (item.locked = true)));
  pick(null);
}
function unlock(items) {
  change(() => items.forEach((item) => delete item.locked));
  pick(items.map((item) => item.id));
}
function pickAll() {
  useTool("pointer");
  pick(easel.items.filter((item) => !item.locked).map((item) => item.id));
}

// Several in line, or evenly apart. A group keeps its shape: it moves as one.
function lineUp(how) {
  const parts = [...Map.groupBy(pickedItems(), (item) => item.group || item.id).values()].map((items) => ({ items, ...around(items) }));
  const all = around(parts);
  const shift = (part, x, y) => part.items.forEach((item) => {
    item.x += x;
    item.y += y;
  });
  change(() => {
    loosen();
    if (how.startsWith("spread")) {
      const [at, long] = how === "spreadAcross" ? ["x", "w"] : ["y", "h"];
      const order = parts.toSorted((a, b) => a[at] - b[at]);
      const gap = (all[long] - order.reduce((sum, part) => sum + part[long], 0)) / (order.length - 1 || 1);
      let next = all[at];
      for (const part of order) {
        shift(part, at === "x" ? next - part.x : 0, at === "y" ? next - part.y : 0);
        next += part[long] + gap;
      }
      return;
    }
    const to = {
      alignLeft: (part) => [all.x - part.x, 0], alignCenter: (part) => [all.x + all.w / 2 - part.x - part.w / 2, 0], alignRight: (part) => [all.x + all.w - part.x - part.w, 0],
      alignTop: (part) => [0, all.y - part.y], alignMiddle: (part) => [0, all.y + all.h / 2 - part.y - part.h / 2], alignBottom: (part) => [0, all.y + all.h - part.y - part.h],
    }[how];
    parts.forEach((part) => shift(part, ...to(part)));
  });
}

// How one thing looks, put on others
function copyStyle() {
  const item = pickedItems()[0];
  store.style = item ? Object.fromEntries(canOf(item).filter((key) => key !== "list" && key !== "format").map((key) => [key, styleOf(item, key)])) : store.style;
}
function pasteStyle() {
  change(() => {
    for (const item of pickedItems()) {
      for (const key of canOf(item)) {
        if (store.style && Object.hasOwn(store.style, key)) {
          item[key] = store.style[key];
        }
      }
    }
  });
}

// ---------- Menus (the browser's own, so they look and work as its others do)
document.addEventListener("contextmenu", (event) => {
  if (editing || event.target.closest("dialog, #tools, #view, #style, #look")) {
    return;
  }
  event.preventDefault();
  const el = event.target.closest(".item");
  const at = toWorld(event);
  const pasteRow = { label: "Paste", run: () => byMenu.paste(at) };
  let rows;
  if (el?.hasAttribute("locked")) {
    rows = [{ label: "Unlock", run: () => unlock([itemOf(el.dataset.id)]) }, null, pasteRow];
  } else if (el) {
    if (!picks.has(el.dataset.id)) {
      pick(el.dataset.id);
    }
    const item = itemOf(el.dataset.id);
    const [first, last] = [easel.items[0], easel.items.at(-1)];
    const grouped = !!item.group;
    const alone = picks.size === 1;
    const texts = listable();
    const words = written();
    rows = [
      { label: "Style Options", checked: optionsOpen, run: toggleOptions },
      ...(texts.length ? [{
        label: "List",
        rows: [["none", "None"], ["bullet", "Bullets"], ["number", "Numbers"], ["todo", "To-Do"]].map(([kind, label]) => ({
          label, radio: texts.every((one) => styleOf(one, "list") === kind), run: () => setList(kind),
        })),
      }] : []),
      ...(words.length ? [{ label: "Bold", checked: words.every((one) => isBold(one.text, one.marks)), run: embolden }] : []),
      ...(alone && HOLDERS.has(item.type) ? [{ label: item.text ? "Edit Text" : LINES.has(item.type) ? "Add Label" : "Add Text", run: () => startEditing(item.id) }] : []),
      ...(alone && item.type === "image" ? [{ label: "Crop", run: () => startCropping(item.id) }, ...(item.crop ? [{ label: "Show All of It", run: () => change(() => uncrop(item)) }] : [])] : []),
      null,
      { label: "Bring to Front", run: () => restack("front"), off: alone && last === item },
      { label: "Bring Forward", run: () => restack("forward"), off: alone && last === item },
      { label: "Send Backward", run: () => restack("backward"), off: alone && first === item },
      { label: "Send to Back", run: () => restack("back"), off: alone && first === item },
      null,
      ...(picks.size > 1 ? [{ label: "Group", run: groupPicked, off: isGroup() }] : []),
      ...(grouped ? [{ label: "Ungroup", run: ungroupPicked }] : []),
      {
        label: "Rotate",
        rows: [
          { label: "90° Right", run: () => turnBy(90) },
          { label: "90° Left", run: () => turnBy(-90) },
          { label: "Straighten", run: straighten, off: !pickedItems().some((one) => one.turn) },
        ],
      },
      { label: "Lock", run: lockPicked },
      { label: "Delete", run: removePicked },
      null,
      {
        label: "Cut", run: () => {
          byMenu.copy();
          removePicked();
        },
      },
      { label: "Copy", run: byMenu.copy },
      pasteRow,
      null,
      { label: "Duplicate", run: duplicate },
      { label: "Copy Style", run: copyStyle, off: !canOf(item).length },
      { label: "Paste Style", run: pasteStyle, off: !store.style },
    ];
    if (alone && (item.type === "image" || item.type === "capture")) {
      rows.push(
        null,
        { label: item.alt ? "Edit Alt Text…" : "Add Alt Text…", run: () => editAlt(item) },
        easel.thumbnail === item.id
          ? { label: "Reset to Default Thumbnail", run: () => change(() => delete easel.thumbnail) }
          : { label: "Set as Easel Thumbnail", run: () => change(() => (easel.thumbnail = item.id)) }
      );
    }
    if (alone && item.type === "capture") {
      rows.push(
        null,
        ...(item.area ? [{ label: item.live ? "Show Screenshot" : "Show Live Website", run: () => toggleLive(item) }] : []),
        { label: "Copy Capture URL", run: () => browserWindow().ZiaEasels.copy(item.url) }
      );
    }
  } else {
    const locked = easel.items.filter((item) => item.locked);
    const linkable = others.filter((one) => one.id !== easel.id).slice(0, 20);
    rows = [
      pasteRow,
      ...(linkable.length ? [{ label: "Link to Easel", rows: linkable.map((one) => ({ label: one.title, icon: icon("easel"), run: () => addLink(store.urlOf(one.id), at) })) }] : []),
      { label: "Copy Link to This Easel", run: () => browserWindow().ZiaEasels.copy(store.urlOf(easel.id)) },
      { label: "Select All", run: pickAll, off: !easel.items.length },
      ...(locked.length ? [{ label: "Unlock All", run: () => unlock(locked) }] : []),
      null,
      { label: "Theme and Background…", run: () => toggleLook(true) },
      {
        label: "Color Palette",
        rows: ["vibrant", "chill"].map((name) => ({
          label: name === "chill" ? "Chill" : "Vibrant", radio: (easel.palette === "chill" ? "chill" : "vibrant") === name, run: () => setLook("palette", name),
        })),
      },
      null,
      { label: "Snap to Grid", checked: snapsToGrid(), run: toggleGridSnap },
      {
        label: "Use Alignment Guides", checked: easel.guides !== false, run: () => {
          easel.guides = easel.guides === false;
          save();
        },
      },
      { label: "Hide Tools", checked: root.hasAttribute("quiet"), run: hideTools },
      { label: "Keyboard Shortcuts…", run: showKeys },
      null,
      { label: "Copy as Image", run: copyImage },
      { label: "Export as Image…", run: () => exportImage() },
      { label: "Export without Background…", run: () => exportImage(true) },
      { label: "Export as Easel File…", run: () => save().then(() => browserWindow().ZiaEasels.saveFile([easel.id], easel.title)) },
      null,
      { label: "Clear Easel", run: clearEasel, off: !easel.items.length },
    ];
  }
  browserWindow().ZiaEasels.menu(rows, event.screenX, event.screenY);
});

function toggleGridSnap() {
  setLook("gridSnap", !snapsToGrid());
  showLook();
}
function hideTools() {
  root.toggleAttribute("quiet");
  toggleLook(false);
}
// (one step, so an undo brings it all back)
function clearEasel() {
  change(() => (easel.items = []));
  pick(null);
}

const MOD = isMac ? "⌘" : "Ctrl+";
const ALT = isMac ? "⌥" : "Alt+";
const SHIFT = isMac ? "⇧" : "Shift+";
const KEYS = [
  ["Tools", TOOLS.map(([, label, key, number]) => [label, number ? `${key.toUpperCase()} or ${number}` : key.toUpperCase()]).concat([["Keep the tool", "Q"]])],
  ["Selection", [
    ["Select all", `${MOD}A`], ["Add or take away", `${SHIFT}click`], ["Duplicate", `${MOD}D or ${ALT}drag`], ["Group, ungroup", `${MOD}G`],
    ["Forward, backward", `${MOD}] and ${MOD}[`], ["To front, to back", `with ${isMac ? "⇧" : "Shift"} too`], ["Lock", `${isMac ? "⇧⌘" : "Ctrl+Shift+"}L`],
    ["Copy, paste style", `${isMac ? "⌥⌘" : "Ctrl+Alt+"}C and V`], ["Nudge", `Arrows, ${SHIFT}Arrows`], ["Rotate by 15°", `${SHIFT}drag its handle`], ["Crop a picture", "Double-click"],
  ]],
  ["View", [
    ["Zoom", `${MOD}+ and ${MOD}−, or pinch`], ["Back to 100%", `${MOD}0`], ["Zoom to fit", `${SHIFT}1`], ["Move around", "Space and drag"], ["Snap to grid", `${MOD}'`],
    ["No snapping or sticking", `hold ${isMac ? "⌘" : "Ctrl"}`], ["Hide the tools", `${ALT}Z`], ["Undo", `${MOD}Z`], ["Redo", isMac ? "⇧⌘Z" : "Ctrl+Y"], ["These shortcuts", "?"],
  ]],
  ["Words", [
    ["Write in a shape", "Double-click"], ["Bold", `${MOD}B`], ["Link", `${MOD}K`],
    ["Bullets", `- and Space, or ${isMac ? "⇧⌘" : "Ctrl+Shift+"}8`], ["Numbers", `1. and Space, or ${isMac ? "⇧⌘" : "Ctrl+Shift+"}7`], ["To-do", `[] and Space, or ${isMac ? "⇧⌘" : "Ctrl+Shift+"}9`],
    ["Tick it", `Click its box, or ${MOD}Enter`], ["Further in, back out", `Tab, ${SHIFT}Tab`], ["Move a line", `${ALT}↑ and ${ALT}↓`],
  ]],
];
function showKeys() {
  const dialog = make("dialog", "ask keys", { "aria-label": "Keyboard shortcuts" });
  const heading = make("h2", "");
  heading.textContent = "Keyboard shortcuts";
  const columns = make("div", "key-columns");
  for (const [name, all] of KEYS) {
    // (few enough to go under the ones before)
    const column = name === "Words" ? columns.lastChild : make("div", "");
    const title = make("h3", "");
    title.textContent = name;
    column.append(title, ...all.map(([label, keys]) => {
      const row = make("div", "key-row");
      const [words, hint] = [make("span", ""), make("span", "key-hint")];
      words.textContent = label;
      hint.textContent = keys;
      row.append(words, hint);
      return row;
    }));
    columns.append(column);
  }
  dialog.append(heading, columns);
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
  const noEscape = onEscape(() => dialog.close());
  dialog.addEventListener("close", () => {
    noEscape();
    dialog.remove();
    placeLives();
    scroller.focus({ preventScroll: true });
  });
  document.body.append(dialog);
  dialog.showModal();
  placeLives();
}

async function editAlt(item) {
  const alt = await ask({ title: "Alt text", text: "Describes this picture to someone who can't see it.", field: item.alt || "", confirm: "Save" });
  if (alt !== null) {
    change(() => (item.alt = alt.trim()));
  }
}

// ---------- Keys
window.addEventListener("keydown", (event) => {
  if (event.target.closest?.("dialog")) {
    return;
  }
  const accel = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey;
  const key = event.key.toLowerCase();
  const take = () => {
    event.preventDefault();
    event.stopPropagation();
  };
  if (accel && !event.altKey && ["=", "+", "-", "0"].includes(key)) {
    take();
    setZoom(key === "0" ? 1 : key === "-" ? zoom / 1.25 : zoom * 1.25);
    return;
  }
  const kind = accel && event.shiftKey && !event.altKey && { Digit7: "number", Digit8: "bullet", Digit9: "todo" }[event.code];
  const texts = typing ? [] : listable();
  if (kind && (typing || texts.length)) {
    take();
    const already = typing ? typing.kind() === kind : texts.every((one) => styleOf(one, "list") === kind);
    setList(already ? "none" : kind);
    return;
  }
  if (accel && !event.shiftKey && !event.altKey && ((key === "b" && (typing || written().length)) || (key === "k" && typing))) {
    take();
    (key === "b" ? embolden : linkWords)();
    return;
  }
  if (typing && accel && !event.altKey && (key === "z" || (key === "y" && !isMac))) {
    take();
    (key === "y" || event.shiftKey ? typing.redo : typing.undo)();
    return;
  }
  if (editing) {
    if (event.key === "Escape" || (event.key === "Enter" && editing === "title")) {
      take();
      stopEditing();
    }
    return;
  }
  if (cropping && (event.key === "Escape" || event.key === "Enter")) {
    take();
    stopCropping();
    return;
  }
  // (by the key itself where Alt or Shift makes another letter of it)
  const { code } = event;
  if (code === "Space" && !accel && !event.altKey && !event.target.closest?.("button, input")) {
    take();
    spaceHeld = true;
    root.setAttribute("panning", "");
    return;
  }
  if (event.altKey && !accel && !event.ctrlKey && code === "KeyZ") {
    take();
    hideTools();
    return;
  }
  if (accel && event.altKey && picks.size && (code === "KeyC" || code === "KeyV")) {
    take();
    (code === "KeyC" ? copyStyle : pasteStyle)();
    return;
  }
  if (accel) {
    const layer = { BracketRight: ["forward", "front"], BracketLeft: ["backward", "back"] }[code];
    if (layer && picks.size && !event.altKey) {
      take();
      restack(layer[event.shiftKey ? 1 : 0]);
    } else if (key === "a" && !event.shiftKey && !event.altKey) {
      take();
      pickAll();
    } else if (key === "g" && !event.altKey && picks.size) {
      take();
      // (without Shift too: other mods have Cmd+Shift+G for groups of tabs)
      (event.shiftKey || isGroup() ? ungroupPicked : groupPicked)();
    } else if (key === "l" && event.shiftKey && !event.altKey && picks.size) {
      take();
      lockPicked();
    } else if (code === "Quote" && !event.shiftKey && !event.altKey) {
      take();
      toggleGridSnap();
    } else if (key === "z") {
      take();
      (event.shiftKey ? redo : undo)();
    } else if (key === "y" && !isMac) {
      take();
      redo();
    } else if (key === "r" && !event.shiftKey && reloadLive()) {
      take();
    } else if (key === "d" && !event.shiftKey && picks.size) {
      take();
      duplicate();
    }
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  const item = itemOf(picked);
  // (a slider has the arrows, and a color its own keys)
  if (event.target.closest?.("input") && event.key !== "Escape") {
    return;
  }
  if (event.key === "?") {
    take();
    showKeys();
  } else if (event.shiftKey && code === "Digit1") {
    take();
    zoomToFit();
  } else if (event.key === "Escape") {
    take();
    if (!lookPanel.hidden) {
      toggleLook(false);
    } else if (tool === "pointer") {
      pick(null);
    } else {
      useTool("pointer");
    }
  } else if (event.key === "Backspace" || event.key === "Delete") {
    take();
    removePicked();
  } else if (event.key === "Enter" && HOLDERS.has(item?.type)) {
    take();
    startEditing(item.id);
  } else if (event.key.startsWith("Arrow") && picks.size) {
    take();
    const by = event.shiftKey ? 10 : 1;
    change(() => {
      loosen();
      for (const one of pickedItems()) {
        one.x += { ArrowLeft: -by, ArrowRight: by }[event.key] || 0;
        one.y += { ArrowUp: -by, ArrowDown: by }[event.key] || 0;
      }
    });
  } else if (key === "q") {
    take();
    BAR.keep();
  } else {
    const found = TOOLS.find((one) => one[2] === key || one[3] === key);
    if (found && !event.target.closest?.("button")) {
      take();
      useTool(found[0]);
    }
  }
});

function letGoOfSpace() {
  if (spaceHeld) {
    spaceHeld = false;
    if (drag?.kind !== "pan") {
      root.removeAttribute("panning");
    }
  }
}
window.addEventListener("keyup", (event) => event.code === "Space" && letGoOfSpace());
window.addEventListener("blur", letGoOfSpace);

// ---------- A picture of the whole easel: the page once more, out of sight and without its
// tools, drawn off that (so nothing flickers here)
async function picture(pickBox, mostWide, clear = false) {
  const frame = make("iframe", "still-frame", { src: `${location.pathname}?still${clear ? "&clear" : ""}#${easel.id}`, tabindex: "-1", "aria-hidden": "true" });
  const ready = new Promise((resolve, reject) => {
    frame.addEventListener("ZiaEaselStill", resolve, { once: true });
    setTimeout(() => reject(new Error("the easel's picture took too long")), 15000);
  });
  document.body.append(frame);
  try {
    await ready;
    const { bounds, paper } = frame.contentWindow.ziaStill;
    const box = pickBox(bounds);
    // (more room on the page where that goes past what's on it)
    const extra = Math.ceil(Math.max(0, -box.x, -box.y));
    if (extra) {
      frame.contentWindow.ziaStill.widen(extra);
      box.x += extra;
      box.y += extra;
    }
    // (as big as what's asked for, or it'd be cut off at the frame's edge)
    frame.style.width = `${Math.ceil(Math.max(bounds.w, box.x + box.w))}px`;
    frame.style.height = `${Math.ceil(Math.max(bounds.h, box.y + box.h))}px`;
    await new Promise((resolve) => frame.contentWindow.requestAnimationFrame(() => frame.contentWindow.requestAnimationFrame(resolve)));
    const scale = Math.min(2, mostWide / box.w);
    const drawing = await frame.browsingContext.currentWindowGlobal.drawSnapshot(new DOMRect(box.x, box.y, box.w, box.h), scale, paper);
    const sheet = new OffscreenCanvas(drawing.width, drawing.height);
    sheet.getContext("2d").drawImage(drawing, 0, 0);
    drawing.close();
    return await sheet.convertToBlob({ type: "image/png" });
  } finally {
    frame.remove();
  }
}

async function exportImage(clear = false) {
  try {
    await save();
    const blob = await picture((bounds) => bounds, 8000, clear);
    await browserWindow().ZiaEasels.saveImage(blob, easel.title);
  } catch (err) {
    console.error("[Zia] Couldn't export the easel's picture:", err);
    Services.prompt.alert(browserWindow(), "Export as Image", "The picture couldn't be saved. Nothing was exported.");
  }
}
async function copyImage() {
  try {
    await save();
    const blob = await picture((bounds) => bounds, 4000);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  } catch (err) {
    console.error("[Zia] Couldn't copy the easel's picture:", err);
    Services.prompt.alert(browserWindow(), "Copy as Image", "The picture couldn't be copied.");
  }
}

// What a cover shows: everything on the easel, in the middle with a little room round it (its name
// is under the cover, so the title's only for an easel with nothing else). Three by two, as the
// Library's tiles are.
const COVER = { shape: 1.5, least: 420, look: 2 };
function coverBox(bounds) {
  const chosen = itemOf(easel.thumbnail);
  const box = chosen ? boundsOf(chosen) : around(easel.items.length ? easel.items : [boxOf("title")]);
  // (a picture chosen for it fills it)
  const w = chosen ? Math.min(box.w, box.h * COVER.shape) : Math.max(COVER.least, box.w * 1.16, box.h * 1.16 * COVER.shape);
  const [x, y] = middleOf(box);
  return { x: x - w / 2 + bounds.middle, y: y - w / COVER.shape / 2 + bounds.top, w, h: w / COVER.shape };
}

let covering = false;
async function drawCover() {
  if (covering || drag || editing || store.removed.has(easel.id)) {
    return;
  }
  covering = true;
  try {
    await save();
    const blob = await picture(coverBox, 720);
    const old = easel.cover;
    easel.cover = await store.addPicture(easel.id, blob);
    easel.coverLook = COVER.look;
    await save();
    if (old) {
      store.dropPicture(easel.id, old);
    }
  } catch (err) {
    console.error("[Zia] Couldn't draw the easel's cover:", err);
  }
  covering = false;
}

function widen(by) {
  widened = by;
  sizeCanvas();
}
async function drawStill() {
  await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
  await document.fonts.ready;
  window.ziaStill = { bounds: { x: 0, y: 0, w: canvas.offsetWidth, h: canvas.offsetHeight, middle: half, top: rise }, widen, paper: root.hasAttribute("clear") ? "rgba(0, 0, 0, 0)" : dark ? "rgb(20, 20, 24)" : "rgb(255, 255, 255)" };
  requestAnimationFrame(() => requestAnimationFrame(() => window.frameElement.dispatchEvent(new CustomEvent("ZiaEaselStill"))));
}

// ---------- What this page is to the store
const page = {
  // (when it was last drawn on or undone: Cmd+Z is the window's for a tab closed since)
  changedAt: 0,
  rename(title) {
    change(() => (easel.title = title));
  },
  // items sent here from elsewhere, a capture say
  take(items) {
    change(() => easel.items.push(...items));
    pick(items.map((item) => item.id));
    const at = items.at(-1);
    scroller.scrollTo({ left: (at.x + at.w / 2 + half) * zoom - scroller.clientWidth / 2, top: (at.y + at.h / 2 + rise) * zoom - scroller.clientHeight / 2, behavior: "smooth" });
  },
};
const watcher = {
  observe(subject) {
    const { id: which, from } = subject.wrappedJSObject;
    if (which !== easel?.id) {
      readOthers().then(() => !drag && !editing && easel.items.some((item) => item.easel) && render());
      return;
    }
    if (from === page) {
      return;
    }
    if (store.removed.has(which)) {
      showGone();
      return;
    }
    // changed in another window: as it is there
    store.load(which).then((other) => {
      if (!drag && !editing && !saveTimer && other.updated > easel.updated) {
        easel = other;
        choose(picked === "title" ? "title" : [...picks]);
        wear();
        render();
        showLook();
      }
    });
  },
};

function showGone() {
  root.setAttribute("gone", "");
  document.title = store.UNTITLED;
  const words = make("p", "gone-text");
  words.textContent = "This easel has been deleted.";
  dropLives();
  document.body.replaceChildren(words);
}

async function start() {
  try {
    easel = await store.load(id);
  } catch (err) {
    wear();
    showGone();
    return;
  }
  await readOthers().catch(() => {});
  wear();
  showTool();
  showView();
  render();
  if (still) {
    drawStill();
    return;
  }
  root.setAttribute("ready", "");
  store.open.set(easel.id, page);
  Services.obs.addObserver(watcher, EASEL_CHANGED);
  followWindow();
  // (with Glass on, the tools bend the canvas at their edges: src/js/28ma-glass-lens.js)
  if (!still) {
    browserWindow().ziaGlassLens?.(window);
  }
  window.addEventListener("pagehide", () => {
    colors?.disconnect();
    dropLives();
    Services.obs.removeObserver(watcher, EASEL_CHANGED);
    if (store.open.get(easel.id) === page) {
      store.open.delete(easel.id);
    }
    stopEditing();
    if (saveTimer) {
      save();
    }
  });
  // a new easel starts with its name, ready to be typed over
  if (!easel.items.length && easel.title === store.UNTITLED && !easel.cover) {
    startEditing("title", true);
    coverTimer = setTimeout(drawCover, 2500);
  } else {
    scroller.focus({ preventScroll: true });
    store.sweep(easel).catch(() => {});
    // (one from before covers showed all of it, or out of a file)
    if ((easel.cover || easel.items.length) && easel.coverLook !== COVER.look) {
      coverTimer = setTimeout(drawCover, 2500);
    }
  }
}
start();
