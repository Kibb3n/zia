// Lists in an easel's text: bullets, numbers and to-dos. The text stays plain, a list's lines with
// their marks written in it ("• milk", "2. eggs", "☑ bread", two spaces for each step in), so it
// copies into anything. Here it's lines: { kind, level, done, text }, each drawn as an element of
// its own, whose mark is easel.css's.
const LINE = /^([ \t]*)([•☐☑]|\d{1,3}\.) (.*)$/;
// as lists are written elsewhere: Markdown, and what other apps copy
const WRITTEN = /^([ \t]*)(?:[-*+•◦▪]\s+)?(?:([-*+•◦▪])|(\d{1,3})[.)]|\[([ xX]?)\]|([☐☑☒✓✔]))\s+(.*)$/;
// what begins one as it's typed, the space after it just pressed
const BEGUN = /^\s*(?:([-*+•])|(\d{1,3})[.)]|\[([ xX]?)\]) $/;
const DEEPEST = 5;
const BULLETS = ["•", "◦", "▪"];
const KINDS = ["bullet", "number", "todo"];

const plain = (text = "") => ({ kind: "", level: 0, text });
const stepsIn = (space) => Math.floor(space.replace(/\t/g, "  ").length / 2);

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

export function readLines(text) {
  return tidy(text.split("\n").map((all) => {
    const [, space, mark, words] = LINE.exec(all) || [];
    if (!mark) {
      return plain(all);
    }
    const line = { kind: mark === "•" ? "bullet" : mark === "☐" || mark === "☑" ? "todo" : "number", level: stepsIn(space), text: words };
    if (line.kind === "todo") {
      line.done = mark === "☑";
    } else if (line.kind === "number") {
      line.start = parseInt(mark);
    }
    return line;
  }));
}
const markOf = (line) => ({ bullet: "•", number: `${line.number}.`, todo: line.done ? "☑" : "☐" }[line.kind]);
const writeLines = (lines) => lines.map((line) => (line.kind ? `${"  ".repeat(line.level)}${markOf(line)} ${line.text}` : line.text)).join("\n");

function readPasted(text) {
  return tidy(text.replace(/\r\n?/g, "\n").split("\n").map((all) => {
    const [found, space, bullet, number, box, sign, words] = WRITTEN.exec(all) || [];
    if (!found) {
      return plain(all);
    }
    const line = { kind: bullet ? "bullet" : number ? "number" : "todo", level: stepsIn(space), text: words };
    if (number) {
      line.start = Number(number);
    } else if (!bullet) {
      line.done = sign ? sign !== "☐" : /x/i.test(box);
    }
    return line;
  }));
}
export const pasted = (text) => writeLines(readPasted(text));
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
    if (para.textContent !== line.text || !para.firstChild) {
      // (an empty line needs something in it to be as tall as the others)
      para.replaceChildren(line.text || document.createElement("br"));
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
// with the text after each change.
export function typeIn(el, text, changed) {
  let lines = readLines(text);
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
    for (const node of para.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (left <= node.length) {
          return [node, left];
        }
        left -= node.length;
      }
    }
    return [para, 0];
  }
  const select = (from, to = from) => getSelection().setBaseAndExtent(...nodeAt(from), ...nodeAt(to));

  // ----- steps
  const now = () => ({ text: writeLines(lines), chosen: chosen() });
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
    changed(writeLines(lines));
  }
  function travel(from, to) {
    // (a key that changed nothing isn't a step)
    while (from.length && from.at(-1).text === writeLines(lines)) {
      from.pop();
    }
    if (composing || !from.length) {
      return;
    }
    to.push(now());
    const then = from.pop();
    lines = readLines(then.text);
    last = { kind: "", at: 0 };
    show(...then.chosen);
  }
  const undo = () => travel(done, undone);
  const redo = () => travel(undone, done);

  // ----- changes
  // words put where some of the text was. Into a line of a list, each line is one more of it.
  function put(from, to, words) {
    const first = lines[from.line];
    const tail = lines[to.line].text.slice(to.at);
    const head = first.text.slice(0, from.at);
    const [begins, ...rest] = readPasted(words);
    // (in the middle of a line, a mark is only more of its words)
    const start = head ? plain(words.split(/\r\n?|\n/)[0]) : begins;
    const into = !head && !first.kind && start.kind ? start : { ...first };
    into.text = head + start.text;
    const more = rest.map((line) => {
      if (!first.kind || !line.text.trim()) {
        return line;
      }
      return line.kind ? { ...line, level: line.level + first.level } : { ...line, kind: first.kind, level: first.level, ...(first.kind === "todo" ? { done: false } : {}) };
    });
    const all = [into, ...more];
    const at = { line: from.line + all.length - 1, at: all.at(-1).text.length };
    all.at(-1).text += tail;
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
    const line = lines[from.line];
    if (line.kind && !line.text) {
      // (on one with nothing in it: a step back out, and then out of the list)
      stepOut(line);
      show(from);
      return;
    }
    const { start, ...same } = line;
    const next = { ...same, text: line.text.slice(from.at) };
    line.text = line.text.slice(0, from.at);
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
      Object.assign(line, plain(line.text));
      delete line.done;
      delete line.start;
    }
  }
  // the lines the selection is on (not one it only just reaches the start of)
  function chosenLines() {
    const [from, to] = chosen();
    return lines.slice(from.line, Math.max(from.line, to.line > from.line && !to.at ? to.line - 1 : to.line) + 1);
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
      paras.forEach((para, i) => (lines[i].text = para.textContent));
      return true;
    }
    // (lines gone or joined by the browser: each of what's left is still marked as it was)
    lines = paras.map((para) => {
      const { list = "", done: isDone, mark } = para.dataset || {};
      const line = { kind: list, level: Number(para.style?.getPropertyValue("--level")) || 0, text: para.textContent };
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
    if (!all || line.kind === "todo" || (line.kind && box === undefined)) {
      return false;
    }
    remember();
    line.text = line.text.slice(at);
    line.kind = bullet ? "bullet" : number ? "number" : "todo";
    delete line.start;
    if (number) {
      line.start = Number(number);
    } else if (!bullet) {
      line.done = /x/i.test(box);
    }
    show({ line: index, at: 0 });
    return true;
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
      return;
    }
    event.preventDefault();
    remember();
    put(from, to, type.startsWith("insert") ? words : "");
  });
  listen("input", (event) => {
    if (event.isComposing || composing) {
      if (read()) {
        changed(writeLines(lines));
      }
      return;
    }
    const same = read();
    if (event.inputType === "insertText" && event.data === " " && begin()) {
      return;
    }
    if (same) {
      changed(writeLines(lines));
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

  listen("keydown", (event) => {
    if (event.isComposing || composing) {
      return;
    }
    const accel = event.metaKey || event.ctrlKey;
    const [from, to] = chosen();
    const line = lines[from.line];
    const caret = from.line === to.line && from.at === to.at;
    if (event.key === "Enter" && accel && chosenLines().some((one) => one.kind === "todo")) {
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

  // what's copied has its marks, unless it's only part of a line
  function copied() {
    const [from, to] = chosen();
    if (from.line === to.line) {
      return lines[from.line].text.slice(from.at, to.at);
    }
    const some = structuredClone(lines.slice(from.line, to.line + 1));
    some.at(-1).text = some.at(-1).text.slice(0, to.at);
    if (from.at) {
      some[0] = plain(some[0].text.slice(from.at));
    }
    return writeLines(some);
  }
  for (const type of ["copy", "cut"]) {
    listen(type, (event) => {
      const words = copied();
      event.preventDefault();
      if (!words) {
        return;
      }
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
    if (words) {
      remember();
      put(...chosen(), words);
    }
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
    // the text as it ended up
    stop() {
      listening.abort();
      if (composing) {
        read();
      }
      return writeLines(tidy(lines));
    },
  };
}
