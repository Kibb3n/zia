  // ---------- Rename finished downloads with AI (Tidy Downloads, by Bxthesda and
  // Zylaah, in tidy-downloads/ with their permission). Loaded here, only with the
  // option on: as the mod's own scripts, they ran only after Sine installed Zia.
  const TIDY_DOWNLOADS_SCRIPTS = ["tidy-downloads", "tidy-downloads-models"];

  // It asks the AI sidebar's models unless you've set up a service of its own. Mistral was
  // the service to begin with, and Sine saved that for everyone: without a key it never
  // worked, so it's the sidebar's now.
  function renameWithSidebarModels() {
    const servicePref = "extensions.downloads.ai_provider";
    if (["", "mistral"].includes(Services.prefs.getStringPref(servicePref, ""))) {
      const key = Services.prefs.getStringPref("extensions.downloads.mistral_api_key", "").trim();
      Services.prefs.setStringPref(servicePref, key ? "mistral" : "sidebar");
    }
  }

  function loadTidyDownloads() {
    safely("renameWithSidebarModels", renameWithSidebarModels);
    if (!Services.prefs.getBoolPref("zia.features.tidy-downloads", false) || window.__ziaTidyDownloads) {
      return;
    }
    for (const name of TIDY_DOWNLOADS_SCRIPTS) {
      try {
        Services.scriptloader.loadSubScript(`chrome://sine/content/zia/tidy-downloads/${name}.js`, window);
      } catch (err) {
        console.error(`[Zia] Couldn't load Tidy Downloads (${name}):`, err);
        return;
      }
    }
  }

