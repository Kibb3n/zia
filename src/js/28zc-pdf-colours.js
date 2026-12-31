  // ---------- PDFs in the space's colours ----------
  // A PDF wears the space as an easel and a chat in a tab do: its gradient and grain over the whole tab, a shade
  // lighter or darker than the window (zia-pdf.css). Firefox's viewer is a page, so it can't see the window's
  // colours: each one asks for them as it opens (actors/ZiaPdfChild.sys.mjs), and is sent them as they change.
  function pdfColours() {
    const light = root.hasAttribute("zia-light");
    const rootStyle = getComputedStyle(root);
    const accent = rootStyle.getPropertyValue("--zen-primary-color").trim() || "rgb(120, 120, 128)";
    // (a space with no colour of its own only darkens what's behind the window, which a page can't show)
    if (root.getAttribute("zen-default-theme") === "true") {
      return { light, paint: "none", flat: light ? "rgb(243, 243, 245)" : "rgb(38, 38, 40)", accent, glow: "transparent", "grain-opacity": "0" };
    }
    // (what's behind a space's paint that lets some through, as on easels)
    const base = light ? [255, 255, 255, 255] : [28, 28, 32, 255];
    // (the space's gradient is on the element Zen paints it with; the window itself only has a grey)
    const layer = document.getElementById("zen-browser-background");
    const style = layer ? getComputedStyle(layer) : rootStyle;
    const valueOf = (name) => style.getPropertyValue(name).trim();
    const value = valueOf("--zen-main-browser-background");
    const average = value && paintColor(value);
    return {
      light,
      // (a plain colour can only be a background's last layer, so it's made into a gradient)
      paint: !average ? "none" : /gradient\(/.test(value) ? value : `linear-gradient(${value}, ${value})`,
      flat: cssColor(average ? colorOver(average, base) : base),
      accent,
      glow: accent,
      grain: valueOf("--zen-grain-texture") || "none",
      "grain-tile": valueOf("--zen-grain-tile") || "155px",
      "grain-rendering": valueOf("--zen-grain-rendering") || "auto",
      "grain-opacity": String((Number(valueOf("--zen-grainy-background-opacity")) || 0) * (Number(valueOf("--zen-grain-alpha")) || 0)),
    };
  }

  function watchPdfColours() {
    // A PDF asks as it opens, so the toolbar over it goes its colour then too, rather than the site's until it's read off the page
    window.ZiaPdfColours = (browser) => {
      const colours = pdfColours();
      if (browser === gBrowser.selectedBrowser && siteColorOn() && !colorPick && !manualSiteColor(browser)) {
        // (what sheetOf in ZiaPdfChild.sys.mjs puts over the space: its shade, then the accent's light, as strong as it is up there)
        const shaded = colorOver(colours.light ? [255, 255, 255, 89] : [0, 0, 0, 64], parseColor(colours.flat));
        const top = colorOver([...parseColor(colours.glow).slice(0, 3), colours.glow === "transparent" ? 0 : 23], shaded).slice(0, 3);
        applyColor(top);
        colorCache.set(browser, top);
      }
      return colours;
    };
    const viewerIn = (browser) => browser?.browsingContext?.currentWindowGlobal?.getExistingActor("ZiaPdf");
    // where a PDF's page can look as it opens, before it's drawn: an answer from here would come after
    const share = (colours = pdfColours()) => {
      Services.ppmm.sharedData.set("ZiaPdf:Colours", colours);
      Services.ppmm.sharedData.flush();
    };
    share();
    window.addEventListener("activate", () => share());
    let sent = "";
    // only the PDFs on screen (as the colours are moving), or them all (once they've stopped)
    const update = (all) => {
      const viewers = gBrowser.browsers.filter((browser) => all || browser.docShellIsActive).map(viewerIn).filter(Boolean);
      if (!viewers.length && !all) {
        return;
      }
      const colours = pdfColours();
      const now = JSON.stringify([all, colours]);
      if (now === sent) {
        return;
      }
      sent = now;
      if (all) {
        share(colours);
      }
      viewers.forEach((viewer) => viewer.sendAsyncMessage("ZiaPdf:Colours", colours));
      // (the toolbar over it takes its colour from the page's top)
      if (all && viewerIn(gBrowser.selectedBrowser)) {
        scheduleColor(150);
      }
    };
    let frame = 0;
    let settling = 0;
    const changed = new MutationObserver(() => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        update(false);
      });
      clearTimeout(settling);
      settling = setTimeout(update, 120, true);
    });
    changed.observe(root, { attributes: true, attributeFilter: ["style", "zia-light", "zen-default-theme"] });
    const layer = document.getElementById("zen-browser-background");
    if (layer) {
      changed.observe(layer, { attributes: true, attributeFilter: ["style", "zen-grain-texture"] });
    }
    // (a tab dragged here from another window comes in that one's colours)
    gBrowser.tabContainer.addEventListener("TabSelect", () => viewerIn(gBrowser.selectedBrowser)?.sendAsyncMessage("ZiaPdf:Colours", pdfColours()));
  }

