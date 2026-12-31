  // Zen's toasts (the little notes up in the corner, like "Copied") go away
  // on a timer that stops while the mouse is over them. Zia gives each one
  // a small ✕ to close it straight away, with the same fade Zen uses; an icon
  // before its words for what it's about, as the address bar's rows have; and
  // Zen's own button, an icon alone, its name. Not Share, on a copied link,
  // which goes. (Their words lose their exclamation marks: 28zc-quiet-words.)
  const TOAST_ICONS = [
    [/error|invalid|corrupted|blocked|limit|export-js|import-js/, "alert-circle"],
    [/capture-copied/, "photo"],
    [/copy|copied/, "link"],
    [/background-tab|tab-routed/, "plus"],
    [/zoom/, "search"],
    [/close-all/, "x"],
  ];
  const TOAST_BUTTONS = {
    "zen-open-background-tab-button": "Go to tab",
  };
  const TOAST_SHARE_BUTTON = "zen-copy-current-url-button";
  const TOAST_TABS_CLEARED = "zen-workspaces-close-all-unpinned-tabs-toast";

  // The note after Clear says which keys bring the tabs back: Cmd/Ctrl+Z while Zia's own undo
  // (13-essentials-and-undo) has them and no field has the focus, whose own undo it would be;
  // else Zen's. (Zen Tidy Tabs has a Clear of its own, which
  // leaves the keys out: the note had an empty space where they go.)
  function nameUndoKeys(toast) {
    const label = toast._messageId === TOAST_TABS_CLEARED && toast.querySelector("label");
    if (!label) {
      return;
    }
    const mac = AppConstants.platform === "macosx";
    let shortcut = document.l10n.getAttributes(label).args?.shortcut;
    const inField = document.activeElement?.matches("input, textarea");
    if (!inField && Date.now() - undoState.closedAt < UNDO_WINDOW_MS) {
      shortcut = mac ? "⌘Z" : "Ctrl+Z";
    }
    document.l10n.setAttributes(label, TOAST_TABS_CLEARED, { shortcut: shortcut || (mac ? "⇧⌘T" : "Ctrl+Shift+T") });
  }

  function addToastCloseButtons() {
    const container = document.getElementById("zen-toast-container");
    if (!container) {
      return;
    }
    const close = (toast) => {
      toast.animate(
        [
          { opacity: 1, scale: 1 },
          { opacity: 0, scale: 0.5 },
        ],
        { duration: 200, easing: "ease-in", fill: "forwards" }
      ).finished.then(() => {
        toast.remove();
        if (!container.children.length) {
          container.setAttribute("hidden", "true");
        }
      });
    };
    const addTo = (toast) => {
      if (!toast.classList?.contains("zen-toast")) {
        return;
      }
      nameUndoKeys(toast);
      // (Zen makes its button afresh, at the end, when the same toast comes again)
      let action = toast.querySelector("toolbarbutton");
      if (action?.id === TOAST_SHARE_BUTTON) {
        action.remove();
        action = null;
      }
      if (action) {
        const name = TOAST_BUTTONS[action.id];
        if (name) {
          action.setAttribute("label", name);
        }
        const x = toast.querySelector(".zia-toast-close");
        if (x) {
          toast.insertBefore(action, x);
        }
      }
      if (toast.querySelector(".zia-toast-close")) {
        return;
      }
      const id = toast._messageId || "";
      const icon = document.createElementNS(XHTML_NS, "span");
      icon.className = "zia-toast-icon";
      const name = TOAST_ICONS.find(([about]) => about.test(id))?.[1] || "check";
      icon.style.setProperty("--zia-toast-icon", `url("chrome://sine/content/zia/icons/ui/${name}.svg")`);
      toast.prepend(icon);
      const button = document.createElementNS(XHTML_NS, "button");
      button.className = "zia-toast-close";
      button.title = "Close";
      button.setAttribute("aria-label", "Close");
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        close(toast);
      });
      toast.append(button);
    };
    for (const toast of container.children) {
      addTo(toast);
    }
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          addTo(node);
        }
      }
      // (once it's laid out: Zen shows the container as the toast goes in)
      requestAnimationFrame(() => placeToasts(container));
    }).observe(container, { childList: true });
  }

  // Zen puts its toasts a few pixels from the top of the page. Where the
  // toolbar stays across the top over that corner (Windows' single toolbar
  // keeps a row there for the extensions and window buttons), the toast
  // came up underneath it, cut off; it sits just below the toolbar instead.
  const TOAST_TOOLBAR_GAP = 6;
  const TOAST_HEIGHT = 48; // (about a toast's height)
  function placeToasts(container) {
    container.style.removeProperty("margin-top");
    const bar = document.getElementById("nav-bar")?.getBoundingClientRect();
    // (the container has no size: the toasts hang from its corner, where they
    // land once they've slid in; measured mid-slide they're elsewhere)
    const corner = container.getBoundingClientRect();
    if (!bar?.height || !container.children.length) {
      return;
    }
    const across = bar.left <= corner.left && bar.right >= corner.left;
    if (across && bar.top < corner.top + TOAST_HEIGHT && bar.bottom + TOAST_TOOLBAR_GAP > corner.top) {
      container.style.setProperty("margin-top", `${Math.ceil(bar.bottom + TOAST_TOOLBAR_GAP - corner.top)}px`);
    }
  }
