  // ---------- the buttons' icons move ----------
  // Each has a small movement of its own as the pointer comes onto it (13b-button-motion.css), as Zia's back, forward and reload do.
  // It's played through to the end even if the pointer has gone by then: cut off half way, an icon snapped back into place.
  const PLAY_MS = 700;
  function playIcons(root) {
    root.addEventListener("pointerover", (e) => {
      const button = e.target.closest?.("button");
      if (!button || button.contains(e.relatedTarget) || button.disabled || button._playing || !motionOK()) {
        return;
      }
      button._playing = true;
      button.classList.add("zia-ai-play");
      setTimeout(() => {
        button._playing = false;
        button.classList.remove("zia-ai-play");
      }, PLAY_MS);
    });
  }

