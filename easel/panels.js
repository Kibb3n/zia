// The easel's two panels, Style and Theme: what's in them, as elements. easel.js shows them and
// acts on what's pressed, by the data- names here (set and value, act, look and value).
import { glyph } from "./glyphs.js";
import { isBold, listOf } from "./lists.js";
import { THEMES, SHADES, PATTERNS, dressOf } from "./themes.js";

// what each kind of thing on an easel can have changed
const SOLID = ["color", "fill", "fillStyle", "width", "dash", "rough", "round", "opacity"];
export const CAN = {
  rectangle: SOLID, diamond: SOLID, ellipse: SOLID.filter((key) => key !== "round"),
  arrow: ["color", "width", "dash", "rough", "route", "start", "end", "opacity"], line: ["color", "width", "dash", "rough", "route", "opacity"],
  freehand: ["color", "width", "opacity"], text: ["color", "format", "list", "font", "size", "align", "opacity"], image: ["round", "opacity"], link: [], capture: [],
  note: ["color", "format", "list", "font", "size", "align", "opacity"],
};
// what can have words in it, or on it, and what can be changed of them once there are some
export const HOLDERS = new Set(["text", "note", "rectangle", "ellipse", "diamond", "arrow", "line"]);
const WORDS = ["format", "list", "font", "size", "align"];
const LABEL = ["format", "font", "size"];
export const canOf = (item) => [...CAN[item.type], ...(CAN[item.type].includes("font") || !item.text ? [] : item.type === "arrow" || item.type === "line" ? LABEL : WORDS)];
const DEFAULTS = {
  color: "black", fill: "same", fillStyle: "solid", width: "medium", dash: "solid", rough: 0, round: false, route: "hand",
  start: "none", end: "arrow", format: false, list: "none", font: "standard", size: 18, align: "left", opacity: 100,
};
const FIRST = { note: { color: "yellow" }, rectangle: { align: "center" }, ellipse: { align: "center" }, diamond: { align: "center" } };
// (a list is in the text itself, and what's bold in its marks)
export const styleOf = (item, key) => (key === "list" ? listOf(item.text || "") : key === "format" ? isBold(item.text || "", item.marks) : item[key] ?? FIRST[item.type]?.[key] ?? (key === "route" && item.type === "line" ? "straight" : DEFAULTS[key]));

const ENDS = [["none", "None", "none"], ["arrow", "Arrow", "arrow"], ["triangle", "Triangle", "triangle"], ["dot", "Dot", "dot"], ["bar", "Bar", "bar"]];
// [name of the row, [value, label, icon (or the text itself)]...]
const ROWS = {
  fillStyle: ["Fill style", [["solid", "Solid", "solid"], ["hachure", "Hatched", "hachure"], ["cross", "Cross-hatched", "cross"]]],
  width: ["Stroke width", [["thin", "Thin", "thin"], ["medium", "Medium", "medium"], ["bold", "Bold", "bold"], ["extra", "Extra bold", "extra"]]],
  dash: ["Stroke style", [["solid", "Solid", "full"], ["dashed", "Dashed", "dashed"], ["dotted", "Dotted", "dotted"]]],
  rough: ["Sloppiness", [[0, "Neat", "neat"], [1, "Sketchy", "sketchy"], [2, "Rough", "rough"]]],
  round: ["Edges", [[false, "Sharp", "sharp"], [true, "Round", "rounded"]]],
  route: ["Line type", [["hand", "As drawn", "handway"], ["straight", "Straight", "straight"], ["elbow", "Elbow", "elbow"]]],
  start: ["Start", ENDS],
  end: ["End", ENDS],
  list: ["List", [["none", "No list", "unlisted"], ["bullet", "Bullets", "bullets"], ["number", "Numbers", "numbers"], ["todo", "To-do", "todo"]]],
  font: ["Font", [["standard", "Standard"], ["serif", "Serif"], ["wide", "Wide"], ["mono", "Mono"], ["hand", "Handwritten"]]],
  size: ["Text size", [[14, "Small", null, "S"], [18, "Medium", null, "M"], [28, "Large", null, "L"], [44, "Extra large", null, "XL"]]],
  align: ["Text align", [["left", "Left", "left"], ["center", "Center", "center"], ["right", "Right", "right"]]],
};
const COLORS = ["black", "white", "gray", "red", "pink", "yellow", "lightGreen", "darkGreen", "lightBlue", "darkBlue", "purple"];

function el(tag, className, attributes = {}, ...children) {
  const made = document.createElement(tag);
  made.className = className;
  for (const [name, value] of Object.entries(attributes)) {
    made.setAttribute(name, value);
  }
  made.append(...children);
  return made;
}
const row = (label, className, ...children) => {
  const name = el("div", "row-name");
  name.textContent = label;
  return el("div", "row", { role: "group", "aria-label": label }, name, el("div", className, {}, ...children));
};
const act = (name, label, icon = name) => el("button", "choice", { "data-act": name, "aria-label": label, title: label }, glyph(icon));

function colorRow(key, now, { colorOf, dark, names }) {
  const dots = COLORS.map((name) => {
    // (black and white trade places on a dark easel, so ink is always ink: named as they show)
    const shown = dark && (name === "black" || name === "white") ? (name === "black" ? "white" : "black") : name;
    const dot = el("button", "swatch", { "data-set": key, "data-value": JSON.stringify(name), "aria-label": names[shown], title: names[shown], "aria-pressed": now === name });
    dot.style.setProperty("--dot", colorOf(name));
    return dot;
  });
  if (key === "fill") {
    dots.unshift(
      el("button", "swatch empty", { "data-set": key, "data-value": '"none"', "aria-label": "No fill", title: "No fill", "aria-pressed": now === "none" }),
      el("button", "swatch as-stroke", { "data-set": key, "data-value": '"same"', "aria-label": "Same as stroke", title: "Same as stroke", "aria-pressed": now === "same" })
    );
  }
  const own = typeof now === "string" && now.startsWith("#");
  const input = el("input", "", { type: "color", "data-set": key, value: own ? now : "#6a7bd6", "aria-label": "Your own color" });
  const mine = el("label", "swatch own", { title: "Your own color", ...(own ? { "aria-pressed": "true" } : {}) }, input);
  if (own) {
    mine.style.setProperty("--dot", now);
  }
  dots.push(mine);
  return row(key === "fill" ? "Fill" : "Color", "swatches", ...dots);
}

function choiceRow(key, now) {
  const [label, choices] = ROWS[key];
  return row(
    label, "choices",
    ...choices.map(([value, name, icon, letters]) => {
      const button = el("button", "choice", { "data-set": key, "data-value": JSON.stringify(value), "aria-label": name, title: name, "aria-pressed": now === value });
      if (key === "font") {
        button.dataset.font = value;
      }
      button.append(icon ? glyph(icon, { flip: key === "start" }) : letters || "Aa");
      return button;
    })
  );
}

// `keys` is what can be changed, `value` what each is now (undefined where they differ)
export function styleRows({ keys, value, paint, count, grouped, typing, crops }) {
  const rows = [];
  for (const key of Object.keys(DEFAULTS)) {
    if (!keys.has(key) || (key === "fillStyle" && value("fill") === "none")) {
      continue;
    }
    if (key === "color" || key === "fill") {
      rows.push(colorRow(key, value(key), paint));
    } else if (key === "format") {
      const bold = act("bold", "Bold", "boldText");
      bold.setAttribute("aria-pressed", !!value(key));
      rows.push(row("Format", "choices", bold, ...(typing ? [act("link", "Link", "chain")] : [])));
    } else if (key === "opacity") {
      const now = value(key) ?? 100;
      const number = el("output", "row-number");
      number.textContent = `${now}%`;
      const made = row("Opacity", "slide", el("input", "", { type: "range", min: 10, max: 100, step: 5, value: now, "data-set": key, "aria-label": "Opacity" }));
      made.firstChild.append(number);
      rows.push(made);
    } else {
      rows.push(choiceRow(key, value(key)));
    }
  }
  if (count) {
    rows.push(row("Layers", "choices", act("back", "Send to back"), act("backward", "Send backward"), act("forward", "Bring forward"), act("front", "Bring to front")));
  }
  if (count > 1) {
    const sides = [["alignLeft", "Align left"], ["alignCenter", "Align center"], ["alignRight", "Align right"], ["alignTop", "Align top"], ["alignMiddle", "Align middle"], ["alignBottom", "Align bottom"]];
    rows.push(row("Align", "choices", ...sides.map((side) => act(...side)), ...(count > 2 ? [act("spreadAcross", "Distribute across"), act("spreadDown", "Distribute down")] : [])));
  }
  if (count) {
    rows.push(row(
      "Actions", "choices", act("duplicate", "Duplicate"), act("trash", "Delete"), act("lock", "Lock"), ...(crops ? [act("crop", "Crop")] : []),
      ...(count > 1 && !grouped ? [act("group", "Group")] : []), ...(grouped ? [act("ungroup", "Ungroup")] : [])
    ));
  }
  return rows;
}

export function lookRows({ look, space, palette, gridSnap, isFirst }) {
  const themes = Object.entries(THEMES).map(([name, { label }]) => {
    const dress = dressOf({ ...look, theme: name }, space);
    const attributes = { title: label, "aria-pressed": look.theme === name };
    const card = name === "own" ? el("label", "theme own", attributes) : el("button", "theme", { ...attributes, "data-look": "theme", "data-value": name });
    const face = el("span", "theme-face");
    face.textContent = "Aa";
    face.style.background = `linear-gradient(${dress.veil}, ${dress.veil}), ${dress.backdrop}, ${dress.dark ? "#1c1c20" : "#fff"}`;
    face.style.color = dress.dark ? "#fff" : "#000";
    face.style.colorScheme = dress.dark ? "dark" : "light";
    const words = el("span", "theme-name");
    words.textContent = label;
    card.append(face, words);
    if (name === "own") {
      card.append(el("input", "", { type: "color", value: look.paper, "data-look": "paper", "aria-label": label }));
    }
    return card;
  });
  const choices = (key, all, now) => Object.entries(all).map(([value, { label = all[value] }]) => {
    const button = el("button", "choice wordy", { "data-look": key, "data-value": value, "aria-pressed": now === value });
    button.textContent = label;
    return button;
  });
  const check = (name, label, on) => {
    const words = el("span", "");
    words.textContent = label;
    return el("label", "check", {}, el("input", "", { type: "checkbox", "data-look": name, ...(on ? { checked: "" } : {}) }), words);
  };
  const first = el("button", "first-look", { "data-act": "firstLook" });
  first.textContent = isFirst ? "New easels look like this" : "Use for new easels";
  first.disabled = isFirst;
  return [
    row("Theme", "themes", ...themes),
    ...(look.theme === "space" ? [row("Shade of the space's color", "choices", ...choices("shade", SHADES, look.shade))] : []),
    row("Background", "choices", ...choices("pattern", PATTERNS, look.pattern)),
    row("Colors to draw with", "choices", ...choices("palette", { vibrant: { label: "Vibrant" }, chill: { label: "Chill" } }, palette)),
    check("gridSnap", "Snap to grid", gridSnap),
    first,
  ];
}
