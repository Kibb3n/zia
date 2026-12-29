    // ----- tabs & links: one picker that stays open -----
    // Every open web tab (sleeping ones too, they are fetched instead of read live) and every link on the page can be
    // ticked in one panel. Cards appear the instant you tap, with a spinner until the text is in, and sending waits for
    // any that are still reading.
    const tabUrl = (t) => {
      try {
        return t.linkedBrowser?.currentURI?.spec || "";
      } catch {
        return "";
      }
    };
    const isWebTab = (t) => {
      try {
        return (
          !!t.linkedBrowser &&
          !t.hasAttribute?.("zen-empty-tab") &&
          /^https?$/.test(t.linkedBrowser.currentURI?.scheme || "")
        );
      } catch {
        return false;
      }
    };
    const wsOf = (t) => {
      try {
        return t.getAttribute?.("zen-workspace-id") || "";
      } catch {
        return "";
      }
    };
    const webTabs = () =>
      gBrowser.tabs
        .filter((t) => t !== src && isWebTab(t))
        .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
    const ago = (ms) => {
      const m = Math.round((Date.now() - ms) / 60000);
      return m < 1 ? "now" : m < 60 ? m + "m" : m < 1440 ? Math.round(m / 60) + "h" : Math.round(m / 1440) + "d";
    };
    const keyOf = (r) => r.key || r.url;
    const isOn = (key) => !!key && refs.some((r) => keyOf(r) === key);
    const isLoading = (key) => refs.some((r) => keyOf(r) === key && r.loading);
    const tabRefs = () => refs.filter((r) => r.kind === "tab" && !r.pageSource);

    // runs a read for a card that is already on screen; if it fails the card goes away with a note
    const tidyText = (t) =>
      String(t || "")
        .replace(/[ \t\u00a0]{3,}/g, "  ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    function readInto(ref, work) {
      renderPills();
      const job = (async () => {
        try {
          await work(ref);
        } catch (e) {
          if (refs.includes(ref)) {
            refs = refs.filter((x) => x !== ref);
            flashNote(`Couldn't read “${(ref.label || "that page").slice(0, 40)}”.`);
          }
        }
        ref.loading = false;
      })();
      reading.add(job);
      job.finally(() => {
        reading.delete(job);
        renderPills();
      });
      return job;
    }
    function addTab(tab, locked = false) {
      if (!tab || tab === src) {
        return Promise.resolve();
      }
      const key = tabUrl(tab);
      if (!key || isOn(key)) {
        return Promise.resolve();
      }
      if (refs.length >= MAX_REFS) {
        flashNote(`Up to ${MAX_REFS} attachments at a time.`);
        return Promise.resolve();
      }
      const ref = {
        id: ++refSeq,
        kind: "tab",
        key,
        label: tab.label || hostOf(key) || "Tab",
        image: tab.image || "",
        url: key,
        text: "",
        loading: true,
        locked,
      };
      refs.push(ref);
      return readInto(ref, async () => {
        if (tab.linkedBrowser?.documentContentType === "application/pdf" || /\.pdf(?:$|[?#])/i.test(key)) {
          // a PDF in a tab: fetch the file itself
          const res = await fetch(key, { credentials: "include" });
          if (!res.ok) {
            throw new Error("HTTP " + res.status);
          }
          if (
            !(await addPdfBuffer(await res.arrayBuffer(), (tab.label || "PDF").replace(/\.pdf$/i, "") + ".pdf", key))
          ) {
            throw new Error("no text");
          }
          refs = refs.filter((x) => x !== ref);
          return;
        }
        let text = "",
          url = key;
        if (!tab.pending) {
          // a live tab: read what is on screen
          try {
            const d = await getPageText(tab.linkedBrowser);
            text = tidyText(d?.text);
            url = d?.url || key;
          } catch {}
        }
        if (!text) {
          // a sleeping tab (or one that wouldn't answer): fetch the page itself
          const pg = await fetchReadable(key, null, { credentials: "include", ms: 10000 });
          if (pg.blocked) {
            refs = refs.filter((x) => x !== ref);
            flashNote(
              `Open “${(ref.label || "that tab").slice(0, 40)}” once first: ${hostOf(key)} can only be read from an open tab.`
            );
            return;
          }
          if (pg.ok) {
            text = tidyText((pg.desc ? pg.desc + "\n" : "") + pg.text);
          }
        }
        if (!text) {
          throw new Error("empty");
        }
        if (!refs.includes(ref)) {
          return;
        } // removed while reading
        if (refs.some((r) => r !== ref && r.kind === "tab" && r.url === url)) {
          refs = refs.filter((x) => x !== ref);
          return;
        }
        ref.text = text.slice(0, PAGE_MAX / 2);
        ref.url = url;
      });
    }
    // a link from the page, opened and read like a tab
    function addLink(l) {
      const key = l.url;
      if (!key || isOn(key)) {
        return Promise.resolve();
      }
      if (refs.length >= MAX_REFS) {
        flashNote(`Up to ${MAX_REFS} attachments at a time.`);
        return Promise.resolve();
      }
      const ref = {
        id: ++refSeq,
        kind: "tab",
        key,
        fromLink: true,
        label: l.title || hostOf(key),
        image: "page-icon:" + key,
        url: key,
        text: "",
        loading: true,
      };
      refs.push(ref);
      return readInto(ref, async () => {
        const pg = await fetchReadable(key, null, { ms: 10000 });
        if (!pg.ok || !pg.text) {
          throw new Error("unreadable");
        }
        if (!refs.includes(ref)) {
          return;
        }
        ref.text = tidyText((pg.desc ? pg.desc + "\n" : "") + pg.text).slice(0, PAGE_MAX / 2);
        if (pg.title && (ref.label || "").length < 12) {
          ref.label = pg.title.slice(0, 120);
        }
      });
    }
    function addGroup(group) {
      const tabs = (group.tabs || []).filter((t) => t !== src && isWebTab(t));
      if (!tabs.length) {
        flashNote("That group has no web tabs to read.");
        return;
      }
      const room = Math.max(0, MAX_REFS - refs.length);
      const fresh = tabs.filter((t) => !isOn(tabUrl(t)));
      fresh.slice(0, room).forEach((t) => addTab(t));
      if (fresh.length > room) {
        flashNote(`Added ${room} of ${tabs.length} tabs in “${group.label || "group"}”.`);
      }
    }
    const tabGroupsList = () => {
      try {
        return [...(gBrowser.tabGroups || [])].filter((g) => (g.tabs || []).length);
      } catch {
        return [];
      }
    };
    // the links on the page you are looking at (read once, kept until you navigate)
    async function linksNow() {
      if (page && !page.none && page.links) {
        return page.links;
      }
      const key = srcUrl() || "";
      if (!key || ytId(key)) {
        return [];
      }
      if (linkCache.key === key) {
        return linkCache.links;
      }
      try {
        const d = await getPageText(src.linkedBrowser);
        linkCache = { key, links: d.links || [], pending: false };
        return linkCache.links;
      } catch {
        return [];
      }
    }
    const cachedLinks = () =>
      (page && !page.none && page.links) || (linkCache.key === srcUrl() ? linkCache.links : null);

    function closePicker() {
      if (!picker) {
        return;
      }
      picker.el.remove();
      picker = null;
      document.removeEventListener("pointerdown", onPickerDown, true);
    }
    const onPickerDown = (e) => {
      if (picker && !picker.el.contains(e.target) && !e.target.closest(".zia-ai-add, .zia-ai-tabsbtn")) {
        closePicker();
      }
    };
    function syncPicker() {
      if (!picker) {
        return;
      }
      for (const r of picker.rows) {
        const on = isOn(r.item.key);
        r.el.classList.toggle("zia-ai-on", on);
        r.el.classList.toggle("zia-ai-loading", on && isLoading(r.item.key));
        r.el.setAttribute("aria-pressed", String(on));
      }
      for (const c of picker.chips) {
        c.el.classList.toggle("on", c.keys.length > 0 && c.keys.every(isOn));
      }
      const n = tabRefs().length;
      picker.count.textContent = n ? `${n} added` : "Tap to add";
      picker.clear.hidden = !n;
      picker.segTabs.textContent = "Tabs";
      picker.segLinks.textContent = picker.links ? `Links · ${picker.links.length}` : "Links";
    }
    function pickerItems() {
      const term = picker.search.value.trim().toLowerCase();
      const match = (...s) => !term || s.some((x) => (x || "").toLowerCase().includes(term));
      if (picker.mode === "links") {
        const links = (picker.links || []).filter((l) => match(l.title, l.url, l.ctx, l.section));
        const mk = (l) => ({
          key: l.url,
          label: l.title,
          sub: hostOf(l.url) + (l.ctx && l.ctx !== l.title ? "  ·  " + l.ctx.replace(l.title, "…").slice(0, 80) : ""),
          image: "page-icon:" + l.url,
          add: () => addLink(l),
        });
        const refsL = links.filter((l) => l.kind === "ref"),
          body = links.filter((l) => l.kind === "in" || l.kind === "out"),
          nav = links.filter((l) => l.kind === "nav");
        const groups = [
          ["In the page", body],
          ["References", refsL],
          ["Site menu", nav],
        ].filter(([, a]) => a.length);
        return groups.flatMap(([name, a]) => (groups.length > 1 ? [{ sep: name }] : []).concat(a.map(mk)));
      }
      const mk = (t) => ({
        key: tabUrl(t),
        label: t.label || hostOf(tabUrl(t)) || "Tab",
        sub: [hostOf(tabUrl(t)), t.group?.label, t.pending ? "sleeping" : "", t.lastAccessed ? ago(t.lastAccessed) : ""]
          .filter(Boolean)
          .join("  ·  "),
        image: t.image,
        add: () => addTab(t),
      });
      const all = webTabs().filter((t) => match(t.label, tabUrl(t)));
      if (term) {
        return all.map(mk);
      }
      const ws = wsOf(src);
      const inGroup = src.group ? all.filter((t) => t.group === src.group) : [];
      const here = all.filter((t) => !inGroup.includes(t) && (!ws || !wsOf(t) || wsOf(t) === ws));
      const other = all.filter((t) => !inGroup.includes(t) && !here.includes(t));
      const secs = [
        ["In this group", inGroup],
        ["This space", here],
        ["Other spaces", other],
      ].filter(([, a]) => a.length);
      return secs.flatMap(([name, a]) => (secs.length > 1 ? [{ sep: name }] : []).concat(a.map(mk)));
    }
    function paintPicker() {
      if (!picker) {
        return;
      }
      const items = pickerItems();
      picker.rows = [];
      picker.items = items.filter((it) => !it.sep);
      const els = [];
      if (picker.mode === "links" && !picker.links) {
        els.push(
          h(
            "div",
            { className: "zia-ai-pk-empty" },
            newOrb("searching", 20)?.canvas || h("i", { className: "zia-ai-spin zia-ai-pk-spin" }),
            "Looking through the page…"
          )
        );
      } else if (!items.length) {
        els.push(
          h("div", {
            className: "zia-ai-pk-empty",
            textContent: picker.search.value.trim()
              ? "Nothing matches."
              : picker.mode === "links"
                ? "No links found on this page."
                : "No other web tabs are open.",
          })
        );
      }
      for (const it of items) {
        if (it.sep) {
          els.push(h("div", { className: "zia-ai-pk-sec", textContent: it.sep }));
          continue;
        }
        const row = h("button", { className: "zia-ai-pk-row", type: "button", title: it.label });
        row.append(
          it.image
            ? h("img", {
                className: "zia-ai-pk-fav",
                src: it.image,
                onerror: (e) => e.target.replaceWith(icon("page")),
              })
            : icon("page"),
          h(
            "span",
            { className: "zia-ai-pk-main" },
            h("span", { className: "zia-ai-pk-title", textContent: it.label }),
            h("span", { className: "zia-ai-pk-sub", textContent: it.sub || "" })
          ),
          h("span", { className: "zia-ai-pk-check" }, icon("check"))
        );
        row.addEventListener("mousedown", (e) => e.preventDefault()); // keep typing in the search box
        row.addEventListener("click", () => {
          picker.active = picker.rows.findIndex((r) => r.el === row);
          togglePicked(it);
        });
        els.push(row);
        picker.rows.push({ el: row, item: it });
      }
      picker.list.replaceChildren(...els);
      picker.active = Math.min(picker.active, Math.max(0, picker.rows.length - 1));
      markActive(false);
      // quick chips: add a whole tab group in one tap
      const chips = [];
      picker.chips = [];
      if (picker.mode === "tabs" && !picker.search.value.trim()) {
        for (const g of tabGroupsList()) {
          const tabs = (g.tabs || []).filter((t) => t !== src && isWebTab(t));
          if (tabs.length < 2) {
            continue;
          }
          const keys = tabs.map(tabUrl);
          const el = h(
            "button",
            { className: "zia-ai-pk-chip", type: "button", title: `Add all ${tabs.length} tabs in this group` },
            icon("folder"),
            h("span", { textContent: `${g.label || "Group"} · ${tabs.length}` })
          );
          el.addEventListener("mousedown", (e) => e.preventDefault());
          el.addEventListener("click", () => {
            if (keys.every(isOn)) {
              refs = refs.filter((r) => !keys.includes(keyOf(r)) || r.locked);
              renderPills();
            } else {
              addGroup(g);
            }
          });
          chips.push(el);
          picker.chips.push({ el, keys });
        }
      }
      picker.chipRow.replaceChildren(...chips);
      syncPicker();
    }
    function markActive(scroll = true) {
      picker.rows.forEach((r, i) => r.el.classList.toggle("zia-ai-active", i === picker.active));
      if (scroll) {
        picker.rows[picker.active]?.el.scrollIntoView({ block: "nearest" });
      }
    }
    function togglePicked(it) {
      if (isOn(it.key)) {
        refs = refs.filter((r) => keyOf(r) !== it.key || r.locked);
        renderPills();
      } else {
        it.add();
      }
    }
    function setPickerMode(mode) {
      if (!picker) {
        return;
      }
      picker.mode = mode;
      picker.segTabs.classList.toggle("on", mode === "tabs");
      picker.segLinks.classList.toggle("on", mode === "links");
      picker.search.placeholder = mode === "links" ? "Search links on this page" : "Search open tabs";
      picker.active = 0;
      if (mode === "links" && !picker.links) {
        const me = picker;
        linksNow().then((l) => {
          if (picker === me) {
            picker.links = l;
            paintPicker();
          }
        });
      }
      paintPicker();
    }
    function openPicker(mode = "tabs", q = "") {
      closePop();
      closePicker();
      const search = h("input", { type: "text", value: q, placeholder: "Search open tabs", spellcheck: false });
      const segTabs = h("button", {
        className: "on",
        type: "button",
        textContent: "Tabs",
        onclick: () => setPickerMode("tabs"),
      });
      const segLinks = h("button", { type: "button", textContent: "Links", onclick: () => setPickerMode("links") });
      const chipRow = h("div", { className: "zia-ai-pk-chips" });
      const list = h("div", { className: "zia-ai-pk-list", role: "listbox" });
      const count = h("span", { className: "zia-ai-pk-count" });
      const addAll = h("button", {
        className: "zia-ai-pk-btn",
        type: "button",
        textContent: "Add all",
        onclick: () => {
          const room = Math.max(0, MAX_REFS - refs.length);
          const todo = picker.items.filter((it) => !isOn(it.key));
          todo.slice(0, room).forEach((it) => it.add());
          if (todo.length > room) {
            flashNote(`Added ${room}. Up to ${MAX_REFS} attachments at a time.`);
          }
        },
      });
      const clear = h("button", {
        className: "zia-ai-pk-btn",
        type: "button",
        textContent: "Clear",
        onclick: () => {
          refs = refs.filter((r) => r.kind !== "tab" || r.pageSource || r.locked);
          renderPills();
        },
      });
      const done = h("button", {
        className: "zia-ai-pk-btn zia-ai-pk-done",
        type: "button",
        textContent: "Done",
        onclick: () => {
          closePicker();
          focusInput();
        },
      });
      for (const b of [segTabs, segLinks, addAll, clear, done]) {
        b.addEventListener("mousedown", (e) => e.preventDefault());
      }
      const el = h(
        "div",
        { className: "zia-ai-menu zia-ai-picker" },
        h(
          "div",
          { className: "zia-ai-pk-top" },
          h("div", { className: "zia-ai-pk-seg" }, segTabs, segLinks),
          h("div", { className: "zia-ai-search" }, icon("search"), search)
        ),
        chipRow,
        list,
        h("div", { className: "zia-ai-pk-foot" }, count, clear, addAll, done)
      );
      composerEl.append(el);
      picker = {
        el,
        search,
        list,
        chipRow,
        count,
        clear,
        segTabs,
        segLinks,
        mode: "tabs",
        rows: [],
        items: [],
        chips: [],
        active: 0,
        links: cachedLinks(),
      };
      search.addEventListener("input", () => {
        picker.active = 0;
        paintPicker();
      });
      search.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (picker.rows.length) {
            picker.active =
              (picker.active + (e.key === "ArrowDown" ? 1 : -1) + picker.rows.length) % picker.rows.length;
            markActive();
          }
        } else if (e.key === "Enter" || (e.key === " " && !search.value)) {
          e.preventDefault();
          const r = picker.rows[picker.active];
          if (r) {
            togglePicked(r.item);
          }
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closePicker();
          focusInput();
        }
      });
      setTimeout(() => {
        if (picker) {
          document.addEventListener("pointerdown", onPickerDown, true);
        }
      }, 0);
      setPickerMode(mode);
      setTimeout(() => search.focus(), 0);
    }

    const snapshotTabs = () =>
      gBrowser.tabs
        .filter((t) => !t.hidden && !t.hasAttribute?.("zen-empty-tab"))
        .slice(0, provider() === "apple" ? 80 : 200);
    // the same page open twice: { id of the extra tab: id of the one to keep }. A pinned tab, or the one you're looking at, is the one kept.
    function duplicateTabs(tabs) {
      const seen = new Map(),
        dup = new Map(),
        keep = (t) => (t === src || t === gBrowser.selectedTab ? 2 : t.pinned ? 1 : 0);
      tabs.forEach((t, i) => {
        const u = tabUrl(t);
        if (!/^https?:/.test(u)) {
          return;
        }
        const key = normUrl(/#.*\//.test(u) ? u : u.split("#")[0]),
          first = seen.get(key); // (#/inbox is a place in an app, #top isn't)
        if (first === undefined) {
          seen.set(key, i);
          return;
        }
        if (keep(t) > keep(tabs[first])) {
          if (!tabs[first].pinned) {
            dup.set(first + 1, i + 1);
          }
          seen.set(key, i);
        } else if (!t.pinned && t !== src) {
          dup.set(i + 1, first + 1);
        }
      });
      return dup;
    }
    const tabListText = (tabs) => {
      const dup = duplicateTabs(tabs);
      return tabs
        .map(
          (t, i) =>
            `${i + 1}. ${(t.label || "Untitled").slice(0, 80)} — ${(t.linkedBrowser?.currentURI?.spec || "").slice(0, 160)}` +
            (t.pinned ? " [pinned]" : "") +
            (t.group?.label ? ` [group: ${t.group.label}]` : "") +
            (t === gBrowser.selectedTab ? " [current]" : "") +
            (dup.has(i + 1) ? ` [same page as ${dup.get(i + 1)}]` : "")
        )
        .join("\n");
    };
    // "@Tabs" on the on-device model: the model only says what each tab is about, the rest is code (see TAB_TOPICS)
    // Returns { actions, say }: the same proposal the larger models write themselves.
    async function tidyTabs(ask, signal) {
      const tabs = tabSnap,
        dup = duplicateTabs(tabs),
        q = String(ask || "").trim();
      const wantsClose = /\b(?:close|remove|get rid|shut|kill)\b/i.test(q),
        wantsGo = !wantsClose && /\b(?:switch|go to|jump|find|where|which tab|what tab)\b/i.test(q),
        onlyDup = /\bduplicates?\b/i.test(q) && !/\b(?:group|organi[sz]e|sort)\b/i.test(q);
      const wantsGroup =
        !onlyDup &&
        !wantsGo &&
        (/\b(?:tidy|clean|declutter|organi[sz]e|sort|group|arrange|put)\b/i.test(q) || !wantsClose);
      // "the tabs about React", "my recipe tabs": only those
      const about = (
        (q.match(
          /\btabs? (?:that are |which are )?(?:about|on|for|from|with|related to|to do with) (.{2,60}?)[.?!]*$/i
        ) ||
          q.match(
            /\b(?:group|close|put|collect|gather|remove)\b (?:up |together |all |of |the |my |those |these )*(.{2,40}?) tabs?\b/i
          ) ||
          [])[1] || ""
      )
        .replace(/^(?:the|my|all)\s+/i, "")
        .trim();
      const topic = /^(?:duplicate|open|other|all|everything|old|unused|extra|them|these|those|up)?s?$/i.test(about)
        ? ""
        : about;
      const name = (t) => `${(t.label || "Untitled").slice(0, 80)} (${hostOf(tabUrl(t)) || "browser page"})`;
      const num = (t) => tabs.indexOf(t) + 1,
        real = tabs.filter((t) => !dup.has(num(t)) && /^https?:/i.test(tabUrl(t) || ""));
      const mean = async (what, among) => {
        // which tabs someone means: one yes or no for each
        const ok = new Set(),
          words = ftokens(what).filter((w) => w.length > 2 && !QGENERIC.has(w)),
          parts = [];
        for (let i = 0; i < among.length; i += 14) {
          parts.push(among.slice(i, i + 14));
        }
        for (const t of among) {
          if (
            words.length &&
            words.every((w) =>
              name(t)
                .toLowerCase()
                .includes(w.replace(/(?:es|s)$/, ""))
            )
          ) {
            ok.add(t);
          }
        } // its title says so
        // (a few made-up tabs go in too: if it says yes to those, it didn't understand, and its answers aren't used)
        const decoys = [
          "Tomorrow's weather forecast (weather.example)",
          "Printer paper, 500 sheets (office.example)",
          "Funny cat videos (clips.example)",
        ];
        await pool(parts, MODEL_PARALLEL, async (g) => {
          const out = await askOnce(
            `For every numbered browser tab, write one line in this form: number. what the tab is about, in two or three words: yes or no. Write yes only when the tab is about ${what.slice(0, 80)}. Most tabs are not.`,
            [...g.map(name), ...decoys].map((s, i) => `${i + 1}. ${s}`).join("\n"),
            signal,
            true
          );
          const yes = new Set();
          let n = 0,
            fooled = 0;
          for (const l of out.split("\n")) {
            const a = l.match(/^\W*(\d+)\s*[.):-]/),
              b = l.match(/\b(yes|no)\b\W*$/i);
            if (a) {
              n = +a[1];
            }
            if (b && /yes/i.test(b[1])) {
              if (g[n - 1]) {
                yes.add(g[n - 1]);
              } else {
                fooled++;
              }
            }
          }
          if (fooled < 2) {
            yes.forEach((t) => ok.add(t));
          }
        });
        return among.filter((t) => ok.has(t));
      };
      const closing = new Set((wantsClose || wantsGroup || onlyDup) && !topic && !wantsGo ? dup.keys() : []);
      const free = real.filter((t) => !t.pinned && !t.group),
        groups = [];
      let go = null,
        picked = [];
      if (wantsGo) {
        const words = ftokens(q).filter(
            (w) => !QGENERIC.has(w) && !/^(?:tabs?|switch|find|open|jump|where|page)$/.test(w)
          ),
          hits = (t) => {
            const s = name(t).toLowerCase();
            return words.filter((w) => s.includes(w.replace(/(?:es|s)$/, ""))).length;
          };
        const best = [...real].sort((a, b) => hits(b) - hits(a)); // the words of the request in a tab's title settle it; otherwise the model is asked
        go =
          best.length && hits(best[0]) > (best[1] ? hits(best[1]) : 0)
            ? best[0]
            : (await mean(`what this describes: ${q}`, real)).sort((a, b) => hits(b) - hits(a))[0] || null;
      } else if (topic) {
        picked = await mean(topic, wantsClose ? real.filter((t) => !t.pinned && t !== src) : free);
        if (wantsClose) {
          picked.forEach((t) => closing.add(num(t)));
        } else if (picked.length > 1) {
          groups.push({
            type: "group",
            ids: picked.map(num),
            name: shortName(topic[0].toUpperCase() + topic.slice(1), 30),
          });
        }
      } else if (wantsGroup && free.length > 1) {
        let lines = "";
        for (const n of [70, 45, 28, 18]) {
          lines = free
            .map((t, i) => `${i + 1}. ${(t.label || "Untitled").slice(0, n)} (${hostOf(tabUrl(t))})`)
            .join("\n");
          if (estTokens(lines) < 2300) {
            break;
          }
        }
        const out = await askOnce(TAB_TOPICS, lines, signal, true, 400 + free.length * 40),
          by = new Map();
        for (const l of out.split("\n")) {
          const m = l.match(/^\W*(\d+)\s*[:.)-]+\s*(.+)$/),
            t = m && free[m[1] - 1],
            s = m
              ? m[2]
                  .split(/[:(–]| - /)[0]
                  .replace(/[*_."]/g, "")
                  .trim()
              : "";
          if (!t || !s || s.length > 32 || NO_TOPIC.test(s)) {
            continue;
          }
          const k = s.toLowerCase().replace(/s$/, ""),
            g = by.get(k) || { name: s, ts: [] };
          if (![...by.values()].some((x) => x.ts.includes(t))) {
            g.ts.push(t);
          }
          by.set(k, g);
        }
        for (const g of by.values()) {
          if (g.ts.length > 1 && !(g.ts.length === free.length && free.length > 5)) {
            groups.push({ type: "group", ids: g.ts.map(num), name: g.name[0].toUpperCase() + g.name.slice(1) });
          }
        }
      }
      const actions = [
        ...(closing.size ? [{ type: "close", ids: [...closing] }] : []),
        ...groups,
        ...(go ? [{ type: "switch", id: num(go) }] : []),
      ];
      const extra = topic && wantsClose ? closing.size : 0,
        d = closing.size - extra,
        used = groups.reduce((a, g) => a + g.ids.length, 0);
      const bits = [
        d ? `close ${d} duplicate${d > 1 ? "s" : ""}` : "",
        extra ? `close ${extra} tab${extra > 1 ? "s" : ""}` : "",
        groups.length ? `sort ${used} tabs into ${groups.length} group${groups.length > 1 ? "s" : ""}` : "",
        go ? `switch to “${shortName(go.label, 60)}”` : "",
      ].filter(Boolean);
      const n = `You have ${tabs.length} tab${tabs.length === 1 ? "" : "s"} open here.`;
      const none = wantsGo
        ? "I couldn't tell which one you mean."
        : onlyDup
          ? "None of them are duplicates."
          : topic
            ? `${picked.length === 1 ? "Only one is" : wantsGroup && free.length < real.length ? "None of the tabs that aren't in a group yet seem to be" : "None of them seem to be"} about “${topic}”.`
            : "I don't see anything worth changing: no duplicates, and nothing that clearly belongs together.";
      return {
        actions,
        say: actions.length
          ? `${n} I can ${bits.length > 1 ? bits.slice(0, -1).join(", ") + " and " + bits.at(-1) : bits[0]}. Nothing changes until you press Apply.`
          : `${n} ${none}`,
      };
    }

