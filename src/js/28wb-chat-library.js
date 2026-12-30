  // ---------- Chats in Zen's Library: a section of its own, as Easels has (28zb-easel-library.js).
  // Every saved chat, the sidebar's and those with a tab to themselves, by day, in rows like
  // History's. One opens in a tab. The chats are the AI sidebar's (src/ai-sidebar/js/43b-full-chat.js).
  const CHAT_SECTION = "zia-library-chats";
  const CHATS_CHANGED = "zia-chats-changed";

  function addChatWords() {
    const registry = L10nRegistry.getInstance();
    if (!registry.hasSource("zia-chats")) {
      registry.registerSources([new L10nFileSource("zia-chats", "app", Services.locale.appLocalesAsLangTags, "chrome://sine/content/zia/ai-sidebar/l10n/")]);
    }
    document.l10n.addResourceIds(["zia-chats.ftl"]);
  }

  function chatHost(chat) {
    try {
      return new URL(chat.url).hostname.replace(/^www\./, "");
    } catch (err) {
      return "";
    }
  }

  // The words round what's typed, from what was said in a chat, or null
  function chatLineWith(chat, typed) {
    for (const message of chat.msgs || []) {
      const said = ((message.role === "user" && message.label) || message.content || "").replace(/[*_`#>|]+/g, "").replace(/\s+/g, " ").trim();
      const at = said.toLowerCase().indexOf(typed);
      if (at >= 0) {
        const from = at < 24 ? 0 : said.indexOf(" ", at - 24) + 1 || at;
        return `${from ? "…" : ""}${said.slice(Math.min(from, at), at + typed.length + 80)}`;
      }
    }
    return null;
  }

  // "Today", "Yesterday", "3 days ago", then the date, as History's days are
  function chatDay(time) {
    const midnight = (at) => new Date(at).setHours(0, 0, 0, 0);
    const ago = Math.round((midnight(Date.now()) - midnight(time)) / 86400000);
    const name = ago <= 6 ? new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(-ago, "day") : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(time);
    return name.charAt(0).toLocaleUpperCase() + name.slice(1);
  }

  function renameChat({ id, title }) {
    const answer = { value: title };
    if (Services.prompt.prompt(window, "Rename Chat", "Name", answer, null, {}) && answer.value.trim()) {
      window.ziaAiSidebar?.renameChat(id, answer.value.trim());
    }
  }

  function deleteChat({ id, title }) {
    const { prompt } = Services;
    const buttons = prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING + prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_CANCEL;
    if (prompt.confirmEx(window, "Delete Chat", `Delete “${title}”? It can't be brought back.`, buttons, "Delete", null, null, null, {}) === 0) {
      window.ziaAiSidebar?.deleteChat(id);
    }
  }

  function chatSection() {
    const known = customElements.get(CHAT_SECTION);
    if (known) {
      return known;
    }
    const { html, repeat } = ChromeUtils.importESModule("chrome://global/content/vendor/lit.all.mjs", { global: "current" });
    const { ZenLibrarySearchSection } = ChromeUtils.importESModule("moz-src:///zen/library/sections/ZenLibrarySearchSection.mjs", { global: "current" });

    class ZiaLibraryChats extends ZenLibrarySearchSection {
      static id = "chats";
      static label = "library-chats-section-title";
      static render(library) {
        return html`<zia-library-chats class="zen-library-section" data-section="chats" .library=${library}></zia-library-chats>`;
      }

      // (null till they've been read, so an empty list isn't said to be one too soon)
      chats = null;
      observer = { observe: () => this.read() };

      connectedCallback() {
        super.connectedCallback();
        Services.obs.addObserver(this.observer, CHATS_CHANGED);
        this.read();
      }
      disconnectedCallback() {
        super.disconnectedCallback();
        Services.obs.removeObserver(this.observer, CHATS_CHANGED);
      }
      async read() {
        const saved = (await window.ziaAiSidebar?.chats()) || [];
        this.chats = saved.map((chat) => ({ ...chat, title: chat.title || "Chat" })).sort((a, b) => b.ts - a.ts);
        this.requestUpdate();
      }

      get searchPlaceholderL10nId() {
        return "library-chats-search-placeholder";
      }
      onSearchChanged() {
        this.requestUpdate();
      }

      open(id) {
        window.ziaAiSidebar?.openChat(id);
        customElements.get("zen-library").close();
      }
      openMenu(chat, event) {
        event.preventDefault();
        openEaselMenu(
          [
            { label: "Open", run: () => this.open(chat.id) },
            { label: "Rename…", run: () => renameChat(chat) },
            null,
            { label: "Delete…", run: () => deleteChat(chat) },
          ],
          event.screenX,
          event.screenY
        );
      }

      row(chat) {
        const host = chatHost(chat);
        return html`
          <div class="zen-library-row" title=${[chat.title, host, new Date(chat.ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })].filter(Boolean).join("\n")} @click=${() => this.open(chat.id)} @contextmenu=${(event) => this.openMenu(chat, event)}>
            <img class="zen-library-row-icon" src=${host ? `page-icon:${chat.url}` : CHAT_ICON} decoding="async" alt="" />
            <div class="zen-library-row-text">
              <span class="zen-library-row-title">${chat.title}</span>
              ${chat.line || host ? html`<span class="zen-library-row-subtitle" ?said=${!!chat.line}>${chat.line || host}</span>` : null}
            </div>
            <div class="zen-library-row-actions">
              <toolbarbutton
                class="toolbarbutton-1"
                tooltiptext="Delete chat…"
                @click=${(event) => {
                  event.stopPropagation();
                  deleteChat(chat);
                }}
              ><img class="toolbarbutton-icon" src="chrome://browser/skin/zen-icons/trash.svg" alt="" /></toolbarbutton>
            </div>
          </div>
        `;
      }

      renderItems() {
        if (!this.chats) {
          return null;
        }
        const typed = this.searchQuery.toLowerCase();
        // (by name or site, or by what was said, with the words it's in)
        const shown = !typed
          ? this.chats
          : this.chats.flatMap((chat) => {
              if (`${chat.title} ${chatHost(chat)}`.toLowerCase().includes(typed)) {
                return [chat];
              }
              const line = chatLineWith(chat, typed);
              return line === null ? [] : [{ ...chat, line }];
            });
        const days = Map.groupBy(shown, (chat) => chatDay(chat.ts));
        const none = typed ? "No chats with that" : window.ziaAiSidebar?.keepsChats() ? "No chats yet" : "Chat history is off in Zia's settings";
        return html`
          ${
            typed
              ? null
              : html`<div class="zen-library-group"><div class="zen-library-row zia-new-chat" @click=${() => this.open()}>
                  <img class="zen-library-row-icon" src="chrome://sine/content/zia/icons/ui/plus.svg" alt="" />
                  <div class="zen-library-row-text"><span class="zen-library-row-title">New Chat</span></div>
                </div></div>`
          }
          ${repeat(
            days,
            ([day]) => day,
            ([day, chats]) => html`<div class="zen-library-group"><h3>${day}</h3>${repeat(chats, (chat) => chat.id, (chat) => this.row(chat))}</div>`
          )}
          ${shown.length ? null : html`<div class="zen-library-empty">${none}</div>`}
        `;
      }
    }
    customElements.define(CHAT_SECTION, ZiaLibraryChats);
    return ZiaLibraryChats;
  }

  const chatLibrary = {
    id: "chats",
    // (under Easels, whichever of the two is added first: Easels goes straight under Media)
    after: ["easels", "media"],
    // (not in private windows, where no chat is kept)
    wanted: () => featureOn("ai-sidebar") && !window.PrivateBrowsingUtils?.isWindowPrivate(window),
    words: addChatWords,
    section: chatSection,
  };
  const syncChatLibrary = (on) => syncLibrarySection(chatLibrary, on);
