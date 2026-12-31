  // A message that waits for an answer (Zen's before it quits, a site's
  // alert) is a page of its own, which knows the system's accent colour but
  // not the space's: it's handed over as the message opens, before it shows,
  // for the button Return presses (25e-dialogs-and-prompts.css).
  function colourDialogs() {
    window.addEventListener("dialogopen", (event) => {
      const root = event.target.querySelector?.(".dialogFrame")?.contentDocument?.documentElement;
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--zen-primary-color").trim();
      if (root && accent) {
        root.style.setProperty("--zia-dialog-accent", accent);
      }
    });
  }

