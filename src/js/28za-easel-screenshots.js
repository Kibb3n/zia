  // ---------- Screenshots onto easels: Zen's own screenshot tool, with an Easel button beside its
  // Copy and Download, both on a selection (put there by actors/ZiaEaselChild.sys.mjs) and in the
  // preview of a whole page. It asks which easel, a new one or one there is. What's sent keeps its
  // page's address, how far that was scrolled and where the piece was, so the easel can show it
  // live (easel/easel.js).
  const screenshots = () => ChromeUtils.importESModule("moz-src:///browser/components/screenshots/ScreenshotsUtils.sys.mjs").ScreenshotsUtils;

  function startEaselCapture() {
    document.getElementById("Browser:Screenshot")?.doCommand();
  }

  // Which easel: `send` is called with its id, or null for a new one
  async function askWhichEasel(x, y, send) {
    const row = (easel) => ({ label: easel.title, icon: EASEL_ICON, run: () => send(easel.id) });
    const easels = await easelStore().list();
    const older = easels.slice(8);
    openEaselMenu(
      [
        { label: "New Easel", icon: EASEL_ICON.replace("easel.svg", "plus.svg"), run: () => send(null) },
        ...(easels.length ? [null, ...easels.slice(0, 8).map(row)] : []),
        ...(older.length ? [{ label: "Older Easels", rows: older.map(row) }] : []),
      ],
      x,
      y
    );
  }

  function shotFailed(err) {
    console.error("[Zia] Couldn't put the screenshot on an easel:", err);
    Services.prompt.alert(window, "Take Screenshot", "The screenshot couldn't be put on the easel.");
  }

  // A selection
  function takeEaselShot(browser, { region, page, at }) {
    if (!easelsOn()) {
      return;
    }
    const zoom = browser.fullZoom || 1;
    const box = browser.getBoundingClientRect();
    askWhichEasel(window.mozInnerScreenX + box.left + at.x * zoom, window.mozInnerScreenY + box.top + at.y * zoom + 4, async (id) => {
      const tool = screenshots();
      try {
        const item = shotItem(browser, region, page);
        tool.closePanel(browser);
        tool.closeOverlay(browser);
        const canvas = await tool.createCanvas({ ...region }, browser);
        const blob = await canvas.convertToBlob({ type: "image/png" });
        tool.exit(browser);
        await sendShot(id, blob, item);
      } catch (err) {
        tool.exit(browser);
        shotFailed(err);
      }
    });
  }

  // The preview of the whole page, or all that shows of it: a page of its own in a dialog
  function watchEaselPreviews() {
    const PREVIEW = "chrome://browser/content/screenshots/screenshots-preview.html";
    const onDocument = (doc) => {
      const win = doc?.defaultView;
      if (doc?.documentURI?.startsWith(PREVIEW) && win?.browsingContext?.topChromeWindow === window && easelsOn()) {
        win.addEventListener("load", () => addPreviewButton(win).catch((err) => noteError("easels: screenshot preview", err)), { once: true });
      }
    };
    Services.obs.addObserver(onDocument, "document-element-inserted");
    window.addEventListener("unload", () => Services.obs.removeObserver(onDocument, "document-element-inserted"), { once: true });
  }

  async function addPreviewButton(win) {
    await win.customElements.whenDefined("screenshots-preview");
    const preview = win.document.querySelector("screenshots-preview");
    await preview.updateComplete;
    const button = win.document.createElement("moz-button");
    button.id = "zia-easel";
    button.label = "Easel";
    button.title = "Put this on an easel";
    button.iconSrc = EASEL_ICON;
    preview.copyButtonEl.after(button);
    button.addEventListener("click", () => {
      const box = button.getBoundingClientRect();
      const [x, y] = [win.mozInnerScreenX + box.left, win.mozInnerScreenY + box.bottom + 4];
      askWhichEasel(x, y, async (id) => {
        const browser = preview.openerBrowser;
        const tool = screenshots();
        try {
          const blob = await (await fetch(await preview.imageLoadedPromise())).blob();
          const whole = Services.prefs.getStringPref("screenshots.browser.component.last-screenshot-method", "visible") === "fullpage";
          const region = await (whole ? tool.fetchFullPageBounds(browser) : tool.fetchVisibleBounds(browser));
          const page = await browser.browsingContext.currentWindowGlobal.getActor("ZiaEasel").sendQuery("Zia:EaselPage");
          const item = shotItem(browser, region, page);
          preview.close();
          await sendShot(id, blob, item);
        } catch (err) {
          shotFailed(err);
        }
      });
    });
  }

  // `region` is on the page, wherever that was scrolled to. To show it live the page is laid out
  // as it was and scrolled as it was, or, for a piece that was only part in view, tall enough to
  // hold it and scrolled to it.
  const MOST_LIVE = 4000;
  function shotItem(browser, region, page) {
    const uri = browser.currentURI;
    const [w, h] = [region.right - region.left, region.bottom - region.top];
    const item = {
      type: "capture", url: uri.spec, title: gBrowser.getTabForBrowser(browser)?.label || uri.spec,
      container: Number(browser.getAttribute("usercontextid")) || 0, w, h,
    };
    if (/^https?$/.test(uri.scheme) && page && h <= MOST_LIVE) {
      const viewport = { w: Math.max(page.w, w), h: Math.max(page.h, h) };
      const scrolled = (now, from, size, view, all) => (from >= now && from + size <= now + view ? now : Math.max(0, Math.min(from, all - view)));
      const scroll = { x: scrolled(page.x, region.left, w, viewport.w, page.wide), y: scrolled(page.y, region.top, h, viewport.h, page.tall) };
      Object.assign(item, { viewport, scroll, area: { x: region.left - scroll.x, y: region.top - scroll.y, w, h } });
    }
    return item;
  }

  // Three to a row, or two if that's all the page has room for, in the first gap down the easel; the first on an easel gets the room to itself
  function placeShot(item, items) {
    const ratio = item.h / item.w;
    if (!items.length) {
      const w = Math.min(item.w, 760);
      return { x: -w / 2, y: 190, w, h: w * ratio };
    }
    const w = Math.min(380, item.w);
    const h = w * ratio;
    const middles = gBrowser.selectedBrowser.clientWidth >= 1220 ? [-404, 0, 404] : [-202, 202];
    for (let y = 190; ; y += 24) {
      for (const middle of middles) {
        const x = middle - w / 2;
        if (!items.some((one) => x < one.x + one.w + 12 && x + w > one.x - 12 && y < one.y + one.h + 12 && y + h > one.y - 12)) {
          return { x, y, w, h };
        }
      }
    }
  }

  async function sendShot(id, blob, item) {
    const store = easelStore();
    const easel = id ? await store.load(id) : await store.create();
    const file = await store.addPicture(easel.id, blob);
    await store.add(easel.id, [{ ...item, ...placeShot(item, easel.items), id: store.newId(), file }]);
    openEasel(easel.id);
  }

