    // ----- the page as it is now -----
    // A tab lives much longer than an answer, an essential most of all: it's left open for days while its site moves from one message,
    // document or board to the next, often without a new address, and sometimes without this chat hearing of it (tabs are handed between
    // windows, put to sleep and woken). So nothing about the page is taken on trust: it's read again before every answer, and everything
    // known about it is replaced together. Only the words used to be, and only when the address was the same, so the model was given a new
    // page under the old one's name, or the old page altogether.
    const pageMoved = () => !!(page && !page.none && srcUrl() && srcKey() !== (ytId(page.url || "") || String(page.url || "").split("#")[0]));
    // "same", "changed" (read again) or "failed"
    async function rereadPage() {
      const was = page,
        moved = pageMoved();
      if (!moved && (was.youtube || was.pdf)) {
        return "same";
      } // a video's captions and a PDF don't change
      let fresh = null;
      for (let n = 0; n < 2 && !fresh?.text; n++) {
        if (n) {
          await new Promise((r) => setTimeout(r, 700));
        } // a tab that has only just woken up
        fresh = await getPageText(src.linkedBrowser).catch(() => null);
      }
      if (closed || page !== was) {
        return "same";
      } // a new chat was started meanwhile
      if (!fresh?.text) {
        return "failed";
      }
      const text = fresh.text.slice(0, PAGE_MAX),
        lines = (t) => new Set(bodyText(t).split("\n").filter((l) => l.length > 20));
      const before = lines(was.text),
        after = lines(text);
      const kept = [...after].filter((l) => before.has(l)).length;
      // another page under the same chat: what was said before was about something else
      const another = moved || (fresh.title !== was.title && kept < after.size * 0.5) || (after.size > 2 && kept < after.size * 0.3);
      page = {
        ...fresh,
        text,
        ctx: {},
        notes: text === was.text ? was.notes : null,
        changedAt: another ? convo.length : was.changedAt || 0,
      };
      page.context = pageCtx();
      if (another) {
        trail = [];
        toldAnswers = "";
        lastKey = srcKey();
      }
      for (const m of [{ refs }, ...convo.slice(-1)]) {
        for (const r of m.refs || []) {
          if (r.pageSource) {
            Object.assign(r, { text, label: page.title || r.label, url: page.url || r.url, image: src.image || r.image });
          }
        }
      }
      renderPills();
      return "changed";
    }

    // ----- extra context sources: clipboard, other tabs, tab groups, files -----
    function readClipboard() {
      try {
        const xfer = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
        xfer.init(null);
        for (const flavor of ["text/plain", "text/unicode"]) {
          try {
            xfer.addDataFlavor(flavor);
            Services.clipboard.getData(xfer, Services.clipboard.kGlobalClipboard);
            const o = {};
            xfer.getTransferData(flavor, o);
            const s = o.value?.QueryInterface?.(Ci.nsISupportsString)?.data;
            if (s) {
              return s;
            }
          } catch (e) {}
        }
      } catch (e) {}
      return "";
    }
    function pasteCard() {
      const t = tidyText(readClipboard());
      if (!t) {
        flashNote("Clipboard is empty (or not text).");
        return;
      }
      addContext({ kind: "clip", label: "Pasted", text: t.slice(0, MAX_CHARS) });
    }

    // the camera button: attach a screenshot of the page (for models that can see images)
    async function addCapture() {
      if (!srcUrl() && !src.linkedBrowser) {
        return;
      }
      if (!canSeeFiles()) {
        flashNote(textOnlyNote());
      } else {
        flashNote("Capturing…", true);
      }
      const cap = await captureBrowser(src.linkedBrowser);
      if (!cap) {
        flashNote("Couldn't capture this page.");
        return;
      }
      if (canSeeFiles()) {
        clearNote();
      }
      addContext({
        kind: "image",
        capture: true,
        label: src.label || hostOf(srcUrl()) || "Page",
        url: srcUrl() || "",
        mime: "image/jpeg",
        b64: cap.b64,
        dataUrl: cap.thumb,
        text: "[capture of " + (src.label || "the page") + "]",
      });
    }

    // a PDF's bytes: Anthropic reads them natively (text + figures); other providers get extracted text
    async function addPdfBuffer(buf, name, url) {
      if (rawPdf()) {
        const dataUrl = await readDataUrl(new Blob([buf], { type: "application/pdf" }));
        clearNote();
        addContext({
          kind: "pdf",
          label: name,
          url,
          key: url,
          mime: "application/pdf",
          b64: dataUrl.split(",")[1],
          text: "[PDF: " + name + "]",
        });
        return true;
      }
      flashNote("Reading PDF…", true);
      const text = await pdfText(buf);
      if (!text) {
        flashNote(
          activeModel().builtin
            ? "Couldn't read that PDF's text, and the on-device model needs text. Try copying the relevant passage into chat."
            : "Couldn't read that PDF's text. Try copying the relevant passage into chat."
        );
        return false;
      }
      clearNote();
      addContext({ kind: "file", label: name, url, key: url, text: text.slice(0, PAGE_MAX) });
      return true;
    }
    async function addFile(f) {
      const name = f.name || "attachment";
      if (/^image\/(png|jpe?g|gif|webp)$/.test(f.type)) {
        if (f.size > 8e6) {
          flashNote("That image is over 8 MB.");
          return;
        }
        const dataUrl = await readDataUrl(f);
        if (!canSeeFiles()) {
          flashNote(textOnlyNote());
        }
        addContext({
          kind: "image",
          label: name,
          mime: f.type,
          b64: dataUrl.split(",")[1],
          dataUrl,
          text: "[image: " + name + "]",
        });
      } else if (f.type === "application/pdf" || /\.pdf$/i.test(name)) {
        if (f.size > 25e6) {
          flashNote("That PDF is over 25 MB.");
          return;
        }
        await addPdfBuffer(await f.arrayBuffer(), name);
      } else if (/\.(docx|pptx|xlsx)$/i.test(name)) {
        if (f.size > 30e6) {
          flashNote("That file is over 30 MB.");
          return;
        }
        const text = await officeText(await f.arrayBuffer(), name);
        if (!text) {
          flashNote("Couldn't find any text in " + name + ".");
          return;
        }
        addContext({ kind: "file", label: name, text: text.slice(0, PAGE_MAX) });
      } else if (isTextFile(f)) {
        const text = await f.text();
        // a table keeps its columns, so figures in it can be added up in code
        addContext({
          kind: "file",
          label: name,
          text: (/\.csv$/i.test(name)
            ? csvRows(text)
                .map((r) => r.join(" | "))
                .join("\n")
            : text
          ).slice(0, PAGE_MAX),
        });
      } else {
        flashNote("Unsupported file. Images, PDFs, Word/Excel/PowerPoint and text/code files work.");
      }
    }
    async function addFiles(list) {
      for (const f of [...list]) {
        if (refs.length >= MAX_REFS) {
          flashNote(`Up to ${MAX_REFS} attachments at a time.`);
          break;
        }
        try {
          await addFile(f);
        } catch (e) {
          flashNote("Couldn't read " + (f.name || "that file") + ".");
        }
      }
    }
    function pickFile() {
      const inp = h("input", { type: "file", multiple: true });
      inp.addEventListener("change", () => addFiles(inp.files));
      inp.click();
    }

    // Find the OTHER tab(s) in the same split view as the active tab. Preferred path: ask Zen's
    // split-view manager for the group that contains the active tab (deterministic). Fallback: a
    // geometric test — a real split sibling is laid out BESIDE the active pane, so it barely overlaps
    // the active pane's rect. Never returns unrelated background tabs.
    function splitSiblings() {
      try {
        const zs = window.gZenViewSplitter;
        const groups = zs && (zs._data || zs.splitViewGroups || zs.groups);
        if (Array.isArray(groups)) {
          for (const g of groups) {
            const gt = (g?.tabs || g?.tabIds || []).map((x) => (x && x.linkedBrowser ? x : x?.tab)).filter(Boolean);
            if (gt.some((t) => t === src || t === gBrowser.selectedTab)) {
              return gt.filter((t) => t !== src && t.linkedBrowser && !t.pending);
            }
          }
        }
      } catch (e) {}
      try {
        const selR = gBrowser.selectedBrowser.getBoundingClientRect();
        const selArea = selR.width * selR.height;
        if (selArea < 2500) {
          return [];
        }
        return gBrowser.tabs.filter((t) => {
          if (t === src || t.pending || !t.linkedPanel || !t.linkedBrowser) {
            return false;
          }
          if (!/^https?$/.test(t.linkedBrowser.currentURI?.scheme || "")) {
            return false;
          }
          if (!paneVisible(t)) {
            return false;
          }
          const r = t.linkedBrowser.getBoundingClientRect();
          if (r.width * r.height < 2500) {
            return false;
          }
          const ox = Math.max(0, Math.min(r.right, selR.right) - Math.max(r.left, selR.left));
          const oy = Math.max(0, Math.min(r.bottom, selR.bottom) - Math.max(r.top, selR.top));
          return ox * oy < selArea * 0.35;
        });
      } catch (e) {
        return [];
      }
    }
    // Opened on top of a split view → the whole split is ONE environment: every pane becomes a locked
    // pill (no ✕), and the sidebar stays put whichever half you click.
    function attachSplitTabs() {
      const others = splitSiblings().slice(0, 3);
      for (const t of others) {
        for (const o of [...sessions.values()]) {
          if (o !== self && o.has(t)) {
            o.close(true);
          }
        }
      }
      members = [src, ...others];
      return Promise.all(others.map((t) => addTab(t, true)));
    }

