// Lists in an easel's text: bullets, numbers and to-dos. The text stays plain, a list's lines with
// their marks written in it ("• milk", "2. eggs", "☑ bread", two spaces for each step in), so it
// copies into anything. Here it's lines: { kind, level, done, text, marks }, each drawn as an element
// of its own, whose bullet, number or box is easel.css's. A line's marks are the parts of it that are
// bold, { from, to }, or a link, { from, to, url }. They're kept beside the text, as [line, from, to]
// and [line, from, to, url].
const LINE = /^([ \t]*)([•☐☑]|\d{1,3}\.) (.*)$/;
// as lists are written elsewhere: Markdown, and what other apps copy
const WRITTEN = /^([ \t]*)(?:[-*+•◦▪]\s+)?(?:([-*+•◦▪])|(\d{1,3})[.)]|\[([ xX]?)\]|([☐☑☒✓✔]))\s+(.*)$/;
// what begins one as it's typed, the space after it just pressed
const BEGUN = /^\s*(?:([-*+•])|(\d{1,3})[.)]|\[([ xX]?)\]) $/;
const DEEPEST = 5;
const BULLETS = ["•", "◦", "▪"];
const KINDS = ["bullet", "number", "todo"];

// (a full stop or bracket after an address isn't part of it)
const ADDRESS = /\bhttps?:\/\/[^\s<>"]*[^\s<>"'.,;:!?)\]]/gi;

const plain = (text = "", marks = []) => ({ kind: "", level: 0, text, marks });
const stepsIn = (space) => Math.floor(space.replace(/\t/g, "  ").length / 2);

// ---------- Marks
// each kind joined up where they touch, in order
function neat(marks) {
  const all = [];
  for (const some of Map.groupBy(marks, (mark) => mark.url ?? "").values()) {
    let last = null;
    for (const mark of some.filter(({ from, to }) => to > from).sort((a, b) => a.from - b.from)) {
      if (last && mark.from <= last.to) {
        last.to = Math.max(last.to, mark.to);
      } else {
        last = { ...mark };
        all.push(last);
      }
    }
  }
  return all.sort((a, b) => a.from - b.from || (a.url ?? "").localeCompare(b.url ?? ""));
}
const part = ({ text, marks }, from, to = text.length) => ({
  text: text.slice(from, to),
  marks: neat(marks.map((mark) => ({ ...mark, from: Math.max(mark.from, from) - from, to: Math.min(mark.to, to) - from }))),
});
const joined = (a, b) => ({ text: a.text + b.text, marks: neat([...a.marks, ...b.marks.map((mark) => ({ ...mark, from: mark.from + a.text.length, to: mark.to + a.text.length }))]) });
// some of a line made bold or a link, or no longer
function setMark(line, from, to, url, on) {
  const others = line.marks.filter((mark) => !mark.url !== !url);
  const cut = line.marks.filter((mark) => !mark.url === !url).flatMap((mark) => [{ ...mark, to: Math.min(mark.to, from) }, { ...mark, from: Math.max(mark.from, to) }]);
  line.marks = neat([...others, ...cut, ...(on ? [{ from, to, ...(url ? { url } : {}) }] : [])]);
}
const isBoldFrom = (line, from, to) => line.marks.some((mark) => !mark.url && mark.from <= from && mark.to >= to);
function addressIn(text) {
  try {
    return new URL(text).href;
  } catch (err) {
    return null;
  }
}
// the addresses written in a line, made links
function linkUp(line) {
  for (const found of line.text.matchAll(ADDRESS)) {
    const [from, to] = [found.index, found.index + found[0].length];
    const url = addressIn(found[0]);
    if (url && !line.marks.some((mark) => mark.url && mark.from < to && mark.to > from)) {
      line.marks = neat([...line.marks, { from, to, url }]);
    }
  }
  return line;
}

// Nothing more than a step further in than what it's under, and the numbers counted. A list starts
// at 1, or at the number its first line was written with.
function tidy(lines) {
  const next = [];
  let above = -1;
  for (const line of lines) {
    line.level = line.kind ? Math.min(line.level, above + 1, DEEPEST) : 0;
    above = line.kind ? line.level : -1;
    if (line.kind !== "number") {
      next.length = Math.min(next.length, line.kind ? line.level : 0);
      continue;
    }
    if (next[line.level]) {
      delete line.start;
    }
    line.number = next[line.level] || (line.start ?? 1);
    next[line.level] = line.number + 1;
    next.length = line.level + 1;
  }
  return lines;
}

export function readLines(text, marks = []) {
  const lines = tidy(text.split("\n").map((all) => {
    const [, space, mark, words] = LINE.exec(all) || [];
    if (!mark) {
      return plain(all);
    }
    const line = { kind: mark === "•" ? "bullet" : mark === "☐" || mark === "☑" ? "todo" : "number", level: stepsIn(space), text: words, marks: [] };
    if (line.kind === "todo") {
      line.done = mark === "☑";
    } else if (line.kind === "number") {
      line.start = parseInt(mark);
    }
    return line;
  }));
  for (const [index, from, to, url] of marks || []) {
    const line = lines[index];
    if (line) {
      line.marks.push({ from, to: Math.min(to, line.text.length), ...(url ? { url } : {}) });
    }
  }
  lines.forEach((line) => (line.marks = neat(line.marks)));
  return lines;
}
const markOf = (line) => ({ bullet: "•", number: `${line.number}.`, todo: line.done ? "☑" : "☐" }[line.kind]);
const writeLines = (lines) => lines.map((line) => (line.kind ? `${"  ".repeat(line.level)}${markOf(line)} ${line.text}` : line.text)).join("\n");
const writeMarks = (lines) => lines.flatMap(({ kind, text, marks }, i) => {
  // (a line that's plain, and reads as a list's: "1. " with the list undone)
  const more = kind ? 0 : text.length - (LINE.exec(text)?.[3] ?? text).length;
  return marks.filter((mark) => mark.to > more).map(({ from, to, url }) => [i, Math.max(0, from - more), to - more, ...(url ? [url] : [])]);
});

function readPasted(text) {
  return tidy(text.replace(/\r\n?/g, "\n").split("\n").map((all) => {
    const [found, space, bullet, number, box, sign, words] = WRITTEN.exec(all) || [];
    if (!found) {
      return linkUp(plain(all));
    }
    const line = linkUp({ kind: bullet ? "bullet" : number ? "number" : "todo", level: stepsIn(space), text: words, marks: [] });
    if (number) {
      line.start = Number(number);
    } else if (!bullet) {
      line.done = sign ? sign !== "☐" : /x/i.test(box);
    }
    return line;
  }));
}
export function pasted(text) {
  const lines = readPasted(text);
  return { text: writeLines(lines), marks: writeMarks(lines) };
}
export const isBlank = (text) => readLines(text).every((line) => !line.text.trim());

// what kind of list some lines are: "none", or undefined where they differ
function kindIn(lines) {
  const some = lines.filter((line) => line.text.trim());
  const kinds = new Set((some.length ? some : lines).map((line) => line.kind || "none"));
  return kinds.size === 1 ? [...kinds][0] : undefined;
}
export const listOf = (text) => kindIn(readLines(text));

function makeList(lines, kind) {
  const some = lines.filter((line) => line.text.trim());
  for (const line of some.length ? some : lines) {
    if (kind !== line.kind) {
      delete line.start;
      delete line.done;
    }
    line.kind = KINDS.includes(kind) ? kind : "";
    if (kind === "todo") {
      line.done ??= false;
    }
  }
}
export function asList(text, kind) {
  const lines = readLines(text);
  makeList(lines, kind);
  return writeLines(tidy(lines));
}
export function ticked(text, index) {
  const lines = readLines(text);
  lines[index].done = !lines[index].done;
  return writeLines(lines);
}

const boldParts = (lines) => lines.filter((line) => line.text.trim());
export const isBold = (text, marks) => {
  const lines = boldParts(readLines(text, marks));
  return !!lines.length && lines.every((line) => isBoldFrom(line, 0, line.text.length));
};
// all of a text's marks, with it all bold or none of it
export function boldened(text, marks, on) {
  const lines = readLines(text, marks);
  boldParts(lines).forEach((line) => setMark(line, 0, line.text.length, null, on));
  return writeMarks(lines);
}

// ---------- A line's element, and back
function fill(para, { text, marks }) {
  if (!text) {
    // (an empty line needs something in it to be as tall as the others)
    para.replaceChildren(document.createElement("br"));
    return;
  }
  const cuts = [...new Set([0, text.length, ...marks.flatMap(({ from, to }) => [from, to])])].sort((a, b) => a - b);
  para.replaceChildren(...cuts.slice(1).map((to, i) => {
    const on = marks.filter((mark) => mark.from <= cuts[i] && mark.to >= to);
    let node = document.createTextNode(text.slice(cuts[i], to));
    const wrap = (tag) => {
      const el = document.createElement(tag);
      el.append(node);
      node = el;
      return el;
    };
    if (on.some((mark) => !mark.url)) {
      wrap("b");
    }
    const link = on.find((mark) => mark.url);
    if (link) {
      const el = wrap("span");
      el.className = "web";
      el.dataset.url = link.url;
      el.title = link.url;
    }
    return node;
  }));
}
function* textsIn(para) {
  const walk = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    yield walk.currentNode;
  }
}
function readPara(para) {
  let text = "";
  const marks = [];
  for (const node of textsIn(para)) {
    const [from, to] = [text.length, text.length + node.length];
    const url = node.parentElement.closest(".web")?.dataset.url;
    text += node.data;
    marks.push(...(node.parentElement.closest("b") ? [{ from, to }] : []), ...(url ? [{ from, to, url }] : []));
  }
  return { text, marks: neat(marks) };
}
const alike = (a, b) => a.text === b.text && JSON.stringify(a.marks) === JSON.stringify(b.marks);

// ---------- Drawing. Only what's different is touched, so typing isn't disturbed
export function drawLines(el, lines) {
  while (el.childNodes.length > lines.length) {
    el.lastChild.remove();
  }
  lines.forEach((line, i) => {
    let para = el.childNodes[i];
    if (!para?.classList?.contains("para")) {
      const made = document.createElement("div");
      made.className = "para";
      para ? para.replaceWith(made) : el.append(made);
      para = made;
    }
    if (!para.firstChild || !alike(readPara(para), line)) {
      fill(para, line);
    }
    const marks = {
      "data-list": line.kind || null,
      "data-mark": line.kind === "number" ? markOf(line) : line.kind === "bullet" ? BULLETS[line.level % BULLETS.length] : null,
      "data-done": line.done ? "" : null,
    };
    for (const [name, value] of Object.entries(marks)) {
      if (value === null) {
        para.removeAttribute(name);
      } else if (para.getAttribute(name) !== value) {
        para.setAttribute(name, value);
      }
    }
    if (line.level) {
      para.style.setProperty("--level", line.level);
    } else {
      para.removeAttribute("style");
    }
  });
}

// which line's box is at a point in the text's element, or -1
export function boxAt(el, x, y) {
  return [...el.children].findIndex((para) => {
    if (para.dataset.list !== "todo") {
      return false;
    }
    const look = getComputedStyle(para);
    const words = para.offsetLeft + parseFloat(look.paddingInlineStart);
    return x < words && x > words - parseFloat(look.fontSize) * 1.6 && y >= para.offsetTop && y < para.offsetTop + parseFloat(look.lineHeight);
  });
}

// ---------- Typing. The browser does it within a line; what makes, joins or changes lines is done
// here, and so is undoing, as the browser's own undo knows nothing of that. `changed` is called
// with the text and its marks after each change.
let lately = null; // what was last copied here, with its marks
export function typeIn(el, { text, marks }, changed) {
  let lines = readLines(text, marks);
  let bold = null; // whether what's typed next is to be, if that was asked for
  const tell = () => changed(writeLines(lines), writeMarks(lines));
  let undone = [];
  const done = [];
  let last = { kind: "", at: 0 }; // the step under way: letters typed together are one
  let composing = false;
  const listening = new AbortController();
  const listen = (type, act) => el.addEventListener(type, act, { signal: listening.signal });
  drawLines(el, lines);

  // ----- a place in the text: { line, at }
  const endOf = (line) => ({ line, at: lines[line].text.length });
  function spot(node, offset) {
    if (node === el) {
      return offset < lines.length ? { line: offset, at: 0 } : endOf(lines.length - 1);
    }
    const para = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest(".para");
    const line = [...el.children].indexOf(para);
    if (line < 0 || line >= lines.length) {
      return endOf(lines.length - 1);
    }
    const before = document.createRange();
    before.setStart(para, 0);
    before.setEnd(node, offset);
    return { line, at: Math.min(before.toString().length, lines[line].text.length) };
  }
  const rangeOf = (range) => [spot(range.startContainer, range.startOffset), spot(range.endContainer, range.endOffset)];
  function chosen() {
    const selection = getSelection();
    return selection.rangeCount && el.contains(selection.anchorNode) ? rangeOf(selection.getRangeAt(0)) : [endOf(lines.length - 1), endOf(lines.length - 1)];
  }
  function nodeAt({ line, at }) {
    const para = el.children[line];
    let left = at;
    for (const node of textsIn(para)) {
      if (left <= node.length) {
        return [node, left];
      }
      left -= node.length;
    }
    return [para, 0];
  }
  const select = (from, to = from) => getSelection().setBaseAndExtent(...nodeAt(from), ...nodeAt(to));

  // ----- steps
  const now = () => ({ text: writeLines(lines), marks: writeMarks(lines), chosen: chosen() });
  function remember(kind = "") {
    const time = Date.now();
    if (!kind || kind !== last.kind || time - last.at > 800 || time - last.from > 4000) {
      done.push(now());
      last = { kind, from: time };
    }
    last.at = time;
    undone = [];
  }
  function show(from, to) {
    tidy(lines);
    drawLines(el, lines);
    select(from, to);
    tell();
  }
  function travel(from, to) {
    // (a key that changed nothing isn't a step)
    const is = JSON.stringify([writeLines(lines), writeMarks(lines)]);
    while (from.length && JSON.stringify([from.at(-1).text, from.at(-1).marks]) === is) {
      from.pop();
    }
    if (composing || !from.length) {
      return;
    }
    to.push(now());
    const then = from.pop();
    lines = readLines(then.text, then.marks);
    last = { kind: "", at: 0 };
    show(...then.chosen);
  }
  const undo = () => travel(done, undone);
  const redo = () => travel(undone, done);

  // ----- changes
  // words put where some of the text was. Into a line of a list, each line is one more of it.
  function put(from, to, words, given = null) {
    const first = lines[from.line];
    const head = part(first, 0, from.at);
    const tail = part(lines[to.line], to.at);
    const [begins, ...rest] = given || readPasted(words);
    // (in the middle of a line, a list's mark is only more of its words)
    const start = head.text && !given ? linkUp(plain(words.split(/\r\n?|\n/)[0])) : begins;
    const into = !head.text && !first.kind && start.kind ? { ...start } : { ...first, ...joined(head, start) };
    const more = rest.map((line) => {
      if (!first.kind || !line.text.trim()) {
        return line;
      }
      return line.kind ? { ...line, level: line.level + first.level } : { ...line, kind: first.kind, level: first.level, ...(first.kind === "todo" ? { done: false } : {}) };
    });
    const all = [into, ...more];
    const last = all.at(-1);
    const at = { line: from.line + all.length - 1, at: last.text.length };
    Object.assign(last, joined(last, tail));
    lines.splice(from.line, to.line - from.line + 1, ...all);
    show(at);
  }
  const erase = (from, to) => put(from, to, "");

  function newLine() {
    remember();
    const [from, to] = chosen();
    if (from.line !== to.line || from.at !== to.at) {
      erase(from, to);
    }
    linkTyped(0);
    const line = lines[from.line];
    if (line.kind && !line.text) {
      // (on one with nothing in it: a step back out, and then out of the list)
      stepOut(line);
      show(from);
      return;
    }
    const { start, ...same } = line;
    const next = { ...same, ...part(line, from.at) };
    Object.assign(line, part(line, 0, from.at));
    if (line.kind === "todo") {
      // (made above a line that's done, it's the new one that isn't)
      [line.done, next.done] = from.at ? [line.done, false] : [false, line.done];
    }
    lines.splice(from.line + 1, 0, next);
    show({ line: from.line + 1, at: 0 });
  }
  function stepOut(line) {
    if (line.level) {
      line.level--;
    } else {
      line.kind = "";
      delete line.done;
      delete line.start;
    }
  }
  // the lines the selection is on (not one it only just reaches the start of)
  function chosenLines() {
    const [from, to] = chosen();
    return lines.slice(from.line, Math.max(from.line, to.line > from.line && !to.at ? to.line - 1 : to.line) + 1);
  }
  // the same, as the part of each that's in the selection
  function chosenParts() {
    const [from, to] = chosen();
    return lines.slice(from.line, to.line + 1).map((line, i) => ({ line, from: i ? 0 : from.at, to: from.line + i === to.line ? to.at : line.text.length })).filter((one) => one.to > one.from);
  }
  function edit(act) {
    const at = chosen();
    remember();
    act(chosenLines());
    show(...at);
  }

  // what was typed, taken from the page: false if the lines aren't as they were
  function read() {
    const paras = [...el.childNodes];
    if (paras.length === lines.length && paras.every((para) => para.classList?.contains("para"))) {
      paras.forEach((para, i) => Object.assign(lines[i], readPara(para)));
      return true;
    }
    // (lines gone or joined by the browser: each of what's left is still marked as it was)
    lines = paras.map((para) => {
      const { list = "", done: isDone, mark } = para.dataset || {};
      const line = { level: Number(para.style?.getPropertyValue("--level")) || 0, ...(para.dataset ? readPara(para) : plain(para.textContent)), kind: list };
      if (list === "todo") {
        line.done = isDone !== undefined;
      } else if (list === "number") {
        line.start = parseInt(mark);
      }
      return line;
    });
    if (!lines.length) {
      lines = [plain()];
    }
    return false;
  }
  // "- ", "1. " or "[] " at the start of a line begins a list
  function begin() {
    const [{ line: index, at }] = chosen();
    const line = lines[index];
    const [all, bullet, number, box] = BEGUN.exec(line.text.slice(0, at)) || [];
    // (a box can be begun in another list, as Markdown's are)
    const kind = bullet ? "bullet" : number ? "number" : "todo";
    if (!all || (line.kind && line.kind !== kind && box === undefined)) {
      return false;
    }
    remember();
    Object.assign(line, part(line, at));
    if (line.kind === kind) {
      // (typed out of habit: it's one already)
      show({ line: index, at: 0 });
      return true;
    }
    line.kind = kind;
    delete line.start;
    if (number) {
      line.start = Number(number);
    } else if (!bullet) {
      line.done = /x/i.test(box);
    }
    show({ line: index, at: 0 });
    return true;
  }

  // an address just typed, as far as so many letters before the caret, made a link
  function linkTyped(back) {
    const [{ line: index, at }] = chosen();
    const line = lines[index];
    const start = line.text.slice(0, at + back).search(/\S+$/);
    const found = start < 0 ? null : linkUp({ ...part(line, start, at + back) });
    if (!found?.marks.some((mark) => mark.url) || line.marks.some((mark) => mark.url && mark.to > start && mark.from < at)) {
      return false;
    }
    line.marks = neat([...line.marks, ...found.marks.filter((mark) => mark.url).map((mark) => ({ ...mark, from: mark.from + start, to: mark.to + start }))]);
    return true;
  }
  const boldNow = ([from, to]) => {
    if (from.line === to.line && from.at === to.at) {
      return bold ?? isBoldFrom(lines[from.line], Math.max(0, from.at - 1), Math.max(1, from.at));
    }
    const parts = chosenParts();
    return !!parts.length && parts.every((one) => isBoldFrom(one.line, one.from, one.to));
  };
  // some lines past the next ones, with what's further in under them
  function moveLines(up) {
    const [from, to] = chosen();
    const under = (index) => {
      let last = index;
      while (lines[index].kind && lines[last + 1]?.kind && lines[last + 1].level > lines[index].level) {
        last++;
      }
      return last;
    };
    let first = from.line;
    const last = Math.max(under(first), under(to.line > first && !to.at ? to.line - 1 : to.line));
    let [middle, end] = [last + 1, 0];
    if (up) {
      middle = first;
      end = last;
      first--;
      while (first > 0 && lines[middle].kind && lines[first].kind && lines[first].level > lines[middle].level) {
        first--;
      }
    } else if (middle < lines.length) {
      end = under(middle);
    }
    if (first < 0 || middle >= lines.length) {
      return;
    }
    remember();
    const [above, below] = [lines.slice(first, middle), lines.slice(middle, end + 1)];
    if (above[0].start && below[0].kind === "number") {
      // (a list goes on from the number it started at)
      below[0].start = above[0].start;
      delete above[0].start;
    }
    lines.splice(first, end + 1 - first, ...below, ...above);
    const by = up ? -above.length : below.length;
    show({ ...from, line: from.line + by }, { ...to, line: Math.min(lines.length - 1, to.line + by) });
  }

  listen("beforeinput", (event) => {
    const { inputType: type } = event;
    if (type === "historyUndo" || type === "historyRedo") {
      event.preventDefault();
      (type === "historyUndo" ? undo : redo)();
      return;
    }
    if (event.isComposing || composing) {
      return;
    }
    if (type === "insertParagraph" || type === "insertLineBreak") {
      event.preventDefault();
      newLine();
      return;
    }
    const [target] = event.getTargetRanges();
    const [from, to] = target ? rangeOf(target) : chosen();
    const words = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
    if (from.line === to.line && !words.includes("\n") && target?.startContainer !== el) {
      remember(type.startsWith("insert") ? "type" : "erase");
      const line = lines[from.line];
      // (typed at the end of a link, it's after it)
      const byLink = line.marks.some((mark) => mark.url && (mark.from === from.at || mark.to === from.at));
      if (type === "insertText" && words && from.at === to.at && (bold !== null || byLink)) {
        event.preventDefault();
        put(from, to, words, [plain(words, boldNow([from, to]) ? [{ from: 0, to: words.length }] : [])]);
        bold = null;
      }
      return;
    }
    event.preventDefault();
    remember();
    put(from, to, type.startsWith("insert") ? words : "");
  });
  listen("input", (event) => {
    if (event.isComposing || composing) {
      if (read()) {
        tell();
      }
      return;
    }
    const same = read();
    if (event.inputType === "insertText" && event.data === " " && begin()) {
      return;
    }
    const linked = event.data === " " && linkTyped(-1);
    if (same && !linked) {
      tell();
    } else {
      show(...chosen());
    }
  });
  listen("compositionstart", () => {
    remember();
    composing = true;
  });
  listen("compositionend", () => {
    // (after the input event that ends it)
    setTimeout(() => {
      composing = false;
      if (!listening.signal.aborted) {
        read();
        show(...chosen());
      }
    });
  });

  listen("mousedown", () => (bold = null));
  listen("keydown", (event) => {
    if (event.isComposing || composing) {
      return;
    }
    if (/^(Arrow|Home|End|Page)/.test(event.key)) {
      bold = null;
    }
    const accel = event.metaKey || event.ctrlKey;
    const [from, to] = chosen();
    const line = lines[from.line];
    const caret = from.line === to.line && from.at === to.at;
    if (event.altKey && !accel && !event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      moveLines(event.key === "ArrowUp");
    } else if (event.key === "Enter" && accel && chosenLines().some((one) => one.kind === "todo")) {
      event.preventDefault();
      edit((some) => {
        const boxes = some.filter((one) => one.kind === "todo");
        const all = boxes.every((one) => one.done);
        boxes.forEach((one) => (one.done = !all));
      });
    } else if (event.key === "Enter" && !accel) {
      event.preventDefault();
      newLine();
    } else if (event.key === "Tab" && !accel && !event.altKey && chosenLines().some((one) => one.kind)) {
      event.preventDefault();
      edit((some) => some.forEach((one) => one.kind && (one.level = Math.max(0, one.level + (event.shiftKey ? -1 : 1)))));
    } else if (event.key === "Backspace" && caret && !from.at && (line.kind || from.line)) {
      event.preventDefault();
      remember();
      if (line.kind) {
        stepOut(line);
        show(from);
      } else {
        erase(endOf(from.line - 1), from);
      }
    }
  });

  // what's copied has its bullets and boxes, unless it's only part of a line
  function copied() {
    const [from, to] = chosen();
    if (from.line === to.line) {
      const some = part(lines[from.line], from.at, to.at);
      return [plain(some.text, some.marks)];
    }
    const some = structuredClone(lines.slice(from.line, to.line + 1));
    Object.assign(some.at(-1), part(some.at(-1), 0, to.at));
    if (from.at) {
      const { text: rest, marks: on } = part(some[0], from.at);
      some[0] = plain(rest, on);
    }
    return some;
  }
  for (const type of ["copy", "cut"]) {
    listen(type, (event) => {
      const some = copied();
      const words = writeLines(some);
      event.preventDefault();
      if (!words) {
        return;
      }
      lately = { words, lines: some };
      event.clipboardData.setData("text/plain", words);
      if (type === "cut") {
        remember();
        erase(...chosen());
      }
    });
  }
  listen("paste", (event) => {
    event.preventDefault();
    const words = event.clipboardData.getData("text/plain");
    const [from, to] = chosen();
    if (!words) {
      return;
    }
    remember();
    const url = /^https?:\/\/\S+$/i.test(words.trim()) && addressIn(words.trim());
    if (url && from.line === to.line && from.at < to.at) {
      // (an address over some words: they're a link to it)
      setMark(lines[from.line], from.at, to.at, url, true);
      show(from, to);
      return;
    }
    put(from, to, words, lately?.words === words ? structuredClone(lately.lines) : null);
  });

  return {
    undo, redo,
    kind: () => kindIn(chosenLines()),
    list: (kind) => edit((some) => makeList(some, kind)),
    tick(index) {
      const at = chosen();
      remember();
      lines[index].done = !lines[index].done;
      show(...at);
    },
    isBold: () => boldNow(chosen()),
    embolden() {
      const [from, to] = chosen();
      const on = !boldNow([from, to]);
      if (from.line === to.line && from.at === to.at) {
        bold = on;
        return;
      }
      remember();
      chosenParts().forEach((one) => setMark(one.line, one.from, one.to, null, on));
      show(from, to);
    },
    // the link the selection is in, or where one would go: { at, url }
    link() {
      const [from, to] = chosen();
      const mark = from.line === to.line && lines[from.line].marks.find((one) => one.url && one.from <= from.at && one.to >= to.at);
      return mark ? { at: [{ line: from.line, at: mark.from }, { line: from.line, at: mark.to }], url: mark.url } : { at: [from, to], url: "" };
    },
    // (its address, "" for none, or null to leave it all as it was)
    setLink({ at: [from, to] }, url) {
      el.focus({ preventScroll: true });
      select(from, to);
      if (url === null) {
        return;
      }
      remember();
      if (from.line === to.line && from.at === to.at) {
        put(from, to, url, [plain(url, url ? [{ from: 0, to: url.length, url }] : [])]);
        return;
      }
      chosenParts().forEach((one) => setMark(one.line, one.from, one.to, url || "none", !!url));
      show(from, to);
    },
    // the text as it ended up
    stop() {
      listening.abort();
      if (composing) {
        read();
      }
      tidy(lines);
      return { text: writeLines(lines), marks: writeMarks(lines) };
    },
  };
}
