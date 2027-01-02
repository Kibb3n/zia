  // macOS's close, minimise and zoom in full screen, in the bar that slides down from the
  // screen's top: sometimes missing. Firefox puts them where the page's own box for them is
  // (.titlebar-buttonbox), and with no box lifts them out of the window's top. It takes the box
  // away as full screen starts, so if the window was laid out before macOS counted it as full
  // screen, they stayed up there: nothing lays them out again. So in full screen there's a box of
  // Zia's, clear and out of the way, and it changes by a pixel once the window's in full screen
  // and each time the bar starts down, which has macOS put them back in the bar.
  function keepFullScreenButtons() {
    if (AppConstants.platform !== "macosx") {
      return;
    }
    const box = document.createElementNS(XHTML_NS, "div");
    box.id = "zia-full-screen-buttons";
    box.setAttribute("aria-hidden", "true");
    let wide = false;
    const layOut = () => {
      wide = !wide;
      box.style.width = wide ? "55px" : "54px";
    };
    const update = () => {
      // (gone as soon as full screen starts to end, when the page's own box is back)
      if (!root.hasAttribute("inFullscreen")) {
        box.remove();
      } else if (!box.isConnected) {
        layOut();
        document.body.append(box);
      }
    };
    new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ["inFullscreen"] });
    update();

    let shown = 0;
    window.addEventListener("MacFullscreenMenubarRevealUpdate", (event) => {
      if (event.detail > 0 && shown <= 0) {
        layOut();
      }
      shown = event.detail;
    }, true);

    const ENTERED = "macos-native-fullscreen-transition-end";
    Services.obs.addObserver(layOut, ENTERED);
    window.addEventListener("unload", () => Services.obs.removeObserver(layOut, ENTERED), { once: true });
  }
