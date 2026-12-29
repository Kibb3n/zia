  // ---------- Easels in Zen's Library: a section of its own beside Media and Downloads, made as
  // Zen makes its others (a search over a list), with tiles in it: each easel drawn small, and
  // under that its name and when it was last worked on.
  const EASEL_SECTION = "zia-library-easels";
  let easelLibraryAwaited = false;
  const zenLibrary = () => document.querySelector("zen-library");
  const easelLibraryReady = () => !!zenLibrary() && Services.prefs.getBoolPref("zen.library.enabled", false) && !window.gZenVerticalTabsManager?.hidesTabsToolbar;

  // (Zen only loads its Library the first time it's opened)
  function showEaselLibrary() {
    if (easelLibraryReady()) {
      const { ZenLibrary } = ChromeUtils.importESModule("moz-src:///zen/library/ZenLibrary.mjs", { global: "current" });
      syncEaselLibrary(true);
      ZenLibrary.toggle("easels");
    }
  }

  // The section's words, in the form Zen asks for them
  function addEaselWords() {
    const registry = L10nRegistry.getInstance();
    if (!registry.hasSource("zia-easels")) {
      registry.registerSources([new L10nFileSource("zia-easels", "app", Services.locale.appLocalesAsLangTags, "chrome://sine/content/zia/easel/l10n/")]);
    }
    document.l10n.addResourceIds(["zia-easels.ftl"]);
  }

  // "2 hr. ago", in the browser's language
  function easelWhen(updated) {
    try {
      return updated ? new Services.intl.RelativeTimeFormat(undefined, { style: "short", numeric: "auto" }).formatBestUnit(new Date(updated)) : "";
    } catch (err) {
      return "";
    }
  }

  function easelSection() {
    const known = customElements.get(EASEL_SECTION);
    if (known) {
      return known;
    }
    const { html, repeat } = ChromeUtils.importESModule("chrome://global/content/vendor/lit.all.mjs", { global: "current" });
    const { ZenLibrarySearchSection } = ChromeUtils.importESModule("moz-src:///zen/library/sections/ZenLibrarySearchSection.mjs", { global: "current" });

    class ZiaLibraryEasels extends ZenLibrarySearchSection {
      static id = "easels";
      static label = "library-easels-section-title";
      static render(library) {
        return html`<zia-library-easels class="zen-library-section" data-section="easels" .library=${library}></zia-library-easels>`;
      }

      easels = [];
      observer = { observe: () => this.read() };

      connectedCallback() {
        super.connectedCallback();
        Services.obs.addObserver(this.observer, "zia-easel-changed");
        this.read();
      }
      disconnectedCallback() {
        super.disconnectedCallback();
        Services.obs.removeObserver(this.observer, "zia-easel-changed");
      }
      async read() {
        this.easels = await easelStore().list();
        this.requestUpdate();
      }

      get searchPlaceholderL10nId() {
        return "library-easels-search-placeholder";
      }
      onSearchChanged() {
        this.requestUpdate();
      }

      open(easel) {
        openEasel(easel.id);
        customElements.get("zen-library").close();
      }
      openMenu(easel, event) {
        event.preventDefault();
        openEaselMenu(
          [
            { label: "Open", run: () => this.open(easel) },
            { label: "Copy Link", run: () => easelWindow.copy(easelStore().urlOf(easel.id)) },
            { label: "Rename…", run: () => renameEasel(easel) },
            { label: "Export as Easel File…", run: () => saveEaselFile([easel.id], easel.title) },
            null,
            { label: "Delete…", run: () => deleteEasel(easel) },
          ],
          event.screenX,
          event.screenY
        );
      }

      tile(easel) {
        const cover = easel.cover ? easelStore().pictureUrl(easel.id, easel.cover) : null;
        return html`
          <button class="zia-easel-tile" title=${easel.title} @click=${() => this.open(easel)} @contextmenu=${(event) => this.openMenu(easel, event)}>
            <span class="zia-easel-card">
              ${cover ? html`<img class="zia-easel-cover" src=${cover} alt="" draggable="false" />` : html`<img class="zia-easel-mark" src=${EASEL_ICON} alt="" />`}
            </span>
            <span class="zia-easel-name">${easel.title}</span>
            <span class="zia-easel-when">${easel.line || easelWhen(easel.updated)}</span>
          </button>
        `;
      }

      renderItems() {
        const typed = this.searchQuery.toLowerCase();
        // (by name first, then by what's on them, with the line it's in)
        const named = this.easels.filter((easel) => easel.title.toLowerCase().includes(typed));
        const within = typed ? this.easels.filter((easel) => !named.includes(easel)).map((easel) => ({ ...easel, line: easelStore().lineWith(easel, typed) })).filter((easel) => easel.line !== null) : [];
        const shown = [...named, ...within];
        return html`
          <div class="zia-easel-grid">
            ${
              typed
                ? null
                : html`<button class="zia-easel-tile zia-easel-new" @click=${() => {
                    newEasel();
                    customElements.get("zen-library").close();
                  }}><span class="zia-easel-card"><img class="zia-easel-mark" src="chrome://sine/content/zia/easel/icons/plus.svg" alt="" /></span><span class="zia-easel-name">New Easel</span></button>`
            }
            ${repeat(shown, (easel) => easel.id, (easel) => this.tile(easel))}
          </div>
          ${typed && !shown.length ? html`<div class="zen-library-empty">No easels with that</div>` : null}
        `;
      }
    }
    customElements.define(EASEL_SECTION, ZiaLibraryEasels);
    return ZiaLibraryEasels;
  }

  function syncEaselLibrary(on) {
    const library = zenLibrary();
    if (!library?.zenLibrarySections) {
      // not loaded yet. Left open on Easels last time, it opens there again: it doesn't know
      // the section as it loads, and would go to History.
      const last = Services.prefs.getStringPref("zen.library.last-tab", "");
      if (on && !easelLibraryAwaited) {
        easelLibraryAwaited = true;
        customElements.whenDefined("zen-library").then(() => {
          if (!easelsOn()) {
            easelLibraryAwaited = false;
            return;
          }
          syncEaselLibrary(true);
          if (last === "easels" && zenLibrary()?.activeTab === "history") {
            zenLibrary().activeTab = "easels";
          }
        });
      }
      return;
    }
    const { easels, ...others } = library.zenLibrarySections;
    if (on) {
      if (Object.keys(library.zenLibrarySections).includes("easels")) {
        return;
      }
      addEaselWords();
      const Section = easelSection();
      // (after Media)
      library.zenLibrarySections = Object.fromEntries(Object.entries(others).flatMap((entry) => (entry[0] === "media" ? [entry, ["easels", Section]] : [entry])));
      library.zenLibrarySections.easels ??= Section;
    } else if (easels) {
      if (library.activeTab === "easels") {
        library.activeTab = "history";
      }
      // (a section shown before stays made for a while, and Zen looks it up by name to draw it:
      // it's left there, out of the rail, till it has gone)
      Object.defineProperty(others, "easels", { value: easels, enumerable: false });
      library.zenLibrarySections = others;
    }
    library.requestUpdate();
  }

