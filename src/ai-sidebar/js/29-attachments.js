  // ---------- attachment pills ----------
  const refMeta = (r) => {
    switch (r.kind) {
      case "tab":
        return {
          label: r.label || hostOf(r.url) || "Tab",
          sub: r.loading ? "Reading…" : hostOf(r.url) || "Tab",
          image: r.image,
          ico: "page",
          tip: r.url,
          locked: r.locked,
          loading: r.loading,
        };
      case "clip":
        return { label: "Pasted text", sub: "Clipboard", ico: "copy", tip: (r.text || "").slice(0, 300) };
      case "file":
        return { label: r.label, sub: "File", ico: "clip", tip: r.label };
      case "pdf":
        return { label: r.label, sub: "PDF", ico: "page", tip: r.label };
      case "image":
        return { label: r.label, sub: r.capture ? "Capture" : "Image", thumb: r.dataUrl, ico: "page", tip: r.label };
      default: {
        const t = (r.text || "").trim();
        return {
          label: "“" + t.slice(0, 40) + (t.length > 40 ? "…" : "") + "”",
          sub: "Selection",
          ico: "chat",
          tip: t.slice(0, 400),
        };
      }
    }
  };
  function pill(d, onRemove, cls = "") {
    const el = h("span", {
      className: "zia-ai-pill " + cls + (d.locked ? " zia-ai-locked" : ""),
      title: d.tip || d.label || "",
    });
    if (d.thumb) {
      el.append(h("img", { className: "zia-ai-pill-thumb", src: d.thumb }));
    } else if (d.image) {
      el.append(
        h("img", {
          className: "zia-ai-pill-ico",
          src: d.image,
          onerror: (e) => e.target.replaceWith(icon(d.ico || "page")),
        })
      );
    } else {
      el.append(icon(d.ico || "page"));
    }
    el.append(h("span", { className: "zia-ai-pill-label", textContent: d.label }));
    if (onRemove) {
      el.append(
        h(
          "button",
          {
            className: "zia-ai-pill-x",
            title: "Remove",
            onclick: (e) => {
              e.stopPropagation();
              onRemove();
            },
          },
          icon("close")
        )
      );
    }
    return el;
  }

  // a context card: picture (or icon) + title + a small subtitle (Capture, File, the site…)
  function card(d, onRemove) {
    const el = h("div", {
      className:
        "zia-ai-card" +
        (d.locked ? " zia-ai-locked" : "") +
        (!onRemove ? " zia-ai-card-static" : "") +
        (d.loading ? " zia-ai-card-loading" : ""),
      title: d.tip || d.label || "",
    });
    const thumb = h("div", { className: "zia-ai-card-thumb" });
    if (d.thumb) {
      thumb.append(h("img", { src: d.thumb }));
    } else if (d.image) {
      thumb.append(
        h("img", {
          className: "zia-ai-card-fav",
          src: d.image,
          onerror: (e) => e.target.replaceWith(icon(d.ico || "page")),
        })
      );
    } else {
      thumb.append(icon(d.ico || "page"));
    }
    if (d.loading) {
      thumb.append(h("i", { className: "zia-ai-spin zia-ai-card-spin" }));
    }
    el.append(
      thumb,
      h(
        "div",
        { className: "zia-ai-card-text" },
        h("div", { className: "zia-ai-card-title", textContent: d.label }),
        h("div", { className: "zia-ai-card-sub", textContent: d.sub || "" })
      )
    );
    if (onRemove) {
      el.append(
        h(
          "button",
          {
            className: "zia-ai-card-x",
            title: "Remove",
            onclick: (e) => {
              e.stopPropagation();
              onRemove();
            },
          },
          icon("close")
        )
      );
    }
    return el;
  }
  // screenshot of a tab: the full image (sent to the model) plus a small thumbnail for the card
  async function captureBrowser(b) {
    try {
      const r = b.getBoundingClientRect();
      if (r.width < 50 || r.height < 50) {
        return null;
      }
      // (no area given: what's in view. An area is counted from the top of the page, however far down you are)
      const bmp = await b.browsingContext.currentWindowGlobal.drawSnapshot(null, Math.min(1, 1280 / r.width), "white");
      const draw = (w, hh, q) => {
        const c = document.createElementNS(NS, "canvas");
        c.width = w;
        c.height = hh;
        c.getContext("2d").drawImage(bmp, 0, 0, w, hh);
        return c.toDataURL("image/jpeg", q);
      };
      const full = draw(bmp.width, bmp.height, 0.8);
      const thumb = draw(120, Math.max(1, Math.round((bmp.height * 120) / bmp.width)), 0.7);
      bmp.close?.();
      return { b64: full.split(",")[1], thumb };
    } catch (e) {
      return null;
    }
  }

  // ---------- helpers for files ----------
  const readDataUrl = (file) =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
    });
  const TEXT_EXT =
    /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|toml|ini|log|xml|html?|css|scss|jsx?|tsx?|mjs|py|rb|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|php|sh|zsh|sql|r|lua|tex|srt|vtt)$/i;
  const isTextFile = (f) =>
    /^text\//.test(f.type) || /json|xml|javascript|yaml/.test(f.type) || TEXT_EXT.test(f.name || "");
  // A PDF has lines, not paragraphs: lines that carry on (the next one starts in lower case, or this one is cut with a hyphen or ends
  // mid-sentence at full width) are joined again, so a passage found for a question is a whole one.
  function pdfLines(items) {
    const lines = [];
    let cur = "";
    for (const it of items) {
      if (typeof it.str !== "string") {
        continue;
      }
      cur += (cur && !/\s$/.test(cur) && it.str && !/^\s/.test(it.str) && it.gap ? " " : "") + it.str;
      if (it.hasEOL) {
        lines.push(cur);
        cur = "";
      }
    }
    if (cur) {
      lines.push(cur);
    }
    const clean = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    const wide = Math.max(...clean.map((l) => l.length), 0) * 0.7;
    let out = "";
    for (const l of clean) {
      if (!out) {
        out = l;
        continue;
      }
      const last = out.slice(out.lastIndexOf("\n") + 1);
      if (/[a-z]-$/.test(last) && /^[a-z]/.test(l)) {
        out = out.slice(0, -1) + l;
      } else if (/^[a-z(,;]/.test(l) || (last.length >= wide && !/[.!?:]["”’)]?$/.test(last))) {
        out += " " + l;
      } else {
        out += "\n" + l;
      }
    }
    return out;
  }
  // best effort: Firefox ships pdf.js, so borrow it to read a PDF's text for non-Anthropic providers
  async function pdfText(buf) {
    try {
      const pdfjs = await import("resource://pdf.js/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = "resource://pdf.js/build/pdf.worker.mjs";
      const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
      const pages = [];
      let size = 0;
      const n = Math.min(doc.numPages, 120);
      for (let p = 1; p <= n && size < PAGE_MAX; p++) {
        const tc = await (await doc.getPage(p)).getTextContent();
        const text = pdfLines(tc.items);
        if (text) {
          pages.push(doc.numPages > 1 ? `[Page ${p}]\n${text}` : text);
          size += text.length;
        }
      }
      return pages.join("\n\n").trim();
    } catch (e) {
      console.warn("[Zia] AI sidebar: pdf.js text extraction failed", e);
      return "";
    }
  }

  // What was dragged onto the sidebar? Tabs from the tab strip / vertical sidebar (Firefox & Zen set
  // application/x-moz-tab), whole tab groups, or a bare URL that matches an open tab.
  function tabsFromDrop(dt) {
    const tabs = new Set(),
      groups = [];
    const types = [...(dt.types || [])];
    try {
      if (types.includes("application/x-moz-tab")) {
        for (let i = 0; i < (dt.mozItemCount || 1); i++) {
          const t = dt.mozGetDataAt("application/x-moz-tab", i);
          if (t?.linkedBrowser) {
            tabs.add(t);
          }
        }
      }
      for (const ty of types) {
        if (!/tab-?group|zen-folder/i.test(ty)) {
          continue;
        }
        const g = dt.mozGetDataAt(ty, 0);
        if (g?.tabs) {
          groups.push(g);
        }
      }
    } catch (e) {}
    if (!tabs.size && !groups.length) {
      let u = "";
      try {
        u = (dt.getData("text/x-moz-url") || dt.getData("text/uri-list") || "").split("\n")[0].trim();
      } catch (e) {}
      const t = u && gBrowser.tabs.find((x) => x.linkedBrowser?.currentURI?.spec === u);
      if (t) {
        tabs.add(t);
      }
    }
    return { tabs: [...tabs], groups };
  }
  const isDroppable = (e) => {
    const t = [...(e.dataTransfer?.types || [])];
    return (
      t.includes("Files") ||
      t.includes("application/x-moz-tab") ||
      t.some((x) => /tab-?group|zen-folder/i.test(x)) ||
      t.includes("text/x-moz-url") ||
      t.includes("text/uri-list")
    );
  };

