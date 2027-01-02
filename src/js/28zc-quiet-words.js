  // ---------- Zen's words without their exclamation marks ("New background tab opened!",
  // "Update Complete!"): Zen's own files of them, in the browser's languages, given back to it
  // with the marks out, so they're gone wherever Zen shows them: its notes, menus, dialogs and
  // settings. (A tab's or a space's own name keeps its marks.) Not the red pages that warn of
  // a dangerous site (browser.ftl), which should be loud.
  const QUIET_WORDS = "zia-quiet-words";
  const QUIET_FILES = [
    ...["about", "boosts", "command-palette", "folders", "general", "integrations", "library", "live-folders", "menubar", "migration", "settings"].map((name) => `zen-${name}`),
    ...["share", "space-routing", "split-view", "vertical-tabs", "welcome", "workspaces"].map((name) => `zen-${name}`),
    ...["aboutDialog", "aboutSessionRestore", "aiWindowContent", "appmenu", "confirmationHints", "featureCallout", "genai", "panelUI", "panicButton", "translations"],
    ...["newtab/asrouter", "preferences/browserIcon", "preferences/preferences", "preferences/zen-preferences"],
  ].map((name) => `browser/${name}.ftl`);

  // One of those files (Fluent) with the marks out: a full stop in place of one with more after
  // it, or that ends a second sentence; nothing in place of one that ends the only one. "¡…!",
  // "… !" and "！" too.
  function quietWords(source) {
    const bare = (text) => text.replace(/<[^>]*>/g, "").trim();
    const lines = source.split("\n");
    let before = ""; // (what the same words said on the lines above)
    return lines
      .map((line, i) => {
        if (line.startsWith("#")) {
          return line;
        }
        const start = line.match(/^(?:-?[\w-]+\s*=|\s+(?:\.[\w-]+\s*=|\*?\[[^\]]*\]))/)?.[0] ?? "";
        if (start) {
          before = "";
        }
        const goesOn = /^\s+[^\s.*[}]/.test(lines[i + 1] ?? "");
        const words = line.slice(start.length);
        const quiet = words.replace(/(?<=[\p{L}\p{M}\p{N}}>)?”»])[\s\u00a0\u202f]*(?:!+(?=[\s<”»]|$)|！+)/gu, (mark, at) => {
          const rest = bare(words.slice(at + mark.length));
          const more = rest || goesOn;
          const stop = mark.includes("！") ? "。" : ".";
          if (words[at - 1] === "?" || /^[\p{Ll},.;:!?)”»…、。，]/u.test(rest)) {
            return "";
          }
          const second = /[.?!…](?:\s|$)|[。？！]/.test(bare(before + words.slice(0, at)));
          return more || second ? stop : "";
        });
        before += `${words} `;
        return start + quiet.replaceAll("¡", "");
      })
      .join("\n");
  }

  // "Search routes", the one search in the Library Zen's English has in lower case, as the others
  const capitalRoutes = (source) => source.replace(/^(\s+\.placeholder = Search )routes\b/m, "$1Routes");

  async function quietZensWords() {
    const registry = L10nRegistry.getInstance();
    // (once for every window)
    if (registry.hasSource(QUIET_WORDS)) {
      return;
    }
    const locales = Services.locale.appLocalesAsLangTags;
    const files = await Promise.all(
      locales.flatMap((locale) =>
        QUIET_FILES.map(async (file) => {
          try {
            const source = await (await fetch(`resource://app/localization/${locale}/${file}`)).text();
            const quiet = capitalRoutes(quietWords(source));
            return quiet === source ? null : { path: `resource://${QUIET_WORDS}/${locale}/${file}`, source: quiet };
          } catch (err) {
            return null; // (not every language has every file)
          }
        })
      )
    );
    const changed = files.filter(Boolean);
    // (another window may have got there meanwhile)
    if (changed.length && !registry.hasSource(QUIET_WORDS)) {
      registry.registerSources([L10nFileSource.createMock(QUIET_WORDS, "app", locales, `resource://${QUIET_WORDS}/{locale}/`, changed)]);
    }
  }

