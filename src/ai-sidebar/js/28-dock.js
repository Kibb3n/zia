  // ---------- the docked sidebar (one per window) ----------
  // A real sidebar: the dock is a flex item placed right next to Zen's #tabbrowser-tabbox inside
  // #zen-tabbox-wrapper (plain Firefox has the same tabbox/parent shape), so the page genuinely gets narrower.
  const sessions = new Map(); // tab -> session
  let dock = null,
    panelsEl = null,
    dragW = null;
  const hostW = () =>
    document.getElementById("tabbrowser-tabbox")?.parentNode?.getBoundingClientRect().width || window.innerWidth;
  const clampW = (w) => Math.max(320, Math.min(w, 800, Math.floor(hostW() * 0.6)));
  const dockWidth = () => dragW ?? clampW(parseInt(pref("width", "400"), 10) || 400);
  // The chat always sits on the opposite side of Zen's tab sidebar (no setting). With horizontal tabs there is no
  // sidebar, so it goes on the right.
  const tabsOnRight = () => {
    try {
      return (
        Services.prefs.getBoolPref("zen.tabs.vertical", true) &&
        Services.prefs.getBoolPref("zen.tabs.vertical.right-side", false)
      );
    } catch {
      return document.documentElement.hasAttribute("zen-right-side");
    }
  };
  const dockSide = () => (tabsOnRight() ? "left" : "right");

  function mountDock() {
    const tabbox = document.getElementById("tabbrowser-tabbox");
    const parent = tabbox?.parentNode;
    if (!parent) {
      // can't find the tab box: float over the page as a last resort
      dock.classList.add("zia-ai-float");
      if (dock.parentNode !== document.documentElement) {
        document.documentElement.append(dock);
      }
      return;
    }
    dock.classList.remove("zia-ai-float");
    const left = dockSide() === "left";
    const placed =
      dock.parentNode === parent &&
      (left ? tabbox.previousElementSibling === dock : tabbox.nextElementSibling === dock);
    if (!placed) {
      if (left) {
        tabbox.before(dock);
      } else {
        tabbox.after(dock);
      }
    }
  }

  function ensureDock() {
    if (dock) {
      return dock;
    }
    const grip = h("div", { className: "zia-ai-grip", title: "Drag to resize · double-click to reset" });
    panelsEl = h("div", { className: "zia-ai-panels" });
    dock = h("div", { id: "zia-ai-dock", hidden: true }, grip, panelsEl);
    mountDock();
    grip.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) {
        return;
      }
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      dock.classList.add("zia-ai-resizing");
      const x0 = e.clientX,
        w0 = dockWidth(),
        sign = dockSide() === "left" ? -1 : 1;
      const move = (ev) => {
        dragW = clampW(w0 + sign * (x0 - ev.clientX));
        updateDock();
      };
      const up = (ev) => {
        try {
          grip.releasePointerCapture(ev.pointerId);
        } catch {}
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", up);
        grip.removeEventListener("pointercancel", up);
        dock.classList.remove("zia-ai-resizing");
        if (dragW) {
          setPref("width", dragW);
        }
        dragW = null;
        updateDock();
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", up);
      grip.addEventListener("pointercancel", up);
    });
    grip.addEventListener("dblclick", () => {
      setPref("width", "400");
      updateDock();
    });
    return dock;
  }

  // Opening and closing (the shortcut, the button, the close button) slide the chat in and out with the page's edge going along with it,
  // and nothing is laid out again while they move. The page changes width once, at the very start of either.
  // Closing, it's laid out full width underneath and uncovered as the chat leaves. Opening is the same the other way round, but the page,
  // already narrow, can't fill the room the chat hasn't reached yet: a picture of it, taken as it was, does, cut back along the chat's
  // edge and then faded out over the page itself. Switching tabs never animates or resizes anything: the chat simply stays where it is.
  let animateDock = false,
    dockAnim = null;
  function endDockAnim() {
    if (!dockAnim) {
      return;
    }
    const a = dockAnim;
    dockAnim = null;
    a.anim.onfinish = null;
    stopDockAnim(a);
  }
  function stopDockAnim(a) {
    for (const anim of [a.anim, a.page, a.fade]) {
      try {
        anim?.cancel();
      } catch {}
    }
    a.shot?.remove();
    dock.classList.remove("zia-ai-dock-anim", "zia-ai-dock-out");
  }
  const pageBox = () => document.getElementById("tabbrowser-tabbox");
  // an inset() that leaves `px` of the page's far edge (the chat's side) out, its corners still round
  const pageCut = (box, left) => {
    const corner = (box && getComputedStyle(box).borderTopLeftRadius) || "0px";
    return (px) => `inset(0px ${left ? 0 : px}px 0px ${left ? px : 0}px round ${corner})`;
  };
  // The page as it is now, on a canvas laid exactly over it. null if it isn't ready within a moment (a heavy page): the chat then slides
  // in without it, rather than keep you waiting.
  async function pagePicture(box) {
    try {
      const r = box.getBoundingClientRect(),
        scale = window.devicePixelRatio || 1;
      const drawing = window.browsingContext.currentWindowGlobal.drawSnapshot(
        new DOMRect(r.x, r.y, r.width, r.height),
        scale,
        "rgba(0, 0, 0, 0)"
      );
      let late = false;
      drawing.then(
        (b) => late && b.close(),
        () => {}
      );
      const bitmap = await Promise.race([drawing, new Promise((done) => setTimeout(done, 140))]);
      if (!bitmap) {
        late = true;
        return null;
      }
      const shot = h("canvas", { id: "zia-ai-shot", width: bitmap.width, height: bitmap.height });
      shot.getContext("bitmaprenderer").transferFromImageBitmap(bitmap);
      shot.style.cssText = `left: ${r.x}px; top: ${r.y}px; width: ${r.width}px; height: ${r.height}px;`;
      return shot;
    } catch (e) {
      return null;
    }
  }
  async function animateDockIn() {
    endDockAnim();
    const left = dock.dataset.side === "left";
    const box = pageBox();
    // Until it moves, the chat is there but not to be seen, and the page keeps its full width
    const a = { waiting: true, out: false };
    dockAnim = a;
    dock.classList.add("zia-ai-dock-anim", "zia-ai-dock-out", "zia-ai-dock-in");
    a.anim = panelsEl.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1000, fill: "forwards" });
    const was = box?.getBoundingClientRect().width || 0;
    const shot = box && (await pagePicture(box));
    if (dockAnim !== a) {
      return;
    } // closed again, or another tab's chat is showing
    dock.classList.remove("zia-ai-dock-out");
    const room = Math.max(0, was - (box?.getBoundingClientRect().width || was)) || 44;
    const timing = { duration: 380, easing: "cubic-bezier(0.22, 0.9, 0.28, 1)", fill: "both" };
    if (shot) {
      const cut = pageCut(box, left);
      a.shot = shot;
      box.parentNode.append(shot);
      a.page = shot.animate([{ clipPath: cut(0) }, { clipPath: cut(room) }], timing);
      a.fade = shot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, delay: 240, easing: "ease-in-out", fill: "both" });
    }
    a.anim.cancel();
    const anim = panelsEl.animate(
      [
        { transform: `translateX(${(left ? -1 : 1) * room}px)`, opacity: 0 },
        { opacity: 1, offset: 0.35 },
        { transform: "none", opacity: 1 },
      ],
      timing
    );
    a.anim = anim;
    a.waiting = false;
    anim.onfinish = () => {
      if (dockAnim === a) {
        endDockAnim();
      }
    };
    // (the prompt bar settles a moment after the sidebar has: its class stays till then)
    setTimeout(() => {
      if (!dockAnim) {
        dock.classList.remove("zia-ai-dock-in");
      }
    }, 640);
  }
  // The real chat slides out (no copy of it is made), then `hide` hides it. Reopening the same chat half-way turns the slide around;
  // switching to a tab whose own chat is open finishes it at once. wanted: whether the chat sliding out should be showing again.
  function animateDockOut(hide, wanted) {
    // (closed before it had begun to come in: there's nothing to see leaving)
    if (dockAnim?.waiting) {
      endDockAnim();
      dock.classList.remove("zia-ai-dock-in");
      hide();
      updateDock();
      return;
    }
    // (closed half-way in: it turns round from where it is)
    const now = getComputedStyle(panelsEl);
    const at = now.transform === "none" ? 0 : Math.abs(new DOMMatrixReadOnly(now.transform).m41);
    const seen = Number(now.opacity);
    endDockAnim();
    const left = dock.dataset.side === "left";
    dock.classList.remove("zia-ai-dock-in");
    // The sidebar gives up its room at once (zia-ai-dock-out), and the page's card, now as wide as it will be, is cut to where its edge
    // was and let out from there
    const box = pageBox();
    const was = box?.getBoundingClientRect().width || 0;
    dock.classList.add("zia-ai-dock-anim", "zia-ai-dock-out");
    revealPageArea();
    const room = Math.max(0, (box?.getBoundingClientRect().width || 0) - was);
    const timing = { duration: 320, easing: "cubic-bezier(0.45, 0, 0.1, 1)", fill: "forwards" };
    const cut = pageCut(box, left);
    const page = room ? box.animate([{ clipPath: cut(Math.max(0, room - at)) }, { clipPath: cut(0) }], timing) : null;
    const anim = panelsEl.animate(
      [
        { transform: `translateX(${(left ? -1 : 1) * at}px)`, opacity: seen },
        { transform: `translateX(${(left ? -1 : 1) * (room || 36)}px)`, opacity: 0 },
      ],
      timing
    );
    dockAnim = { anim, page, out: true, hide, wanted };
    const finish = () => {
      if (dockAnim?.anim !== anim || !dockAnim.out) {
        return;
      } // gone, or turned around because the chat was reopened
      const done = dockAnim;
      dockAnim = null;
      hide(); // hides first, so the frame after the animation is let go of never shows the chat again
      stopDockAnim(done);
      updateDock();
    };
    anim.onfinish = finish;
    setTimeout(finish, 500); // never left half-closed, whatever happens
  }
  // When the dock goes, the page grows back into the space. Firefox needs a frame or two to paint the page there, and fills that gap with
  // the content area's own background (black in a dark theme); for a moment that background is made see-through, so the gap shows the
  // window's own space colour, the same thing the sidebar was showing, instead of a black or grey flash.
  function revealPageArea() {
    const box = pageBox();
    if (!box) {
      return;
    }
    box.classList.add("zia-ai-revealing");
    clearTimeout(revealPageArea.t);
    revealPageArea.t = setTimeout(() => box.classList.remove("zia-ai-revealing"), 420);
  }
  const closingDock = () => !!dockAnim?.out;
  // shows/hides the dock and applies the look settings (side, text size, colours, width)
  function updateDock() {
    if (!dock) {
      return;
    }
    syncButton();
    const animate = animateDock && motionOK() && !dock.classList.contains("zia-ai-float");
    animateDock = false;
    if (![...sessions.values()].some((s) => s.visible)) {
      if (closingDock()) {
        return;
      } // already sliding out; it hides itself when it's done
      endDockAnim();
      if (!dock.hidden) {
        revealPageArea();
        dock.hidden = true;
      }
      return;
    }
    if (closingDock()) {
      const a = dockAnim;
      if (a.wanted?.()) {
        // the same chat was reopened while it was sliding out: turn the slide around from where it is, so it never jumps
        a.out = false;
        a.anim.onfinish = () => {
          if (dockAnim === a) {
            endDockAnim();
          }
        };
        try {
          a.anim.reverse();
          a.page?.reverse();
        } catch {
          endDockAnim();
        }
      } else {
        endDockAnim();
        a.hide?.();
      } // another tab's chat is showing now: the one leaving goes at once
    }
    mountDock();
    dock.dataset.side = dockSide();
    dock.dataset.accent = pref("accent", "space") === "neutral" ? "neutral" : "space";
    dock.style.setProperty("--zia-ai-w", dockWidth() + "px");
    dock.style.setProperty("--zia-ai-fs", { small: "13px", large: "15.5px" }[pref("textsize", "medium")] || "14px");
    const wasHidden = dock.hidden;
    dock.hidden = false;
    if (wasHidden && animate) {
      animateDockIn();
    }
  }

