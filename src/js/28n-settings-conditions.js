  // ---------- Zia's settings in Sine's own page: the settings button beside Zia opens Zia
  // Settings (28u-settings-page.js). Sine's own list is what opens if that can't, with its look
  // (sine-settings.css, a card for each section, as in Zia Settings), a search, and rows shown
  // only with the setting they belong to.
  // Sine's first check of a row's conditions (preferences.json) runs before the row
  // is on the page, so every row showed; Zia applies them as its rows arrive.
  function fixSettingsConditions() {
    let rows = null;
    const loadRows = async () => {
      if (!rows) {
        const prefs = await loadSettingsList();
        rows = new Map(prefs.filter((pref) => pref.type !== "separator").map((pref) => [(pref.id ?? pref.property).replaceAll(".", "-"), pref]));
      }
      return rows;
    };

    const prefValue = ({ property, value }) => {
      if (typeof value === "boolean") {
        return Services.prefs.getBoolPref(property, false);
      }
      if (typeof value === "number") {
        return Services.prefs.getIntPref(property, 0);
      }
      return Services.prefs.getStringPref(property, "");
    };
    // (Sine's rules: "if" or "not", nested lists with their own "operator",
    // and a row's own list "OR" unless it says otherwise)
    const holds = (conditions, operator) => {
      const list = Array.isArray(conditions) ? conditions : [conditions];
      const results = list.map((cond) => {
        if (cond.if || cond.not) {
          const test = cond.if || cond.not;
          return (prefValue(test) === test.value) === !cond.not;
        }
        return cond.conditions ? holds(cond.conditions, cond.operator || "AND") : false;
      });
      return operator === "OR" ? results.some(Boolean) : results.every(Boolean);
    };

    // (the search and the cards' edges don't hang on the list of settings, or on any one
    // setting's conditions: whichever failed, all three went missing)
    const apply = async (doc) => {
      try {
        for (const [id, pref] of await loadRows()) {
          const row = pref.conditions && doc.getElementById(id);
          if (row) {
            safely(`settings: ${id}`, () => {
              row.style.display = holds(pref.conditions, pref.operator || "OR") ? "flex" : "none";
            });
          }
        }
      } catch (err) {
        noteError("settings: list", err);
      }
      addSearch(doc);
      search(doc);
    };

    // ---------- the search: a button beside Close, which opens a field in the title's place.
    // It finds what Zia Settings' search does, by the names there as well as Sine's longer ones.
    const dialogOf = (doc) => doc.querySelector('.sineItem[mod-id="zia"] > dialog');

    const addSearch = (doc) => {
      const dialog = dialogOf(doc);
      const bar = dialog?.querySelector(".sineItemPreferenceDialogTopBar");
      if (!bar || bar.querySelector(".zia-sine-search")) {
        return;
      }
      const make = (tag, className) => {
        const el = doc.createElementNS(XHTML_NS, tag);
        el.className = className;
        return el;
      };
      const field = make("input", "zia-sine-search");
      field.type = "text";
      field.placeholder = "Search settings";
      field.setAttribute("aria-label", "Search settings");
      field.setAttribute("autocomplete", "off");
      field.spellcheck = false;
      const button = make("button", "zia-sine-search-button");
      button.type = "button";
      const open = (on) => {
        dialog.toggleAttribute("zia-search", on);
        button.setAttribute("aria-expanded", String(on));
        button.title = on ? "Close search" : "Search settings";
        button.setAttribute("aria-label", button.title);
        if (!on) {
          field.value = "";
          search(doc);
        }
      };
      open(false);
      button.addEventListener("click", () => {
        open(!dialog.hasAttribute("zia-search"));
        (dialog.hasAttribute("zia-search") ? field : button).focus();
      });
      field.addEventListener("input", () => {
        search(doc);
        dialog.scrollTop = 0;
      });
      // Cmd/Ctrl+F opens it, and Esc leaves it before it closes the settings
      dialog.addEventListener("keydown", (event) => {
        if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "f") {
          event.preventDefault();
          event.stopPropagation();
          open(true);
          field.select();
          field.focus();
        } else if (event.key === "Escape" && event.target === field) {
          event.preventDefault();
          event.stopPropagation();
          open(false);
          button.focus();
        }
      });
      dialog.addEventListener("close", () => open(false));
      bar.querySelector("button").before(field, button);
      const none = make("div", "zia-sine-none");
      none.textContent = "No settings match";
      dialog.append(none);
    };

    // (by attributes, which the look hides and shows rows by: Sine sets a row's own display as
    // settings change. A match shows even with the setting it belongs to off, only fainter.)
    const search = (doc) => {
      const dialog = dialogOf(doc);
      const words = (dialog?.querySelector(".zia-sine-search")?.value || "").toLowerCase().split(/\s+/).filter(Boolean);
      let section = "";
      let any = false;
      for (const row of dialog?.querySelector(".sineItemPreferenceDialogContent")?.children || []) {
        if (row.localName === "vbox") {
          section = row.textContent;
          continue;
        }
        const pref = rows?.get(row.id);
        const text = `${pref ? settingName(pref).join(" ") : ""} ${pref?.description || ""} ${row.textContent} ${section}`.toLowerCase();
        const found = words.length > 0 && words.every((word) => text.includes(word));
        row.toggleAttribute("zia-found", found);
        row.toggleAttribute("zia-unfound", words.length > 0 && !found);
        row.toggleAttribute("zia-off", found && row.style.display === "none");
        any ||= found;
      }
      dialog?.toggleAttribute("zia-none", words.length > 0 && !any);
      markCards(doc);
    };

    // The first and last row showing in each section round their card off (a stylesheet can't
    // tell, with rows hidden among them), and a section with none showing loses its heading
    const markCards = (doc) => {
      const content = doc.querySelector('.sineItem[mod-id="zia"] .sineItemPreferenceDialogContent');
      let heading = null;
      let shown = [];
      const finish = () => {
        shown.forEach((row, at) => {
          row.toggleAttribute("zia-first", at === 0);
          row.toggleAttribute("zia-last", at === shown.length - 1);
        });
        heading?.toggleAttribute("zia-empty", !shown.length);
      };
      for (const row of content?.children || []) {
        if (row.localName === "vbox") {
          finish();
          heading = row;
          shown = [];
        } else if (row.hasAttribute("zia-found") || (row.style.display !== "none" && !row.hasAttribute("zia-unfound"))) {
          shown.push(row);
        }
      }
      finish();
    };

    // (caught on its way down, before Sine's own listener on the button. A Settings tab since
    // dragged to another window is left to Sine: the panel would open in this one.)
    const openPanel = (event) => {
      const item = event.target.closest?.(".sineItemConfigureButton")?.closest('.sineItem[mod-id="zia"]');
      if (!item || item.ownerDocument.defaultView.browsingContext.topChromeWindow !== window) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      showZiaSettings().catch((err) => {
        noteError("settings: open from Sine", err);
        item.querySelector("dialog")?.showModal();
      });
    };

    const watch = (doc) => {
      doc.addEventListener("click", openPanel, true);
      try {
        const { windowUtils } = doc.defaultView;
        windowUtils.loadSheetUsingURIString("chrome://sine/content/zia/sine-settings.css", windowUtils.USER_SHEET);
      } catch (err) {
        noteError("settings: look", err);
      }
      let frame = 0;
      const soon = () => {
        if (!frame) {
          frame = doc.defaultView?.requestAnimationFrame(() => {
            frame = 0;
            apply(doc).catch((err) => noteError("settings: conditions", err));
          });
        }
      };
      new MutationObserver(soon).observe(doc, { childList: true, subtree: true });
      soon();
    };

    const onDocument = (doc) => {
      if (!/^about:(preferences|settings)/.test(doc?.documentURI || "") || doc.defaultView?.browsingContext?.topChromeWindow !== window) {
        return;
      }
      doc.defaultView.addEventListener("DOMContentLoaded", () => watch(doc), { once: true });
    };
    Services.obs.addObserver(onDocument, "document-element-inserted");
    window.addEventListener("unload", () => Services.obs.removeObserver(onDocument, "document-element-inserted"), { once: true });
  }

