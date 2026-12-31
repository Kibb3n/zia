// Zia: page tools for the PDF viewer, behind Option-click (Alt) on its ⋮ button. Run in the viewer's
// own page by actors/ZiaPdfChild.sys.mjs at the first of those clicks, so it uses PDF.js itself: taking pages out, reordering and
// stamping are its extractPages. Nothing leaves the computer, and the file on disk is never touched:
// a change is made to the PDF as it's open here, to download, or undone by reloading.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const app = () => window.PDFViewerApplication;
  const more = $("secondaryToolbarToggleButton");
  if (!more || !app()) {
    return;
  }

  // ---------- which pages: "1-3, 5, 8-", or nothing for all of them
  function pagesIn(text, count) {
    const wanted = text.trim();
    if (!wanted || /^all$/i.test(wanted)) {
      return Array.from({ length: count }, (_, i) => i + 1);
    }
    const pages = new Set();
    for (const part of wanted.split(/[,;\s]+(?![-–])/).filter(Boolean)) {
      const [, from, dash, to] = part.match(/^(\d+)?\s*([-–])?\s*(\d+)?$/) || [];
      if (!from && !to) {
        throw new Told("Write pages like 1-3, 5, 8-");
      }
      const first = Number(from || 1);
      const last = dash ? Number(to || count) : first;
      if (first < 1 || last > count || first > last) {
        throw new Told(`This PDF has pages 1 to ${count}`);
      }
      for (let page = first; page <= last; page++) {
        pages.add(page);
      }
    }
    return [...pages].sort((a, b) => a - b);
  }
  // and back again: [1, 2, 3, 5] is "1-3, 5"
  function asRange(pages) {
    const runs = [];
    for (const page of pages) {
      const run = runs.at(-1);
      if (run && run[1] === page - 1) {
        run[1] = page;
      } else {
        runs.push([page, page]);
      }
    }
    return runs.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(", ");
  }
  // (something to tell the person, rather than a fault)
  class Told extends Error {}

  // ---------- files out
  const baseName = () => (app()._docFilename || "document.pdf").replace(/\.pdf$/i, "");
  const save = (data, name, type) => app().downloadManager.downloadData(data, name, type);
  const padded = (page, count) => String(page).padStart(String(count).length, "0");

  const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let bit = 0; bit < 8; bit++) {
      n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    }
    return n;
  });
  function crcOf(bytes) {
    let crc = ~0;
    for (const byte of bytes) {
      crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
    }
    return ~crc >>> 0;
  }
  // A zip with its files as they are (PDFs and pictures are already compressed)
  function zipOf(files) {
    const parts = [];
    const index = [];
    let at = 0;
    const header = (fields) => {
      const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
      let offset = 0;
      for (const [size, value] of fields) {
        view[size === 2 ? "setUint16" : "setUint32"](offset, value, true);
        offset += size;
      }
      return new Uint8Array(view.buffer);
    };
    for (const { name, data } of files) {
      const title = new TextEncoder().encode(name);
      // (version, names in UTF-8, stored, no time but a valid date, then sizes)
      const shared = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crcOf(data)], [4, data.length], [4, data.length], [2, title.length], [2, 0]];
      index.push(header([[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), title);
      const local = header([[4, 0x04034b50], ...shared]);
      parts.push(local, title, data);
      at += local.length + title.length + data.length;
    }
    const size = index.reduce((sum, part) => sum + part.length, 0);
    return new Blob([...parts, ...index, header([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])]);
  }

  // A PDF of pictures, one to a page, each page the size it was
  function pdfOfPictures(pages) {
    const parts = [];
    const starts = [];
    let at = 0;
    const put = (...pieces) => {
      for (const piece of pieces) {
        const bytes = typeof piece === "string" ? new TextEncoder().encode(piece) : piece;
        parts.push(bytes);
        at += bytes.length;
      }
    };
    const object = (...pieces) => {
      starts.push(at);
      put(`${starts.length} 0 obj\n`, ...pieces, "\nendobj\n");
    };
    put("%PDF-1.5\n");
    object("<</Type/Catalog/Pages 2 0 R>>");
    object(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}]>>`);
    pages.forEach(({ jpeg, wide, tall, width, height }, i) => {
      const draw = `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} 0 0 cm /P Do Q`;
      object(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width.toFixed(2)} ${height.toFixed(2)}]/Contents ${4 + i * 3} 0 R/Resources<</XObject<</P ${5 + i * 3} 0 R>>>>>>`);
      object(`<</Length ${draw.length}>>stream\n${draw}\nendstream`);
      object(`<</Type/XObject/Subtype/Image/Width ${wide}/Height ${tall}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>stream\n`, jpeg, "\nendstream");
    });
    const table = at;
    put(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n`, ...starts.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`));
    put(`trailer<</Size ${starts.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`);
    return new Blob(parts);
  }

  // ---------- the PDF as it's open here
  async function extract(pageInfos, copyLevels = null) {
    const data = await app().pdfDocument.extractPages(pageInfos, copyLevels);
    if (!data) {
      throw new Error("PDF.js couldn't write those pages");
    }
    return data;
  }
  // `order`: the pages to have, by number, in the order to have them
  function infoFor(order) {
    const places = order.map((page, place) => [page - 1, place]).sort((a, b) => a[0] - b[0]);
    return [{ document: null, includePages: places.map(([page]) => page), pageIndices: places.map(([, place]) => place) }];
  }
  // shows a changed PDF in place of the one here, unsaved (as PDF.js does once files are merged)
  async function reopen(data) {
    const viewer = app();
    const url = viewer._downloadUrl;
    const page = viewer.page;
    const loaded = new Promise((resolve) => viewer.eventBus.on("pagesloaded", resolve, { once: true }));
    viewer._mergedDocumentNeedsSaving = true;
    await viewer.open({ data, filename: viewer._docFilename });
    viewer._downloadUrl = url;
    viewer._isMergedDocument = true;
    await loaded;
    viewer.page = Math.min(page, viewer.pagesCount);
  }
  // anything drawn, filled in or moved about here first becomes part of it, so page 3 is page 3
  async function settle() {
    const { pdfThumbnailViewer: thumbnails, pdfDocument, pdfViewer } = app();
    pdfViewer._layerProperties?.annotationEditorUIManager?.endCurrentEditing?.();
    const moved = thumbnails?.hasStructuralChanges?.() && thumbnails.getStructuralChanges();
    if (moved || pdfDocument.annotationStorage.size) {
      await reopen(await (moved ? extract(moved.pageInfos, moved.copyLevels) : extract([{ document: null }])));
    }
  }
  async function draw(number, scale) {
    const page = await app().pdfDocument.getPage(number);
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(scale, 6000 / Math.max(size.width, size.height)) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport, background: "#fff" }).promise;
    return { canvas, width: size.width, height: size.height };
  }
  const bytesOf = (canvas, type, quality) =>
    new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob.bytes()) : reject(new Error("no picture"))), type, quality));

  // puts something on each page, as PDF.js's own text and image tools do (so they can take it off again)
  async function stamp(pages, make) {
    const { pdfDocument } = app();
    let id = 0;
    for (const number of pages) {
      const page = await pdfDocument.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const { box, ...rest } = await make(number, viewport);
      const [x1, y1] = viewport.convertToPdfPoint(box[0], box[1]);
      const [x2, y2] = viewport.convertToPdfPoint(box[2], box[3]);
      pdfDocument.annotationStorage.setValue(`pdfjs_internal_editor_zia_${id++}`, {
        ...rest,
        pageIndex: number - 1,
        rect: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)],
        rotation: viewport.rotation,
        structTreeParentId: null,
      });
    }
    await reopen(await extract([{ document: null }]));
  }

  const KEEP = "Download it to keep the change, or reload to undo it.";
  const several = (pages) => `${pages.length} page${pages.length === 1 ? "" : "s"}`;
  // [label, what it does (given the pages, the box beside it and a way to say how far it is), the box's placeholder]
  // A tool's answer is what's said once it's done.
  const TOOLS = [
    ["Save as a PDF of their own", async (pages) => {
      save(await extract(infoFor(pages)), `${baseName()} (${asRange(pages).replaceAll(", ", ",")}).pdf`, "application/pdf");
    }],
    ["Split into single pages", async (pages, _, progress) => {
      const files = [];
      for (const page of pages) {
        progress(files.length, pages.length);
        files.push({ name: `${baseName()} - ${padded(page, app().pagesCount)}.pdf`, data: await extract(infoFor([page])) });
      }
      save(zipOf(files), `${baseName()} - pages.zip`, "application/zip");
    }],
    ["Delete", async (pages) => {
      const gone = new Set(pages);
      const left = pagesIn("", app().pagesCount).filter((page) => !gone.has(page));
      if (!left.length) {
        throw new Told("That's every page. Write which to delete, above");
      }
      await reopen(await extract(infoFor(left)));
      return `Deleted ${several(pages)}. ${KEEP}`;
    }],
    ["Reverse their order", async (pages) => {
      const turned = new Map(pages.map((page, i) => [page, pages.at(-1 - i)]));
      await reopen(await extract(infoFor(pagesIn("", app().pagesCount).map((page) => turned.get(page) || page))));
      return `Reversed ${several(pages)}. ${KEEP}`;
    }],
    null,
    ["Save as pictures", async (pages, _, progress) => {
      const files = [];
      for (const page of pages) {
        progress(files.length, pages.length);
        const { canvas } = await draw(page, 2.5);
        files.push({ name: `${baseName()} - ${padded(page, app().pagesCount)}.png`, data: await bytesOf(canvas, "image/png") });
      }
      if (files.length === 1) {
        save(files[0].data, files[0].name, "image/png");
      } else {
        save(zipOf(files), `${baseName()} - pictures.zip`, "application/zip");
      }
    }],
    ["Save the text", async (pages, _, progress) => {
      const texts = [];
      for (const number of pages) {
        progress(texts.length, pages.length);
        const { items } = await (await app().pdfDocument.getPage(number)).getTextContent();
        texts.push(items.map(({ str = "", hasEOL }) => str + (hasEOL ? "\n" : "")).join("").trim());
      }
      if (!texts.some(Boolean)) {
        throw new Told("There's no text in them: they're pictures, a scan perhaps");
      }
      save(texts.join("\n\n"), `${baseName()}.txt`, "text/plain;charset=utf-8");
    }],
    ["Save a smaller copy", async (pages, _, progress) => {
      const pictures = [];
      for (const page of pages) {
        progress(pictures.length, pages.length);
        const { canvas, width, height } = await draw(page, 1.8);
        pictures.push({ jpeg: await bytesOf(canvas, "image/jpeg", 0.6), wide: canvas.width, tall: canvas.height, width, height });
      }
      const small = pdfOfPictures(pictures);
      const now = (await extract(infoFor(pages))).length;
      if (small.size >= now) {
        throw new Told("It's already as small as this can make it");
      }
      save(small, `${baseName()} (smaller).pdf`, "application/pdf");
      return `${Math.round((1 - small.size / now) * 100)}% smaller. Its pages are pictures, so their text can't be selected.`;
    }],
    null,
    ["Number them", async (pages) => {
      await stamp(pages, (number, { width, height }) => {
        const value = String(number);
        const half = value.length * 3 + 1;
        return { annotationType: 3, color: [60, 60, 60], fontSize: 10, value, box: [width / 2 - half, height - 34, width / 2 + half, height - 20] };
      });
      return `Numbered ${several(pages)}. ${KEEP}`;
    }],
    ["Watermark", async (pages, text) => {
      if (!text.trim()) {
        throw new Told("Write the watermark's words first");
      }
      const drawn = new Set();
      await stamp(pages, async (_, { width, height }) => {
        // (one picture for all the pages of a size; PDF.js wants it only with the first)
        const bitmapId = `zia_watermark_${Math.round(width)}x${Math.round(height)}`;
        const mark = { annotationType: 13, bitmapId, box: [0, 0, width, height] };
        if (!drawn.has(bitmapId)) {
          drawn.add(bitmapId);
          mark.bitmap = await watermark(text.trim(), width, height);
        }
        return mark;
      });
      return `Marked ${several(pages)}. ${KEEP}`;
    }, "Draft"],
  ];

  function watermark(text, width, height) {
    const scale = Math.min(2, 2000 / Math.max(width, height));
    const canvas = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
    const pen = canvas.getContext("2d");
    pen.scale(scale, scale);
    pen.translate(width / 2, height / 2);
    pen.rotate(-Math.atan2(height, width));
    pen.font = "700 100px system-ui, sans-serif";
    const size = Math.min((Math.hypot(width, height) * 0.7) / pen.measureText(text).width, 1.6) * 100;
    pen.font = `700 ${size}px system-ui, sans-serif`;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillStyle = "rgba(90, 90, 100, 0.13)";
    pen.fillText(text, 0, 0);
    return createImageBitmap(canvas);
  }

  // ---------- the panel
  const make = (tag, className, parent, props = {}) => {
    const el = Object.assign(document.createElement(tag), { className }, props);
    parent?.append(el);
    return el;
  };
  const panel = make("div", "ziaPdfTools doorHangerRight", more.parentElement, { hidden: true });
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Page tools");
  const top = make("label", "ziaPdfPages", panel);
  make("span", "", top, { textContent: "Pages" });
  const range = make("input", "", top, { type: "text", placeholder: "All", title: "Such as 1-3, 5, 8-", spellcheck: false });
  const list = make("div", "ziaPdfToolList", panel);
  const said = make("div", "ziaPdfSaid", panel);
  said.setAttribute("role", "status");

  let busy = false;
  const say = (text) => (said.textContent = text);
  async function run(tool, words) {
    if (busy) {
      return;
    }
    busy = true;
    panel.toggleAttribute("busy", true);
    say("Working…");
    try {
      // (read first, so what's written wrong is said before anything is changed)
      pagesIn(range.value, app().pagesCount);
      await settle();
      const pages = pagesIn(range.value, app().pagesCount);
      const done = await tool(pages, words, (at, of) => say(`Working… ${at + 1} of ${of}`));
      say(done || "");
    } catch (err) {
      say(err instanceof Told ? `${err.message}.` : "That didn't work with this PDF.");
      if (!(err instanceof Told)) {
        console.error("[Zia] PDF page tools:", err);
      }
    } finally {
      busy = false;
      panel.removeAttribute("busy");
    }
  }

  for (const entry of TOOLS) {
    if (!entry) {
      make("div", "ziaPdfLine", list);
      continue;
    }
    const [label, tool, placeholder] = entry;
    const row = make("div", "ziaPdfTool", list);
    const button = make("button", "", row, { type: "button", textContent: label });
    const words = placeholder && make("input", "", row, { type: "text", placeholder, ariaLabel: `${label}: its words` });
    button.addEventListener("click", () => run(tool, words?.value || words?.placeholder || ""));
    words?.addEventListener("keydown", (event) => event.key === "Enter" && button.click());
  }
  make("div", "ziaPdfLine", list);
  const others = [
    ["Add a PDF or pictures…", () => {
      open(false);
      $("viewsManagerAddFilePicker")?.click();
    }],
    ["Save with notes and forms fixed in", () => {
      open(false);
      app().downloadOrSave({ flatten: true });
    }],
  ];
  for (const [label, act] of others) {
    make("button", "", make("div", "ziaPdfTool", list), { type: "button", textContent: label }).addEventListener("click", () => !busy && act());
  }
  const dark = make("button", "", make("div", "ziaPdfTool", list), { type: "button", textContent: "Dark pages" });
  dark.setAttribute("aria-pressed", "false");
  dark.addEventListener("click", () => {
    dark.setAttribute("aria-pressed", String(document.documentElement.classList.toggle("ziaPdfDark")));
  });

  function open(on) {
    if (on === !panel.hidden) {
      return;
    }
    panel.hidden = !on;
    if (on) {
      app().secondaryToolbar?.close();
      say("");
      // (the pages ticked in the sidebar, to begin with)
      const ticked = [...document.querySelectorAll("#thumbnailsView > .thumbnail")].flatMap((page, i) => (page.querySelector("input:checked") ? [i + 1] : []));
      range.value = asRange(ticked);
      range.focus();
    }
  }
  more.addEventListener("click", (event) => {
    if (event.altKey) {
      event.stopImmediatePropagation();
      event.preventDefault();
      open(panel.hidden);
    } else {
      open(false);
    }
  }, true);
  window.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !busy && !more.parentElement.contains(event.target)) {
      open(false);
    }
  }, true);
  // (typing in it is typing: PDF.js has keys of its own, such as n for the next page)
  panel.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape" && !busy) {
      open(false);
      more.focus();
    }
  });
  open(true);
})();
