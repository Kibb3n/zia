  // ---------- the loading tab's orb, in the chat ----------
  // While a tab loads, its icon is a small dotted orb (Zia's Ultra, src/js/28s-ultra.js). The chat has the same one where it does the
  // same thing: the web button's globe while web search is on, and the step under way ("Searching the web") till the pages it found
  // have icons to show. Zia lends it as window.ziaAiOrb. There is none with Ultra off: the plain icon stays.
  const chatOrbs = new Set();
  // light dots on dark, or dark on light: by the chat's own text (not the button's, which is in the accent), which already follows the space and the theme
  function inkIsLight(el) {
    const color = getComputedStyle(el).color;
    const [r, g, b] = (color.match(/[\d.]+/g) || []).map(Number);
    return 0.3 * r + 0.59 * g + 0.11 * b > (color.startsWith("rgb") ? 127 : 0.5);
  }
  // put el somewhere in the window before the next frame, or call set() once it's there: the engine lets go of one that's out of it
  function makeOrb(state, size) {
    const el = h("canvas", { className: "zia-ai-orb" });
    el.setAttribute("aria-hidden", "true"); // (the words beside it say what it's doing)
    let orb = null;
    try {
      orb = window.ziaAiOrb?.(el, { state, size, dark: true, weight: 1.2 }); // (as heavy as the line icons beside it)
    } catch (e) {
      console.warn("[Zia] AI sidebar: orb", e);
    }
    if (!orb) {
      return null;
    }
    const wear = () => el.isConnected && orb.setDark(inkIsLight(el.closest(".zia-ai-panel") || el.parentNode));
    const self = {
      el,
      wear,
      set(to) {
        orb.setState(to);
        wear();
      },
      rest: (still) => orb.rest(still),
      destroy() {
        chatOrbs.delete(self);
        orb.destroy();
        el.remove();
      },
    };
    chatOrbs.add(self);
    return self;
  }
  // (the space or the theme changed: once its colours have settled)
  let orbWearTimer = 0;
  const orbWatch = new MutationObserver(() => {
    clearTimeout(orbWearTimer);
    orbWearTimer = setTimeout(() => chatOrbs.forEach((o) => o.wear()), 350);
  });
  orbWatch.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["zia-light", "zen-should-be-dark-mode", "lwtheme-brighttext"],
  });
  // is another window in front of this one?
  let windowAway = document.documentElement.matches(":-moz-window-inactive");
  const onWindowFront = (e) => {
    if (e.target !== window) {
      return;
    }
    windowAway = e.type === "deactivate";
    everyChat().forEach((s) => s.syncWebOrb());
  };
  window.addEventListener("activate", onWindowFront);
  window.addEventListener("deactivate", onWindowFront);

