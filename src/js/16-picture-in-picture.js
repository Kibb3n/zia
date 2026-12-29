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
      if (win.__ziaPipHome) {
        win.moveTo(...win.__ziaPipHome);
      }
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
          // Opening by itself, it slides in (zia-pip.js): not to be seen where it's going first
          if (subject.location?.href === PIP_PLAYER_URL && !subject.__ziaPipHome && Services.prefs.getBoolPref(FIREFOX_OUT_OF_SIGHT_PREF, false)) {
            subject.__ziaPipHome = [subject.screenX, subject.screenY];
            subject.moveTo(subject.screenX, subject.screen.top + subject.screen.height);
          }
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

  // A playing video goes picture-in-picture as its window is minimised, or (macOS) as you swipe
  // to another desktop or full-screen app, and back as the window's in sight again. Firefox does
  // both, and leaves a player closed by hand closed, but its own setting for it counts a window
  // covered by another app's too: it's on only while one of Zen's is out of sight in one of
  // these ways. On its default, so that anyone's own choice of it in about:config stands, and
  // nothing's left behind.
  const PIP_MINIMISED_PREF = "zia.pip.auto-on-minimise";
  const PIP_DESKTOP_PREF = "zia.pip.auto-on-desktop-switch";
  const FIREFOX_OUT_OF_SIGHT_PREF = "media.videocontrols.picture-in-picture.enable-when-occluded.enabled";

  // Whether a window is on the desktop being looked at, from macOS
  let askDesktop = null;
  function onOtherDesktop(win) {
    if (AppConstants.platform !== "macosx" || !win.isFullyOccluded) {
      return false;
    }
    try {
      if (!askDesktop) {
        const { ctypes } = ChromeUtils.importESModule("resource://gre/modules/ctypes.sys.mjs");
        const ref = ctypes.voidptr_t;
        const objc = ctypes.open("/usr/lib/libobjc.A.dylib");
        const selector = objc.declare("sel_registerName", ctypes.default_abi, ref, ctypes.char.ptr)("isOnActiveSpace");
        const send = objc.declare("objc_msgSend", ctypes.default_abi, ctypes.uint8_t, ref, ref);
        askDesktop = (handle) => !!send(ref(ctypes.UInt64(handle)), selector);
      }
      const handle = win.docShell.treeOwner.QueryInterface(Ci.nsIBaseWindow).nativeHandle;
      return !!handle && Number(handle) !== 0 && !askDesktop(handle);
    } catch (err) {
      noteError("picture-in-picture: desktop", err);
      return false;
    }
  }

  function pipOutOfSight(win) {
    return (
      (win.windowState === win.STATE_MINIMIZED && Services.prefs.getBoolPref(PIP_MINIMISED_PREF, true)) ||
      (Services.prefs.getBoolPref(PIP_DESKTOP_PREF, true) && onOtherDesktop(win))
    );
  }

  function watchOutOfSightPip() {
    const update = (closing = false) => {
      const away = [...Services.wm.getEnumerator("navigator:browser")].some(
        (win) => !(closing && win === window) && pipOutOfSight(win)
      );
      Services.prefs.getDefaultBranch("").setBoolPref(FIREFOX_OUT_OF_SIGHT_PREF, away);
    };
    // Firefox asks once, as the page is hidden. Should macOS still have the window on the
    // desktop being left just then, it's asked for again once it hasn't.
    let timer = 0;
    const askAgain = (tries) => {
      clearTimeout(timer);
      if (!tries || !window.isFullyOccluded || window.windowState === window.STATE_MINIMIZED) {
        return;
      }
      timer = setTimeout(() => {
        if (!pipOutOfSight(window)) {
          askAgain(tries - 1);
          return;
        }
        update();
        const browser = gBrowser.selectedBrowser;
        if (browser.audioMuted || browser.docShellIsActive) {
          return;
        }
        for (const context of browser.browsingContext.getAllBrowsingContextsInSubtree()) {
          try {
            context.currentWindowGlobal?.getActor("PictureInPictureLauncher").sendAsyncMessage("PictureInPicture:AutoToggle");
          } catch (err) {
            // (a page that can't have it)
          }
        }
      }, 100);
    };
    window.addEventListener("sizemodechange", () => update());
    window.addEventListener("occlusionstatechange", () => {
      update();
      clearTimeout(timer);
      if (AppConstants.platform === "macosx" && !pipOutOfSight(window) && Services.prefs.getBoolPref(PIP_DESKTOP_PREF, true)) {
        askAgain(8);
      }
    });
    window.addEventListener("unload", () => {
      clearTimeout(timer);
      update(true);
    });
    watchPrefs([PIP_MINIMISED_PREF, PIP_DESKTOP_PREF], () => update());
    update();
  }

