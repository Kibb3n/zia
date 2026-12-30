    // ----- popup menu: / skills, @ mentions, + add -----
    const onDocDown = (e) => {
      if (pop && !pop.el.contains(e.target) && !e.target.closest(".zia-ai-add")) {
        closePop();
      }
    };
    function closePop() {
      if (!pop) {
        return;
      }
      pop.el.remove();
      pop = null;
      document.removeEventListener("pointerdown", onDocDown, true);
    }
    function showPop(trigger, start, items) {
      const keep = pop && pop.trigger === trigger ? pop.idx : 0;
      const sel = items.map((it, k) => (it.sep ? -1 : k)).filter((k) => k >= 0);
      if (!sel.length) {
        closePop();
        return;
      }
      const hadListener = !!pop;
      pop?.el.remove();
      const idx = Math.min(keep, sel.length - 1);
      const el = h("div", { className: "zia-ai-menu" });
      const rows = [];
      items.forEach((it, k) => {
        if (it.sep) {
          el.append(h("div", { className: "zia-ai-menu-sep", textContent: it.sep }));
          return;
        }
        const row = h("button", {
          className: "zia-ai-menu-item" + (k === sel[idx] ? " zia-ai-active" : ""),
          title: it.title || "",
        });
        row.append(
          it.image
            ? h("img", {
                className: "zia-ai-menu-ico",
                src: it.image,
                onerror: (e) => e.target.replaceWith(icon(it.ico || "page")),
              })
            : icon(it.ico || "page"),
          h("span", { className: "zia-ai-menu-label", textContent: it.label })
        );
        if (it.sub) {
          row.append(h("span", { className: "zia-ai-menu-sub", textContent: it.sub }));
        }
        row.addEventListener("mousedown", (e) => {
          e.preventDefault();
          pickPop(k);
        });
        el.append(row);
        rows[k] = row;
      });
      composerEl.append(el);
      pop = { el, items, rows, sel, idx, trigger, start };
      if (!hadListener) {
        setTimeout(() => document.addEventListener("pointerdown", onDocDown, true), 0);
      }
    }
    function movePop(d) {
      if (!pop) {
        return;
      }
      pop.idx = (pop.idx + d + pop.sel.length) % pop.sel.length;
      pop.sel.forEach((k, i) => pop.rows[k].classList.toggle("zia-ai-active", i === pop.idx));
      pop.rows[pop.sel[pop.idx]]?.scrollIntoView({ block: "nearest" });
    }
    function pickPop(k) {
      if (!pop) {
        return;
      }
      const it = pop.items[k],
        { start, trigger } = pop;
      closePop();
      if (trigger !== "plus" && start >= 0 && input) {
        // remove the "/query" or "@query" the user typed
        const v = input.value,
          caret = input.selectionStart ?? v.length;
        input.value = v.slice(0, start) + v.slice(caret);
        input.selectionStart = input.selectionEnd = start;
        autosize();
      }
      input?.focus();
      it.run?.();
    }
    const tabItems = (tabs) =>
      tabs.map((t) => ({
        label: t.label || "Tab",
        image: t.image,
        ico: "page",
        sub: isOn(tabUrl(t)) ? "Added" : hostOf(tabUrl(t)),
        title: t.label || "",
        run: () => addTab(t),
      }));
    const toolItems = (q) => {
      const out = [];
      if (!q || "tabs".startsWith(q) || "manage".startsWith(q)) {
        out.push({
          label: "@Tabs",
          ico: "folder",
          sub: "Manage open tabs",
          run: () => {
            manage = true;
            renderPills();
          },
        });
      }
      if (!q || "web".startsWith(q) || "search".startsWith(q)) {
        out.push({
          label: "@Web",
          ico: "globe",
          sub: "Let it search the internet",
          run: () => {
            setWeb(true);
          },
        });
      }
      if (!IS_PRIVATE && (!q || "memory".startsWith(q) || "remember".startsWith(q) || "history".startsWith(q))) {
        out.push({
          label: "@Memory",
          ico: "memory",
          sub: !memoryOn()
            ? "Off. Click to turn it on"
            : memChat
              ? "Search pages you've read and what you've told it"
              : "Paused in this chat",
          run: () => {
            if (!memoryOn()) {
              openMemory();
            } else {
              memChat = true;
              memAsk = true;
              refreshMemory();
              renderPills();
            }
          },
        });
      }
      return out;
    };
    function slashMenu(start, q) {
      const skills = skillsFor(isVid()).filter((s) => !q || s.name.toLowerCase().includes(q));
      const items = [];
      if (skills.length) {
        items.push(
          { sep: "Skills" },
          ...skills.map((s) => ({ label: s.name, ico: "spark", sub: s.custom ? "yours" : "", run: () => pickSkill(s) }))
        );
      }
      items.push(
        { sep: "Manage" },
        { label: "New skill…", ico: "plus", run: () => openSkills(true) },
        { label: "Browse skills…", ico: "spark", run: () => openSkills() }
      );
      showPop("slash", start, items);
    }
    function atMenu(start, q) {
      const match = (s) => !q || (s || "").toLowerCase().includes(q);
      const matchingTabs = webTabs().filter((t) => match(t.label) || match(tabUrl(t)));
      const tabs = matchingTabs.slice(0, 8);
      const groups = tabGroupsList()
        .filter((g) => match(g.label))
        .slice(0, 4);
      const fm = FORMATS.filter((f) => !q || f.name.startsWith(q));
      const tools = toolItems(q);
      // links on the page: matches show up as you type (the page's links are read in the background the first time)
      const lk = cachedLinks();
      if (!lk && !linkCache.pending && srcUrl() && !ytId(srcUrl())) {
        linkCache.pending = true;
        linksNow().then(() => {
          linkCache.pending = false;
        });
      }
      const linkHits =
        lk && q.length >= 2
          ? rankLinks(lk, q)
              .filter((l) => l.s >= 2.5 && l.kind !== "nav")
              .slice(0, 3)
          : [];
      const items = [];
      if (tabs.length) {
        items.push({ sep: "Tabs" }, ...tabItems(tabs));
      }
      if (linkHits.length) {
        items.push(
          { sep: "Links on this page" },
          ...linkHits.map((l) => ({
            label: l.title,
            image: "page-icon:" + l.url,
            ico: "globe",
            sub: hostOf(l.url),
            title: l.url,
            run: () => addLink(l),
          }))
        );
      }
      if (matchingTabs.length > 8 || lk?.length) {
        items.push({
          label: "Browse tabs & links…",
          ico: "folder",
          sub: matchingTabs.length > 8 ? `${matchingTabs.length} tabs` : "",
          run: () => openPicker("tabs", q),
        });
      }
      if (groups.length) {
        items.push(
          { sep: "Tab groups" },
          ...groups.map((g) => ({
            label: g.label || "Unnamed group",
            ico: "folder",
            sub: (g.tabs || []).length + " tabs",
            run: () => addGroup(g),
          }))
        );
      }
      if (fm.length) {
        items.push(
          { sep: "Formats" },
          ...fm.map((f) => ({
            label: "@" + f.name,
            ico: "edit",
            sub: f.hint,
            run: () => {
              formats = formats.includes(f) ? formats : [...formats, f];
              renderPills();
            },
          }))
        );
      }
      if (tools.length) {
        items.push({ sep: "Tools" }, ...tools);
      }
      showPop("at", start, items);
    }
    function plusMenu() {
      if (pop?.trigger === "plus") {
        closePop();
        return;
      }
      closePop();
      closePicker();
      const count = webTabs().length;
      const items = [
        { label: full ? "Add tabs…" : "Add tabs & links…", ico: "folder", sub: count ? `${count} open` : "", run: () => openPicker("tabs") },
        { label: "Attach file or image…", ico: "clip", run: pickFile },
        { label: "Paste clipboard text", ico: "copy", run: pasteCard },
      ];
      if (!usePage && !started && srcUrl()) {
        items.push({
          label: "Add this page",
          ico: "page",
          run: () => {
            usePage = true;
            renderPills();
          },
        });
      }
      items.push({ label: webOn ? "Turn off web search" : "Search the web", ico: "globe", run: () => setWeb(!webOn) });
      items.push(
        { sep: "Skills  ·  or type /" },
        { label: "Browse skills…", ico: "spark", run: () => openSkills() },
        { label: "New skill…", ico: "plus", run: () => openSkills(true) }
      );
      items.push({ sep: "Tools" }, ...toolItems(""));
      showPop("plus", -1, items);
    }
    function updatePop() {
      if (!input) {
        return;
      }
      const v = input.value,
        caret = input.selectionStart ?? v.length,
        before = v.slice(0, caret);
      let m = before.match(/(?:^|\s)\/([^\s/]*)$/);
      if (m) {
        return slashMenu(caret - m[1].length - 1, m[1].toLowerCase());
      }
      m = before.match(/(?:^|\s)@([^\s@]*)$/);
      if (m) {
        return atMenu(caret - m[1].length - 1, m[1].toLowerCase());
      }
      if (pop && pop.trigger !== "plus") {
        closePop();
      }
    }
    // The persistent globe forces a search for each message in this chat, including when global
    // search is Off. Browser-side search works for AFM and other models without a native search tool.
    // The line above the text box: always there while web search is on, and shown for a few seconds after it is turned off
    function clearWebStatus() {
      clearTimeout(webOffTimer);
      webOffTimer = null;
      if (webStatusEl) {
        webStatusEl.remove();
        webStatusEl = null;
      }
    }
    function syncWebStatus(offFlash) {
      if (!input || !input.parentNode) {
        return;
      }
      if (full && webOn) {
        clearWebStatus();
        return;
      } // on is how it starts there, and the button says so
      if (!webOn && !offFlash) {
        if (!webOffTimer) {
          clearWebStatus();
        }
        return;
      } // keep a "turned off" message until its timer ends
      if (!webStatusEl) {
        webStatusEl = h("div", {
          className: "zia-ai-webstatus",
          onclick: () => {
            if (webOn) {
              setWeb(false);
            }
          },
        });
        webStatusEl.setAttribute("role", "status");
        webStatusEl.addEventListener("mousedown", (e) => e.preventDefault()); // keep typing focus in the box
      }
      if (webOn) {
        clearTimeout(webOffTimer);
        webOffTimer = null;
        webStatusEl.className = "zia-ai-webstatus";
        webStatusEl.title = "Click to turn web search off";
        webStatusEl.replaceChildren(
          icon("globe"),
          h("span", {}, h("b", { textContent: "Web search is on" })),
          h("span", { className: "zia-ai-webstatus-act", textContent: "Turn off" })
        );
      } else {
        clearTimeout(webOffTimer);
        webStatusEl.className = "zia-ai-webstatus zia-ai-off";
        webStatusEl.title = "";
        webStatusEl.replaceChildren(
          icon("globe"),
          h("span", {
            textContent: searchesAlone()
              ? "Back to automatic: it searches the web when it needs to."
              : full
                ? "Web search is off for this chat."
                : "Web search is off: it will only use links on this page.",
          })
        );
        webOffTimer = setTimeout(clearWebStatus, 4500);
      }
      if (webStatusEl.nextSibling !== input) {
        input.before(webStatusEl);
      }
    }
    function updateWebBtn(offFlash) {
      if (!webBtnEl) {
        return;
      }
      webBtnEl.classList.toggle("on", webOn);
      webBtnEl.setAttribute("aria-pressed", String(webOn));
      webBtnEl.title = webOn
        ? "Searching the web for every message in this chat. Click to turn it off."
        : searchesAlone()
          ? "Searches the web by itself when it needs to. Click to make it search for every message."
          : full
            ? "Web search is off for this chat. Click to turn it back on."
            : "Let the assistant search the internet. Without it, it only uses links on the page you're on.";
      syncWebStatus(offFlash === true);
    }
    function setWeb(on) {
      const was = webOn;
      webOn = !!on;
      if (was && !webOn) {
        webTurnedOff = true;
      }
      updateWebBtn(was && !webOn);
    }
    function pickSkill(s) {
      skill = s;
      renderPills();
      focusInput();
    }
