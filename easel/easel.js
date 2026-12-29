// An easel's page: the canvas, its tools and everything on it. Sizes, colours and keys are Arc's,
// as measured for Cra (NOTICE.md). The easel itself is a plain object, saved as JSON by
// EaselStore.sys.mjs; x is measured from the middle of the canvas, so an easel stays centred
// however wide the page is, and y from its top.
const { EaselStore: store, EASEL_CHANGED } = ChromeUtils.importESModule("chrome://sine/content/zia/easel/EaselStore.sys.mjs?v=1");

const id = location.hash.slice(1);
// (drawn without its tools, for a picture of it: exporting, and the Library's cover)
const still = location.search === "?still";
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

function AppConstants() {
  return ChromeUtils.importESModule("resource://gre/modules/AppConstants.sys.mjs").AppConstants;
}

const CANVAS_HEIGHT = 2436;
const TITLE = { width: 894, top: 52, size: 34 };
const TEXT = { size: 18, step: 4, min: 10, max: 96 };
const PLACED = 200;
const LINK = { w: 459, h: 324 };
const SNAP = 6;
const SMALLEST = 16;
const FONTS = ["standard", "serif", "wide", "mono"];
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
const PICKER = [
  ["black", "yellow", "pink", "red", "lightGreen", "darkGreen"],
  ["white", "gray", "purple", "lightBlue", "darkBlue"],
];
const COLOR_NAMES = {
  black: "Black", white: "White", gray: "Gray", pink: "Pink", red: "Red", yellow: "Yellow", lightGreen: "Light green",
  darkGreen: "Dark green", lightBlue: "Light blue", darkBlue: "Dark blue", purple: "Purple",
};
const FIRST_COLOR = { rectangle: "lightGreen", ellipse: "red", arrow: "lightBlue", freehand: "black" };
const TOOLS = [
  ["pointer", "Select", "v"], ["image", "Image", "i"], ["text", "Text", "t"], ["ellipse", "Ellipse", "o"],
  ["rectangle", "Rectangle", "r"], ["arrow", "Arrow", "a"], ["freehand", "Draw", "p"],
];
const icon = (name) => `chrome://sine/content/zia/easel/icons/${name}.svg`;

let easel;
let dark = true;
let zoom = 1;
let tool = "pointer";
let picked = null; // an item's id, or "title"
let editing = null;
let half = 0; // from the canvas's middle to its edge, on the canvas
const undone = [];
const done = [];
const drawn = new Map(); // an item's id: its element

const itemOf = (which) => easel.items.find((item) => item.id === which);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const colorOf = (name, isDark = dark) => {
  if (name === "black" || name === "white") {
    return (name === "black") === isDark ? "#FFFFFF" : "#000000";
  }
  const hex = PALETTES[easel.palette === "chill" ? "chill" : "vibrant"][name] || "#BBBBBB";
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

// ---------- The space's colours, as the window has them
function wear() {
  const theirs = browserWindow().document.documentElement;
  const look = browserWindow().getComputedStyle(theirs);
  const says = theirs.getAttribute("zen-should-be-dark-mode");
  const wasDark = dark;
  dark = theirs.hasAttribute("zia-light") ? false : says ? says === "true" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.toggleAttribute("light", !dark);
  for (const [mine, name] of [["--backdrop", "--zen-main-browser-background"], ["--accent", "--zen-primary-color"]]) {
    const value = look.getPropertyValue(name).trim();
    if (value) {
      root.style.setProperty(mine, value);
    }
  }
  if (easel && dark !== wasDark) {
    render();
  }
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
  wear();
}

// ---------- Undo: the easel as it was before each step
const KEPT = ["title", "titleFont", "titleSize", "palette", "thumbnail", "items"];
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
  if (picked !== "title" && !itemOf(picked)) {
    picked = null;
  }
  changed();
}
const undo = () => travel(done, undone);
const redo = () => travel(undone, done);

let saveTimer = 0;
let coverTimer = 0;
function changed() {
  render();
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
  return { x: (event.clientX - box.left) / zoom - half, y: (event.clientY - box.top) / zoom };
}
function middleOfView() {
  return { x: (scroller.scrollLeft + scroller.clientWidth / 2) / zoom - half, y: (scroller.scrollTop + scroller.clientHeight / 2) / zoom };
}

// as wide as the page, wider for what lies past its edges, and down past the lowest thing on it
function sizeCanvas() {
  const reach = Math.max(0, ...easel.items.map((item) => Math.max(-item.x, item.x + item.w))) + 40;
  const now = Math.max(viewWidth() / 2, reach);
  const height = Math.max(CANVAS_HEIGHT, viewHeight(), ...easel.items.map((item) => item.y + item.h + 400));
  canvas.style.width = `${now * 2 * zoom}px`;
  canvas.style.height = `${height * zoom}px`;
  world.style.transform = `translateX(${now * zoom}px) scale(${zoom})`;
  over.style.transform = `translateX(${now * zoom}px)`;
  if (now !== half) {
    const moved = half ? (now - half) * zoom : now * zoom - scroller.clientWidth / 2;
    half = now;
    scroller.scrollLeft += moved;
  }
}

function setZoom(to, at = null) {
  const next = clamp(to, 0.1, 4);
  if (next === zoom) {
    return;
  }
  const box = scroller.getBoundingClientRect();
  const x = at ? at.clientX - box.left : box.width / 2;
  const y = at ? at.clientY - box.top : box.height / 2;
  const point = { x: (scroller.scrollLeft + x) / zoom - half, y: (scroller.scrollTop + y) / zoom };
  zoom = next;
  sizeCanvas();
  scroller.scrollLeft = (point.x + half) * zoom - x;
  scroller.scrollTop = point.y * zoom - y;
  place();
}

// ---------- Drawing
function smooth(points) {
  const at = ([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`;
  if (points.length < 3) {
    return `M${at(points[0])}L${at(points.at(-1))}`;
  }
  let path = `M${at(points[0])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    path += `Q${at([x, y])} ${at([(x + nx) / 2, (y + ny) / 2])}`;
  }
  return `${path}L${at(points.at(-1))}`;
}

// an arrow's head: two flares at 45° back from its end, along the way the line arrives there
function flares(points) {
  const end = points.at(-1);
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  const from = points.findLast(([x, y]) => Math.hypot(x - end[0], y - end[1]) > 12) || points[0];
  const angle = Math.atan2(end[1] - from[1], end[0] - from[0]);
  const size = Math.min(32, 0.3 * length);
  const flare = (turn) => [end[0] - size * Math.cos(angle + turn), end[1] - size * Math.sin(angle + turn)];
  const [a, b] = [flare(Math.PI / 4), flare(-Math.PI / 4)];
  return `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${end[0]} ${end[1]}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
}

function drawShape(el, item) {
  const color = colorOf(item.color);
  const svg = drawSvg("svg", { width: item.w, height: item.h });
  if (item.type === "rectangle") {
    svg.append(drawSvg("rect", { width: item.w, height: item.h, fill: color, "fill-opacity": 0.75, stroke: color, "stroke-width": 2.5 }));
  } else if (item.type === "ellipse") {
    svg.append(drawSvg("ellipse", { cx: item.w / 2, cy: item.h / 2, rx: item.w / 2, ry: item.h / 2, fill: color, "fill-opacity": 0.75, stroke: color, "stroke-width": 2.5 }));
  } else {
    const d = item.type === "arrow" ? smooth(item.paths[0]) + flares(item.paths[0]) : item.paths.map(smooth).join("");
    // (a wider, unseen line under it, so a thin one is easy to take hold of)
    svg.append(
      drawSvg("path", { d, class: "grip" }),
      drawSvg("path", { d, fill: "none", stroke: color, "stroke-width": item.type === "arrow" ? 2.5 : 4, "stroke-linecap": "round", "stroke-linejoin": "round" })
    );
  }
  el.replaceChildren(svg);
}

function dressText(el, font, size) {
  el.dataset.font = FONTS.includes(font) ? font : "standard";
  el.style.fontSize = `${size}px`;
}

function drawText(el, item) {
  dressText(el, item.font, item.size);
  el.style.width = item.fixed ? `${item.w}px` : "";
  if (editing !== item.id && el.textContent !== item.text) {
    el.textContent = item.text;
  }
}

function drawPicture(el, item) {
  let img = el.querySelector("img");
  if (!img) {
    img = make("img", "", { draggable: "false" });
    el.append(img);
  }
  const src = store.pictureUrl(easel.id, item.file);
  if (img.src !== src) {
    img.src = src;
  }
  img.alt = item.alt || "";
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

function drawLink(el, item) {
  if (!el.firstChild) {
    const bar = make("div", "link-bar");
    const open = make("button", "chip", { "aria-label": "Open", "data-act": "open" });
    open.append(iconImage("open"));
    bar.append(make("img", "site", { alt: "", draggable: "false" }), make("span", "name"), open);
    el.append(make("div", "link-picture"), bar);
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
  rectangle: drawShape, ellipse: drawShape, arrow: drawShape, freehand: drawShape,
  text: drawText, image: drawPicture, link: drawLink, capture: drawCapture,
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
  easel.items.forEach((item, index) => {
    let el = drawn.get(item.id);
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
    DRAW[item.type](el, item);
    if (item.type === "text") {
      item.w = el.offsetWidth;
      item.h = el.offsetHeight;
    }
  });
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
const RESIZES = new Set(["image", "rectangle", "ellipse", "capture", "text"]);
const FROM_EDGES = { rectangle: ["n", "e", "s", "w"], ellipse: ["n", "e", "s", "w"], text: ["e", "w"] };

function put(el, { x, y, w, h }) {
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
  for (const [which, el] of drawn) {
    el.toggleAttribute("picked", which === picked);
  }
  const parts = [];
  const box = picked && boxOf(picked);
  if (box) {
    const type = picked === "title" ? "text" : box.type;
    const outline = put(make("div", `outline ${type}`), box);
    for (const edge of FROM_EDGES[picked === "title" ? "" : type] || []) {
      outline.append(make("div", "edge", { "data-grab": edge }));
    }
    if (RESIZES.has(type)) {
      for (const corner of ["nw", "ne", "sw", "se"]) {
        outline.append(make("div", "corner", picked === "title" ? { "data-at": corner } : { "data-at": corner, "data-grab": corner }));
      }
    }
    parts.push(outline);
    if (type === "text") {
      parts.push(textButtons(box));
    } else if (FIRST_COLOR[type] && !drag) {
      parts.push(colorButtons(box));
    }
  }
  for (const guide of guides) {
    const upright = guide.axis === "x";
    parts.push(put(make("div", `guide ${upright ? "upright" : "level"}`), upright ? { x: guide.at, y: guide.from, w: 0, h: guide.to - guide.from } : { x: guide.from, y: guide.at, w: guide.to - guide.from, h: 0 }));
  }
  over.replaceChildren(...parts);
  placeLives();
}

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

function colorButtons(box) {
  const picker = make("div", "colors", { role: "toolbar", "aria-label": "Color" });
  for (const row of PICKER) {
    const line = make("div", "row");
    for (const name of row) {
      const dot = make("button", "dot", { "data-color": name, "aria-label": COLOR_NAMES[name], "aria-pressed": box.color === name });
      // (black is black here, and white white, whatever the canvas makes of them)
      dot.style.background = colorOf(name, false);
      line.append(dot);
    }
    picker.append(line);
  }
  put(picker, { x: box.x + box.w / 2, y: box.y });
  picker.toggleAttribute("below", box.y * zoom - scroller.scrollTop < 84);
  picker.style.setProperty("--tall", `${box.h * zoom}px`);
  return picker;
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
  if (button.dataset.color) {
    change(() => (itemOf(picked).color = button.dataset.color));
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
  picked = which;
  place();
}

// ---------- The toolbar
const bar = $("#tools");
for (const [name, label, key] of TOOLS) {
  const button = make("button", "tool", { "data-tool": name, "aria-label": label, title: `${label} (${key.toUpperCase()})` });
  button.append(iconImage(name));
  if (name !== "pointer") {
    const hint = make("span", "key", { "aria-hidden": "true" });
    hint.textContent = key;
    button.append(hint);
  }
  bar.append(button);
}
const copyButton = make("button", "tool", { "data-act": "duplicate", "aria-label": "Duplicate", title: "Duplicate" });
copyButton.append(iconImage("duplicate"));
bar.append(make("span", "line"), copyButton);
bar.addEventListener("mousedown", (event) => event.preventDefault());
bar.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button?.dataset.act === "duplicate") {
    duplicate();
  } else if (button) {
    useTool(button.dataset.tool);
  }
});

function useTool(name) {
  stopEditing();
  stroke = null;
  if (name === "image") {
    $("#file").click();
    name = "pointer";
  }
  tool = name;
  if (tool !== "pointer") {
    picked = null;
  }
  showTool();
  place();
}
function showTool() {
  root.dataset.tool = tool;
  for (const button of bar.querySelectorAll("[data-tool]")) {
    button.setAttribute("aria-pressed", button.dataset.tool === tool);
  }
}
$("#file").addEventListener("change", (event) => {
  addPictures([...event.target.files]);
  event.target.value = "";
});

// ---------- Text
function startEditing(which, select = false) {
  const el = which === "title" ? titleBox : drawn.get(which);
  picked = which;
  if (editing !== which) {
    stopEditing();
    editing = which;
    startEditing.before = snapshot();
    el.setAttribute("contenteditable", "plaintext-only");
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
  const el = which === "title" ? titleBox : drawn.get(which);
  const before = startEditing.before;
  editing = null;
  el.removeAttribute("contenteditable");
  getSelection().removeAllRanges();
  if (which === "title") {
    easel.title = typedIn(el).trim() || store.UNTITLED;
  } else {
    const item = itemOf(which);
    item.text = typedIn(el);
    if (!item.text.trim()) {
      easel.items = easel.items.filter((one) => one !== item);
      picked = null;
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
  } else if (editing) {
    const item = itemOf(editing);
    const el = drawn.get(editing);
    item.text = typedIn(el);
    item.w = el.offsetWidth;
    item.h = el.offsetHeight;
    sizeCanvas();
  }
  place();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
});

function addText(at, text = "") {
  const item = { id: store.newId(), type: "text", x: at.x, y: at.y - 14, w: 240, h: 27, text, size: TEXT.size, font: "standard" };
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
  if (event.button !== 0 || event.target.closest(".pill, .colors")) {
    return;
  }
  // (the scrollbars)
  const area = scroller.getBoundingClientRect();
  if (event.clientX - area.left > scroller.clientWidth || event.clientY - area.top > scroller.clientHeight) {
    return;
  }
  const at = toWorld(event);
  const grab = event.target.closest("[data-grab]")?.dataset.grab;
  const el = event.target.closest(".item, #title");
  const which = el === titleBox ? "title" : el?.dataset.id;

  if (tool === "pointer") {
    if (event.target.closest("button")) {
      return;
    }
    if (editing && editing === which) {
      return;
    }
    if (grab) {
      drag = { kind: "resize", grab, from: { ...boxOf(picked) }, before: snapshot() };
    } else if (which === "title") {
      held = true;
      startEditing("title", easel.title === store.UNTITLED);
      return;
    } else if (which) {
      const again = picked === which;
      pick(which);
      const item = itemOf(which);
      drag = { kind: "move", at, from: { x: item.x, y: item.y }, before: snapshot(), again };
    } else {
      stopEditing();
      pick(null);
      scroller.focus({ preventScroll: true });
      return;
    }
  } else if (tool === "text") {
    held = true;
    tool = "pointer";
    showTool();
    addText(at);
    return;
  } else {
    drag = { kind: "draw", at, points: [[at.x, at.y]], before: snapshot() };
  }
  held = true;
  scroller.focus({ preventScroll: true });
  scroller.setPointerCapture(event.pointerId);
  drag.pointer = event;
});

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
  } else {
    draw(at, event);
  }
});

function move(at, event) {
  const item = itemOf(picked);
  item.x = drag.from.x + at.x - drag.at.x;
  item.y = Math.max(0, drag.from.y + at.y - drag.at.y);
  guides = [];
  // (Cmd or Ctrl held: moved freely)
  if (easel.guides !== false && !(isMac ? event.metaKey : event.ctrlKey)) {
    snap(item);
  }
  render();
}

// onto the nearest edge or middle of the others, within a few points
function snap(item) {
  const others = [boxOf("title"), ...easel.items.filter((one) => one !== item)];
  const lines = (box, axis) => (axis === "x" ? [box.x, box.x + box.w / 2, box.x + box.w] : [box.y, box.y + box.h / 2, box.y + box.h]);
  for (const axis of ["x", "y"]) {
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

function resize(at, event) {
  const item = itemOf(picked);
  const { grab, from } = drag;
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
    Object.assign(item, { fixed: true, w, x: grab.includes("w") ? right - w : from.x });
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
  render();
}

function draw(at, event) {
  let { x, y } = at;
  const start = drag.at;
  if (tool === "arrow" || tool === "freehand") {
    // (every point the pointer passed through, not only one a frame)
    const passed = event.getCoalescedEvents?.() || [];
    for (const one of passed.length ? passed : [event]) {
      const point = toWorld(one);
      const last = drag.points.at(-1);
      if (Math.hypot(point.x - last[0], point.y - last[1]) >= 2 / zoom) {
        drag.points.push([point.x, point.y]);
      }
    }
    if (event.shiftKey) {
      drag.points = [drag.points[0], [x, y]];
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

// lines on the canvas as an item: its box, and its points from that box's corner
function lined(type, paths, color) {
  const all = paths.flat();
  const x = Math.min(...all.map((point) => point[0]));
  const y = Math.min(...all.map((point) => point[1]));
  return {
    type, x, y, color,
    w: Math.max(1, Math.max(...all.map((point) => point[0])) - x),
    h: Math.max(1, Math.max(...all.map((point) => point[1])) - y),
    paths: paths.map((points) => points.map(([px, py]) => [+(px - x).toFixed(1), +(py - y).toFixed(1)])),
  };
}

function shapeFrom({ at, to, points }) {
  if (tool === "arrow" || tool === "freehand") {
    if (points.length < 2) {
      return null;
    }
    return lined(tool, [tool === "arrow" ? straightened(points) : points], FIRST_COLOR[tool]);
  }
  return { type: tool, x: Math.min(at.x, to.x), y: Math.min(at.y, to.y), w: Math.abs(to.x - at.x), h: Math.abs(to.y - at.y), color: FIRST_COLOR[tool] };
}

function endDrag() {
  if (!drag) {
    return;
  }
  const { kind, before, at, again, moved } = drag;
  const which = drag.id;
  drag = null;
  guides = [];
  if (kind === "draw") {
    let item = itemOf(which);
    if (tool === "freehand") {
      if (item) {
        joinStroke(item);
      }
      step(before);
      return;
    }
    if (!item || (tool !== "arrow" && item.w + item.h < 6)) {
      easel.items = easel.items.filter((one) => one.id !== which);
      item = null;
      if (tool !== "arrow") {
        item = { id: store.newId(), type: tool, x: at.x - PLACED / 2, y: at.y - PLACED / 2, w: PLACED, h: PLACED, color: FIRST_COLOR[tool] };
        easel.items.push(item);
      }
    }
    tool = "pointer";
    showTool();
    picked = item?.id || null;
  } else if (kind === "move" && !moved) {
    // (a second click on a text goes into it)
    if (again && itemOf(picked)?.type === "text") {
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
  const near =
    into &&
    item.x < into.x + into.w + NEAR && item.x + item.w > into.x - NEAR &&
    item.y < into.y + into.h + NEAR && item.y + item.h > into.y - NEAR;
  if (!near) {
    stroke = item.id;
    return;
  }
  const out = (one) => one.paths.map((points) => points.map(([x, y]) => [x + one.x, y + one.y]));
  Object.assign(into, lined("freehand", [...out(into), ...out(item)], into.color));
  easel.items = easel.items.filter((one) => one !== item);
}

// by the edge of the page, what's dragged takes the canvas along
setInterval(() => {
  if (!drag?.moved || drag.kind === "draw") {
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
  const item = itemOf(on?.closest(".item")?.dataset.id);
  if (!item || on.closest("button")) {
    return;
  }
  if (item.type === "text") {
    startEditing(item.id);
  } else if (item.type === "link" || (item.type === "capture" && !item.live)) {
    openPage(item, event);
  }
});
world.addEventListener("click", (event) => {
  const act = event.target.closest("button")?.dataset.act;
  const item = act && itemOf(event.target.closest(".item").dataset.id);
  if (act === "open") {
    browserWindow().ZiaEasels.openLink(item.url, item.container);
  } else if (act === "live") {
    toggleLive(item);
  }
});
// (as Arc's opens in a Peek, Zen's Glance)
function openPage(item, event) {
  browserWindow().ZiaEasels.peek(item.url, item.container, event);
}

scroller.addEventListener("wheel", (event) => {
  // (a pinch arrives as a wheel with Ctrl)
  if (event.ctrlKey) {
    event.preventDefault();
    setZoom(zoom * Math.exp(-clamp(event.deltaY, -40, 40) * 0.01), event);
  }
}, { passive: false });
scroller.addEventListener("scroll", () => (picked ? place() : placeLives()), { passive: true });
new ResizeObserver(() => easel && (followWindow(), sizeCanvas(), place())).observe(scroller);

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
  const bars = [...document.querySelectorAll("#tools, .pill, .colors, .corner")];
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
    const yes = await ask({
      ribbon: "Experimental", icon: "play", title: "Replace this screenshot with the live website?",
      text: "See an up-to-date, interactive view of whatever you've captured. This does not work on all sites. You can always flip back to the screenshot by pressing", after: "pause", confirm: "Make it Live",
    });
    if (!yes) {
      return;
    }
    Services.prefs.setBoolPref(LIVE_ASKED, true);
  }
  change(() => (item.live = !item.live));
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

// ---------- A question over the easel, as Arc asks before a capture goes live
function ask({ title, text = "", after = "", field = null, confirm, ribbon = "", icon: picture = "" }) {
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
    const yes = () => (input ? input.value : true);
    row.append(button("Cancel", "esc", "", () => null), button(confirm, "↩", "primary", yes));
    dialog.append(row);
    const end = (answer) => {
      dialog.remove();
      placeLives();
      scroller.focus({ preventScroll: true });
      resolve(answer);
    };
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      end(null);
    });
    dialog.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter" && !event.shiftKey) {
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
  for (const file of files) {
    if (!file.type.startsWith("image/")) {
      continue;
    }
    try {
      const name = await store.addPicture(easel.id, file);
      const img = new Image();
      img.src = store.pictureUrl(easel.id, name);
      await img.decode();
      // (a drawing without a size of its own says 0)
      const [w, h] = [img.naturalWidth || 300, img.naturalHeight || 300];
      const scale = Math.min(1, 560 / w, 560 / h);
      const shift = added.length * 24;
      added.push({ id: store.newId(), type: "image", file: name, w: w * scale, h: h * scale, x: at.x - (w * scale) / 2 + shift, y: Math.max(0, at.y - (h * scale) / 2 + shift) });
    } catch (err) {
      console.error("[Zia] Couldn't add a picture to the easel:", err);
    }
  }
  if (added.length) {
    change(() => easel.items.push(...added));
    pick(added.at(-1).id);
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

async function addLink(url, at = middleOfView()) {
  const item = { id: store.newId(), type: "link", url, ...LINK, x: at.x - LINK.w / 2, y: Math.max(0, at.y - LINK.h / 2) };
  change(() => easel.items.push(item));
  pick(item.id);
  // Its title and picture, read off the page once, without its cookies. (Filled in wherever
  // the card then is, moved or undone and redone, and not a step of its own.)
  const found = await readPage(url).catch(() => null);
  if (found) {
    const mine = itemOf(item.id);
    if (mine) {
      Object.assign(mine, found);
      drawn.get(mine.id)?.replaceChildren();
      changed();
    }
  }
}

const PAGE_LIMIT = 2_000_000;
const PICTURE_LIMIT = 15_000_000;
async function readPage(url) {
  const get = (address) => fetch(address, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(12000) });
  const answer = await get(url);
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
const clipboardTurn = () => clipboard.getNativeClipboardSequenceNumber?.(Ci.nsIClipboard.kGlobalClipboard) ?? null;

function copyPicked(data) {
  const item = itemOf(picked);
  if (!item) {
    return false;
  }
  const text = item.type === "text" ? item.text : item.url || easel.title;
  store.clipboard = { from: easel.id, items: [structuredClone(item)], text, turn: null };
  data.setData("text/plain", text);
  // (for other apps too, once the browser has put it there)
  const note = store.clipboard;
  setTimeout(async () => {
    if ((item.type === "image" || item.type === "capture") && !item.file.endsWith(".svg")) {
      try {
        const img = drawn.get(item.id)?.querySelector("img");
        const paper = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
        paper.getContext("2d").drawImage(img, 0, 0);
        await navigator.clipboard.write([new ClipboardItem({ "image/png": await paper.convertToBlob() })]);
      } catch (err) {
        console.error("[Zia] Couldn't copy the picture:", err);
      }
    }
    note.turn = clipboardTurn();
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
  if (own && (own.turn === null ? own.text === text : own.turn === clipboardTurn())) {
    const items = await store.bring(own.items, own.from, easel.id);
    for (const item of items) {
      const original = own.from === easel.id && itemOf(own.items[0].id);
      Object.assign(item, original ? { x: original.x + 20, y: original.y + 20 } : { x: at.x - item.w / 2, y: Math.max(0, at.y - item.h / 2) });
    }
    change(() => easel.items.push(...items));
    pick(items.at(-1).id);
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

function takeIn(files, text, at) {
  const url = webAddress(text);
  if (files.some((file) => file.type.startsWith("image/"))) {
    addPictures(files, at);
  } else if (url) {
    addLink(url, at);
  } else if (text?.trim()) {
    addText(at, text.trim());
  }
}

scroller.addEventListener("dragover", (event) => event.preventDefault());
scroller.addEventListener("drop", (event) => {
  if (editing) {
    return;
  }
  event.preventDefault();
  const data = event.dataTransfer;
  const link = (data.getData("text/uri-list") || data.getData("text/x-moz-url")).split("\n").find((line) => webAddress(line));
  takeIn([...data.files], link || data.getData("text/plain"), toWorld(event));
});

function duplicate() {
  const item = itemOf(picked);
  if (!item) {
    return;
  }
  const copy = { ...structuredClone(item), id: store.newId(), x: item.x + 20, y: item.y + 20 };
  change(() => easel.items.push(copy));
  pick(copy.id);
}
function removePicked() {
  if (itemOf(picked)) {
    change(() => (easel.items = easel.items.filter((item) => item.id !== picked)));
    pick(null);
  }
}
function restack(toFront) {
  const item = itemOf(picked);
  change(() => {
    const rest = easel.items.filter((one) => one !== item);
    easel.items = toFront ? [...rest, item] : [item, ...rest];
  });
}

// ---------- Menus (the browser's own, so they look and work as its others do)
document.addEventListener("contextmenu", (event) => {
  if (editing || event.target.closest("dialog, #tools")) {
    return;
  }
  event.preventDefault();
  const el = event.target.closest(".item");
  const at = toWorld(event);
  const pasteRow = { label: "Paste", run: () => byMenu.paste(at) };
  let rows;
  if (el) {
    pick(el.dataset.id);
    const item = itemOf(picked);
    rows = [
      { label: "Bring to Front", run: () => restack(true), off: easel.items.at(-1) === item },
      { label: "Send to Back", run: () => restack(false), off: easel.items[0] === item },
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
    ];
    if (item.type === "image" || item.type === "capture") {
      rows.push(
        null,
        { label: item.alt ? "Edit Alt Text…" : "Add Alt Text…", run: () => editAlt(item) },
        easel.thumbnail === item.id
          ? { label: "Reset to Default Thumbnail", run: () => change(() => delete easel.thumbnail) }
          : { label: "Set as Easel Thumbnail", run: () => change(() => (easel.thumbnail = item.id)) }
      );
    }
    if (item.type === "capture") {
      rows.push(
        null,
        ...(item.area ? [{ label: item.live ? "Show Screenshot" : "Show Live Website", run: () => toggleLive(item) }] : []),
        { label: "Copy Capture URL", run: () => browserWindow().ZiaEasels.copy(item.url) }
      );
    }
  } else {
    rows = [
      pasteRow,
      null,
      {
        label: "Color Palette",
        rows: ["vibrant", "chill"].map((name) => ({
          label: name === "chill" ? "Chill" : "Vibrant", radio: (easel.palette === "chill" ? "chill" : "vibrant") === name, run: () => change(() => (easel.palette = name)),
        })),
      },
      null,
      {
        label: "Use Alignment Guides", checked: easel.guides !== false, run: () => {
          easel.guides = easel.guides === false;
          save();
        },
      },
      { label: "Export as Image…", run: exportImage },
    ];
  }
  browserWindow().ZiaEasels.menu(rows, event.screenX, event.screenY);
});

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
  if (editing) {
    if (event.key === "Escape" || (event.key === "Enter" && editing === "title")) {
      take();
      stopEditing();
    }
    return;
  }
  if (accel) {
    if (key === "z") {
      take();
      (event.shiftKey ? redo : undo)();
    } else if (key === "y" && !isMac) {
      take();
      redo();
    } else if (key === "r" && !event.shiftKey && reloadLive()) {
      take();
    } else if (key === "d" && !event.shiftKey && itemOf(picked)) {
      take();
      duplicate();
    }
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  const item = itemOf(picked);
  if (event.key === "Escape") {
    take();
    if (tool === "pointer") {
      pick(null);
    } else {
      useTool("pointer");
    }
  } else if (event.key === "Backspace" || event.key === "Delete") {
    take();
    removePicked();
  } else if (event.key === "Enter" && item?.type === "text") {
    take();
    startEditing(item.id);
  } else if (event.key.startsWith("Arrow") && item) {
    take();
    const by = event.shiftKey ? 10 : 1;
    change(() => {
      item.x += { ArrowLeft: -by, ArrowRight: by }[event.key] || 0;
      item.y = Math.max(0, item.y + ({ ArrowUp: -by, ArrowDown: by }[event.key] || 0));
    });
  } else {
    const found = TOOLS.find((one) => one[2] === key);
    if (found && !event.target.closest?.("button")) {
      take();
      useTool(found[0]);
    }
  }
});

// ---------- A picture of the whole easel: the page once more, out of sight and without its
// tools, drawn off that (so nothing flickers here)
async function picture(pickBox, mostWide) {
  const frame = make("iframe", "still-frame", { src: `${location.pathname}?still#${easel.id}`, tabindex: "-1", "aria-hidden": "true" });
  const ready = new Promise((resolve, reject) => {
    frame.addEventListener("ZiaEaselStill", resolve, { once: true });
    setTimeout(() => reject(new Error("the easel's picture took too long")), 15000);
  });
  document.body.append(frame);
  try {
    await ready;
    const { bounds, paper } = frame.contentWindow.ziaStill;
    const box = pickBox(bounds);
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

async function exportImage() {
  await save();
  const blob = await picture((bounds) => bounds, 8000);
  browserWindow().ZiaEasels.saveImage(blob, easel.title);
}

let covering = false;
async function drawCover() {
  if (covering || drag || editing || store.removed.has(easel.id)) {
    return;
  }
  covering = true;
  try {
    await save();
    const chosen = itemOf(easel.thumbnail);
    const blob = await picture((bounds) => {
      if (chosen) {
        const side = Math.min(chosen.w, chosen.h);
        return { x: chosen.x + bounds.middle, y: chosen.y, w: side, h: side };
      }
      return { x: bounds.middle - 480, y: 0, w: 960, h: 960 };
    }, 320);
    const old = easel.cover;
    easel.cover = await store.addPicture(easel.id, blob);
    await save();
    if (old) {
      store.dropPicture(easel.id, old);
    }
  } catch (err) {
    console.error("[Zia] Couldn't draw the easel's cover:", err);
  }
  covering = false;
}

async function drawStill() {
  await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
  await document.fonts.ready;
  const lowest = Math.max(TITLE.top + titleBox.offsetHeight, ...easel.items.map((item) => item.y + item.h));
  const reach = Math.max(TITLE.width / 2, ...easel.items.map((item) => Math.max(-item.x, item.x + item.w))) + 60;
  window.ziaStill = { bounds: { x: half - reach, y: 0, w: reach * 2, h: lowest + 60, middle: half }, paper: dark ? "rgb(20, 20, 24)" : "rgb(255, 255, 255)" };
  requestAnimationFrame(() => requestAnimationFrame(() => window.frameElement.dispatchEvent(new CustomEvent("ZiaEaselStill"))));
}

// ---------- What this page is to the store
const page = {
  rename(title) {
    change(() => (easel.title = title));
  },
  // items sent here from elsewhere, a capture say
  take(items) {
    change(() => easel.items.push(...items));
    pick(items.at(-1).id);
    const at = items.at(-1);
    scroller.scrollTo({ top: Math.max(0, (at.y + at.h / 2) * zoom - scroller.clientHeight / 2), behavior: "smooth" });
  },
};
const watcher = {
  observe(subject) {
    const { id: which, from } = subject.wrappedJSObject;
    if (which !== easel?.id || from === page) {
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
        render();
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
  wear();
  try {
    easel = await store.load(id);
  } catch (err) {
    showGone();
    return;
  }
  showTool();
  render();
  if (still) {
    drawStill();
    return;
  }
  root.setAttribute("ready", "");
  store.open.set(easel.id, page);
  Services.obs.addObserver(watcher, EASEL_CHANGED);
  followWindow();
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
  }
}
start();
