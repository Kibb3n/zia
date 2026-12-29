  // ---------- Picture-in-picture: Dia's look, and tucking into the screen edge
  const PIP_PLAYER_URL = "chrome://global/content/pictureinpicture/player.xhtml";
  const PIP_SCRIPT_URL = "chrome://sine/content/zia/zia-pip.js";

  function decoratePipWindow(win) {
    try {
      if (win.__ziaPipLoaded || win.location?.href !== PIP_PLAYER_URL) {
        return;
      }
      Services.scriptloader.loadSubScript(PIP_SCRIPT_URL, win);
      tintPipWindows();
    } catch (err) {
      console.error("[Zia] Couldn't set up picture-in-picture:", err);
    }
  }
  function watchPipWindows() {
    const observer = (subject, topic) => {
      if (topic !== "domwindowopened") {
        return;
      }
      subject.addEventListener(
        "load",
        () => {
          // The player fills in its controls on load; give it a moment first.
          setTimeout(() => decoratePipWindow(subject), 0);
        },
        { once: true }
      );
    };
    Services.ww.registerNotification(observer);
    window.addEventListener("unload", () => Services.ww.unregisterNotification(observer));
    for (const win of Services.wm.getEnumerator("Toolkit:PictureInPicture")) {
      decoratePipWindow(win);
    }
  }

  // A playing video goes picture-in-picture as its window is minimised, and back as it's
  // restored. Firefox does both, and leaves a player closed by hand closed, but its own
  // setting for it counts a window covered by another app's too: it's on only while one of
  // Zen's is minimised. On its default, so that anyone's own choice of it in about:config
  // stands, and nothing's left behind.
  const PIP_MINIMISED_PREF = "zia.pip.auto-on-minimise";
  const FIREFOX_OUT_OF_SIGHT_PREF = "media.videocontrols.picture-in-picture.enable-when-occluded.enabled";

  function watchMinimisedPip() {
    const update = (closing = false) => {
      const minimised = [...Services.wm.getEnumerator("navigator:browser")].some(
        (win) => !(closing && win === window) && win.windowState === win.STATE_MINIMIZED
      );
      Services.prefs
        .getDefaultBranch("")
        .setBoolPref(FIREFOX_OUT_OF_SIGHT_PREF, minimised && Services.prefs.getBoolPref(PIP_MINIMISED_PREF, true));
    };
    window.addEventListener("sizemodechange", () => update());
    window.addEventListener("unload", () => update(true));
    watchPrefs(PIP_MINIMISED_PREF, () => update());
    update();
  }

