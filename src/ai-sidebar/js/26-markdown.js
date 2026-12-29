  // ---------- markdown -> DOM ----------
  const INLINE_RE =
    /(\*\*[^*]+\*\*|`[^`]+`|~~[^~]+~~|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)]+\)|\[\d{1,2}\]|https?:\/\/[^\s<>()]+)/;
  const linkEl = (url, text) => {
    const u = url.replace(/[.,;:]+$/, "");
    const a = h("a", {
      className: "zia-ai-link",
      href: "#",
      title: u,
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        openLink(u);
      },
    });
    const fav = /^https?:/.test(u) ? favImg("zia-ai-fav", "page-icon:" + u) : null;
    if (fav) {
      a.append(fav);
    }
    a.append(text);
    return a;
  };

  // seek is an optional (seconds) => void; when given, [mm:ss] / mm:ss become clickable jump links
  const citeEl = (src, n) =>
    citeHover(
      h("a", {
        className: "zia-ai-cite",
        href: "#",
        textContent: String(n),
        onclick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          hideCite(true);
          openLink(src.url);
        },
      }),
      src
    );
  // cites: numbered web sources so a bare [1] becomes a clickable chip
  const inline = (s, seek, cites) =>
    s
      .split(INLINE_RE)
      .filter(Boolean)
      .flatMap((t) => {
        if (t.startsWith("**") && t.endsWith("**") && t.length > 4) {
          return [h("strong", {}, ...inline(t.slice(2, -2), seek, cites))];
        }
        if (t.startsWith("`") && t.endsWith("`") && t.length > 2) {
          return [h("code", { textContent: t.slice(1, -1) })];
        }
        if (t.startsWith("~~") && t.endsWith("~~") && t.length > 4) {
          return [h("del", { textContent: t.slice(2, -2) })];
        }
        if (t.length > 2 && t[0] === "*" && t.endsWith("*") && t[1] !== "*") {
          return [h("em", {}, ...inline(t.slice(1, -1), seek, cites))];
        }
        const cm = t.match(/^\[(\d{1,2})\]$/);
        if (cm) {
          const src = cites?.[+cm[1] - 1];
          return [src ? citeEl(src, cm[1]) : document.createTextNode(t)];
        }
        const md = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (md) {
          return [linkEl(md[2], md[1])];
        }
        if (/^https?:\/\//.test(t)) {
          return [linkEl(t, t.replace(/^https?:\/\/(www\.)?/, "").slice(0, 48))];
        }
        if (!seek) {
          return [document.createTextNode(t)];
        }
        const out = [];
        let last = 0,
          m;
        TS_RE.lastIndex = 0;
        while ((m = TS_RE.exec(t))) {
          if (m.index > last) {
            out.push(document.createTextNode(t.slice(last, m.index)));
          }
          const secs = tsToSeconds(m[1]);
          out.push(
            h("a", {
              className: "zia-ai-ts",
              textContent: m[1],
              href: "#",
              title: `Jump to ${m[1]}`,
              onclick: (e) => {
                e.preventDefault();
                e.stopPropagation();
                seek(secs);
              },
            })
          );
          last = m.index + m[0].length;
        }
        if (!out.length) {
          return [document.createTextNode(t)];
        }
        if (last < t.length) {
          out.push(document.createTextNode(t.slice(last)));
        }
        return out;
      });

  // the icon turns into a tick for a moment, so you can see it worked
  const copyBtn = (getText, label = "Copy") => {
    const txt = h("span", { textContent: label });
    const b = h(
      "button",
      {
        className: "zia-ai-mini zia-ai-copybtn",
        title: "Copy",
        onclick: () => {
          copyText(getText());
          clearTimeout(b._t);
          b.classList.add("zia-ai-copied");
          b.replaceChildren(icon("check"), h("span", { textContent: "Copied" }));
          if (motionOK()) {
            b.firstChild.animate(
              [
                { transform: "scale(0.4)", opacity: 0 },
                { transform: "scale(1.2)", opacity: 1, offset: 0.6 },
                { transform: "none", opacity: 1 },
              ],
              { duration: 320, easing: EASE }
            );
          }
          b._t = setTimeout(() => {
            b.classList.remove("zia-ai-copied");
            b.replaceChildren(icon("copy"), txt);
          }, 1400);
        },
      },
      icon("copy"),
      txt
    );
    return b;
  };

  const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  const splitRow = (ln) =>
    ln
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((c) => c.trim());

  // How long a freshly streamed slice takes to fade in. Must match .zia-ai-chunk-in in the stylesheet.
  const CHUNK_MS = 420;
  // fades: the slices of `text` still fading in, as [{ from, to, t }] (character offsets, and when that slice first appeared). Each is
  // drawn already part-way through its fade (a negative animation-delay), so re-rendering never restarts a fade or snaps a half-faded
  // slice to full strength: that restart, ten times a second, was the flicker at the end of the text while an answer streamed.
  function renderMd(el, text, seek, fades = null, cites = null) {
    const out = document.createElementNS(NS, "div");
    const now = performance.now();
    const live = Array.isArray(fades) ? fades.filter((f) => now - f.t < CHUNK_MS && f.to > f.from) : [];
    const lines = text.split("\n");
    const starts = [];
    let off = 0;
    for (const l of lines) {
      starts.push(off);
      off += l.length + 1;
    }
    // split a line's content at the edges of the slices still fading, and wrap those pieces so they carry on easing in
    const frag = (content, cStart) => {
      if (!live.length) {
        return inline(content, seek, cites);
      }
      const cuts = new Set([0, content.length]);
      for (const f of live) {
        for (const x of [f.from - cStart, f.to - cStart]) {
          if (x > 0 && x < content.length) {
            cuts.add(x);
          }
        }
      }
      const pts = [...cuts].sort((a, b) => a - b);
      const outNodes = [];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k],
          b = pts[k + 1],
          piece = content.slice(a, b);
        const f = live.find((x) => x.from <= cStart + a && cStart + b <= x.to);
        if (!f) {
          outNodes.push(...inline(piece, seek, cites));
          continue;
        }
        const span = h("span", { className: "zia-ai-chunk-in" }, ...inline(piece, seek, cites));
        span.setAttribute("style", `animation-delay: -${Math.round(now - f.t)}ms`);
        outNodes.push(span);
      }
      return outNodes;
    };
    renderBlocks(out, lines, starts, frag, seek, cites);
    morph(el, out);
  }
  function renderBlocks(el, lines, starts, frag, seek, cites) {
    const stack = []; // open (possibly nested) lists: { indent, tag, el, lastLi }
    let i = 0;
    while (i < lines.length) {
      const raw = lines[i];
      const line = raw.trim();
      const fence = line.match(/^```\s*([\w+#.-]*)/);
      if (fence) {
        stack.length = 0;
        const code = [];
        let j = i + 1;
        while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) {
          code.push(lines[j++]);
        }
        const src = code.join("\n");
        el.append(
          h(
            "div",
            { className: "zia-ai-code" },
            h(
              "div",
              { className: "zia-ai-code-head" },
              h("span", { textContent: fence[1] || "code" }),
              copyBtn(() => src)
            ),
            h("pre", {}, h("code", { textContent: src }))
          )
        );
        i = j + 1;
        continue;
      }
      if (line.includes("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes("-")) {
        stack.length = 0;
        const head = splitRow(line);
        const rows = [];
        let j = i + 2;
        while (j < lines.length && lines[j].includes("|") && lines[j].trim()) {
          rows.push(splitRow(lines[j++]));
        }
        const tsv = [head, ...rows].map((r) => r.join("\t")).join("\n");
        const table = h(
          "table",
          {},
          h("thead", {}, h("tr", {}, ...head.map((c) => h("th", {}, ...inline(c, seek, cites))))),
          h(
            "tbody",
            {},
            ...rows.map((r) => h("tr", {}, ...head.map((_, k) => h("td", {}, ...inline(r[k] || "", seek, cites)))))
          )
        );
        el.append(
          h(
            "div",
            { className: "zia-ai-table" },
            h(
              "div",
              { className: "zia-ai-code-head" },
              h("span", { textContent: "table" }),
              copyBtn(() => tsv)
            ),
            h("div", { className: "zia-ai-table-scroll" }, table)
          )
        );
        i = j;
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
        stack.length = 0;
        el.append(h("hr"));
        i++;
        continue;
      }
      const hd = line.match(/^#{1,4}\s+(.*)/);
      if (hd) {
        stack.length = 0;
        el.append(h("p", { className: "zia-ai-h" }, ...frag(hd[1], starts[i] + raw.indexOf(hd[1]))));
        i++;
        continue;
      }
      if (/^>/.test(line)) {
        stack.length = 0;
        const q = h("blockquote");
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          const c = lines[i].replace(/^\s*>\s?/, "");
          if (c.trim()) {
            q.append(h("p", {}, ...frag(c, starts[i] + lines[i].indexOf(c))));
          }
          i++;
        }
        el.append(q);
        continue;
      }
      const m = raw.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
      if (m) {
        const indent = m[1].replace(/\t/g, "  ").length;
        const tag = /\d/.test(m[2]) ? "ol" : "ul";
        while (stack.length && stack.at(-1).indent > indent) {
          stack.pop();
        }
        let top = stack.at(-1);
        if (top && top.indent === indent && top.tag !== tag) {
          stack.pop();
          top = stack.at(-1);
        }
        if (!top || top.indent < indent) {
          const lst = tag === "ol" ? h("ol", { start: parseInt(m[2], 10) || 1 }) : h("ul");
          (top?.lastLi || el).append(lst);
          top = { indent, tag, el: lst, lastLi: null };
          stack.push(top);
        }
        const li = h("li", {}, ...frag(m[3], starts[i] + raw.indexOf(m[3])));
        top.el.append(li);
        top.lastLi = li;
        i++;
        continue;
      }
      if (line) {
        stack.length = 0;
        el.append(h("p", {}, ...frag(line, starts[i] + raw.indexOf(line))));
      }
      i++; // a blank line keeps an open list open, so numbered lists survive paragraph gaps
    }
  }

  // pull the ```tabs {json}``` proposal out of an answer (shown as a confirm card instead)
  function extractActions(text) {
    const m = text.match(/```tabs\s*([\s\S]*?)```/);
    if (!m) {
      return { text, actions: null };
    }
    let actions = null;
    try {
      actions = JSON.parse(m[1]).actions;
    } catch {}
    return { text: text.replace(m[0], "").trim(), actions: Array.isArray(actions) ? actions : null };
  }

