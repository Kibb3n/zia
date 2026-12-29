  // Compact mode, the sidebar away: hold Cmd (Ctrl elsewhere) for a second and it slides
  // out, back in as the key's let go. Out, it stays for a tab's number typed (28e), and
  // for the pointer over it, as Zen's own does. A shortcut or a Cmd+click is over well
  // before the second is, and calls it off besides.
  const HOLD_TO_PEEK_PREF = "zia.compact.hold-to-peek";
  const HOLD_TO_PEEK_MS = 1000;

  function watchHoldToPeek() {
    const mac = AppConstants.platform === "macosx";
    const KEY = mac ? "Meta" : "Control";
    const heldStill = (event) => (mac ? event.metaKey : event.ctrlKey);
    let held = false;
    let timer = 0;
    let out = false;

    const show = () => {
      timer = 0;
      if (root.getAttribute("zen-compact-mode") !== "true" || Services.focus.activeWindow !== window) {
        return;
      }
      out = true;
      // (as Zen's own brief showing after a space switch, whose end mustn't take this one in)
      const manager = window.gZenCompactModeManager;
      manager?.clearFlashTimeout?.(gNavToolbox.id);
      gNavToolbox.setAttribute("flash-popup", "true");
    };
    const stop = () => {
      clearTimeout(timer);
      timer = 0;
      if (out) {
        out = false;
        gNavToolbox.removeAttribute("flash-popup");
      }
    };

    // Seen both ways, as the tab numbers are: keys pressed in a page reach the window only
    // afterwards, in the system group
    for (const options of [{ capture: true }, { capture: true, mozSystemGroup: true }]) {
      window.addEventListener(
        "keydown",
        (event) => {
          if (event.key === KEY) {
            if (!held && !event.repeat && !event.shiftKey && !event.altKey && Services.prefs.getBoolPref(HOLD_TO_PEEK_PREF, true)) {
              timer = setTimeout(show, HOLD_TO_PEEK_MS);
            }
            held = true;
          } else if (!(out && /^(?:Digit|Numpad)[0-9]$/.test(event.code))) {
            stop();
          }
        },
        options
      );
      window.addEventListener(
        "keyup",
        (event) => {
          if (event.key === KEY) {
            held = false;
            stop();
          }
        },
        options
      );
    }
    // A click or a scroll with it held is for the page; and should the letting go be missed
    // (macOS keeps it from the window for some shortcuts), the next sign without it counts
    for (const type of ["mousemove", "mousedown", "wheel"]) {
      window.addEventListener(
        type,
        (event) => {
          if (!heldStill(event)) {
            held = false;
            stop();
          } else if (type !== "mousemove" && !out) {
            stop();
          }
        },
        { capture: true, passive: true }
      );
    }
    window.addEventListener("blur", (event) => {
      if (event.target === window) {
        setTimeout(() => {
          if (Services.focus.activeWindow !== window) {
            held = false;
            stop();
          }
        }, 0);
      }
    });
  }

