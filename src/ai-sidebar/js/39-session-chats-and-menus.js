    // ----- conversation lifecycle -----
    // An empty chat greets you by what's on the page ("Stuck on the Midi?", "Making Creamy Lemon Pasta?", "Reviewing pull request #42?")
    // with a few things to ask about it. What the page is comes from its address and title at once, and from the site's own data once the
    // page has been looked at (peekPage): that happens on this computer, with no model and nothing sent anywhere.
    let peeked = null,
      peekFor = "",
      emptyLabel = "";
    const pageNow = () => {
      const url = srcUrl();
      return url
        ? {
            url,
            title: src.label || "",
            text: peeked?.key === srcKey() ? peeked.text : "",
            pdf: isPdfTab(src.linkedBrowser, url),
          }
        : null;
    };
    function peekPage(kind) {
      const key = srcKey();
      // only where the page itself has to be read to know more than its address says
      if (
        !key ||
        peekFor === key ||
        started ||
        userHidden ||
        /^(?:video|puzzle|mail|inbox|gdoc|gsheet|gslides|pr|issue|repo|ghfile|notion|wiki|pdf|thread)$/.test(kind)
      ) {
        return;
      }
      peekFor = key;
      let waits = 0,
        looks = 0;
      const here = () => !closed && !started && srcKey() === key;
      const look = async () => {
        if (!here()) {
          return;
        }
        let loading = false;
        try {
          loading = !!src.linkedBrowser?.webProgress?.isLoadingDocument;
        } catch {}
        if (loading && ++waits < 30) {
          setTimeout(look, 350);
          return;
        }
        const url = srcUrl(),
          d = await readDomPage(src.linkedBrowser, url).catch(() => null);
        if (!here()) {
          return;
        }
        if (d?.text) {
          peeked = { key, text: d.text };
          if (linkCache.key !== url) {
            linkCache = { key: url, links: d.links || [], pending: false };
          }
          renderEmpty();
        }
        if (++looks < 2 && !whatIsThis(pageNow()).kind) {
          setTimeout(look, 2500);
        } // some sites fill in their facts late
      };
      setTimeout(look, 120);
    }
    function renderEmpty() {
      if (!logEl || started || logEl.querySelector(".zia-ai-msg")) {
        return;
      }
      const old = logEl.querySelector(".zia-ai-empty"),
        now = pageNow();
      if (full) {
        if (!old && !reopening) {
          logEl.append(
            h(
              "div",
              { className: "zia-ai-empty" },
              h("div", { className: "zia-ai-empty-title", textContent: "What would you like to know?" })
            )
          );
        }
        return;
      }
      if (!now) {
        old?.remove();
        return;
      }
      emptyLabel = now.title;
      const it = whatIsThis(now),
        vid = it.kind === "video",
        game = it.kind === "puzzle";
      const ev = it.kind === "event" ? eventOf(now.text) : null,
        evDay = ev && (ev.start.day || ev.start.at.slice(0, 8));
      const g = greetingFor(it, {
        metric: it.kind === "recipe" && inMetric(now.text),
        critic: it.kind === "album" && !!dataLine(now.text || "", "Pitchfork's critic"),
        similar: similarTabs(it).length,
        event: !!ev && evDay >= isoDay(new Date()).replace(/-/g, ""),
      }); // (no calendar button for something that's over)
      const sk = (id, list = SKILLS) => list.find((x) => x.id === id);
      const runItem = (x) => {
        usePage = true; // it's a question about the page, so the page goes with it even if you don't attach pages by default
        if (x.skill) {
          runSkill(sk(x.skill));
        } else if (x.act === "calendar") {
          addToCalendar();
        } else if (x.act === "compare") {
          compareSimilar(it);
        } else {
          submit(x.ask ? { text: x.text, web: x.web } : { text: x.text, label: x.label });
        }
      };
      const items = g.items
        ? g.items.map((x) => ({
            label: x.skill ? sk(x.skill).name : x.label,
            ico: x.web ? "globe" : x.act === "calendar" ? "calendar" : x.act === "compare" ? "tabs" : "spark",
            tip: x.web ? "Searches the web for this question" : x.text || "",
            run: () => runItem(x),
          }))
        : vid
          ? [sk("yt-summarize", YT_SKILLS), sk("yt-moments", YT_SKILLS), sk("yt-tldr", YT_SKILLS)].map((x) => ({
              label: x.name,
              run: () => runSkill(x),
            }))
          : game
            ? [
                {
                  label: "Give me a hint",
                  run: () =>
                    submit({
                      text: "Give me a hint for this puzzle, without telling me the answer.",
                      label: "Give me a hint",
                    }),
                },
                {
                  label: "How am I doing?",
                  run: () =>
                    submit({
                      text: "Look at the board and tell me how I'm doing on this puzzle so far, without giving away the answer.",
                      label: "How am I doing?",
                    }),
                },
                {
                  label: "Explain the rules",
                  run: () => submit({ text: "Explain the rules of this game briefly.", label: "Explain the rules" }),
                },
              ]
            : [];
      for (const c of store.skills().slice(0, 2)) {
        items.push({ label: c.name, run: () => runSkill({ ...c, custom: true }) });
      }
      const sig = JSON.stringify([g.title, items.map((x) => x.label)]);
      if (old?._sig !== sig) {
        // the same greeting isn't drawn (and animated) again
        const el = h(
          "div",
          { className: "zia-ai-empty" },
          h("div", { className: "zia-ai-empty-title", textContent: g.title }),
          h(
            "div",
            { className: "zia-ai-suggest" },
            ...items.map((x, i) =>
              h(
                "button",
                {
                  className: "zia-ai-sugg",
                  type: "button",
                  title: x.tip || "",
                  style: `animation-delay: ${90 + i * 55}ms`,
                  onclick: () => {
                    if (!busy) {
                      x.run();
                    }
                  },
                },
                icon(x.ico || "spark"),
                h("span", { textContent: x.label })
              )
            )
          )
        );
        el._sig = sig;
        if (old) {
          old.replaceWith(el);
        } else {
          logEl.append(el);
        }
      }
      peekPage(it.kind);
    }

    // The header buttons open small dropdowns: the layout button (History, Skills) and the model picker (models + the
    // effort slider). History, Skills, the model manager and the setup guide open as full-size sheets (they have lists to scroll).
    const onHMenuDown = (e) => {
      if (hmenuEl && !hmenuEl.contains(e.target) && !e.target.closest?.(".zia-ai-layout, .zia-ai-modelbtn")) {
        closeHMenu();
      }
    };
    function closeHMenu() {
      if (!hmenuEl) {
        return;
      }
      closeCard(hmenuEl);
      hmenuEl = null;
      hmenuKind = "";
      panel?.querySelectorAll(".zia-ai-layout, .zia-ai-modelbtn").forEach((b) => b.classList.remove("zia-ai-open"));
      document.removeEventListener("pointerdown", onHMenuDown, true);
    }
    function showHMenu(kind, btnSel, cls, ...items) {
      closePop();
      closeSheet();
      hmenuEl = h("div", { className: "zia-ai-hmenu " + cls }, ...items);
      hmenuKind = kind;
      panel.append(hmenuEl);
      panel.querySelector(btnSel)?.classList.add("zia-ai-open");
      setTimeout(() => {
        if (hmenuEl) {
          document.addEventListener("pointerdown", onHMenuDown, true);
        }
      }, 0);
    }
    const menuChoice = (ico, label, detail, fn, active) =>
      h(
        "button",
        {
          className: "zia-ai-menu-choice" + (active ? " zia-ai-active" : ""),
          onclick: () => {
            closeHMenu();
            fn();
          },
        },
        ico ? icon(ico) : h("span", { className: "zia-ai-ico-gap" }),
        h(
          "span",
          { className: "zia-ai-menu-choice-main" },
          h("span", { className: "zia-ai-menu-choice-title", textContent: label }),
          ...(detail ? [h("span", { className: "zia-ai-menu-choice-sub", textContent: detail })] : [])
        )
      );
    function openHeaderMenu() {
      if (hmenuKind === "layout") {
        closeHMenu();
        return;
      }
      closeHMenu();
      showHMenu(
        "layout",
        ".zia-ai-layout",
        "zia-ai-lmenu",
        menuChoice("history", "Chat history", "Search, reopen, or delete saved chats", () => openHistory()),
        menuChoice("spark", "Skills", "Choose or edit saved prompts", () => openSkills()),
        menuChoice(
          "memory",
          "Memory",
          IS_PRIVATE
            ? "Not used in private windows"
            : memoryOn()
              ? memChat
                ? "What it remembers about you and pages you've read"
                : "Paused in this chat"
              : "Off. Have it remember you and what you've read",
          () => openMemory()
        )
      );
    }

    // ----- effort slider: how much work the model puts into an answer -----
    const effortHint = (v) => {
      if (provider() === "apple") {
        return [
          "Quick, short answers.",
          "One careful pass. The answer is as long as the question needs.",
          "Reads long pages in full, drafts an answer, then fact-checks it against the page. Slower.",
          "The same, and reads more: links, attachments and long pages. Slowest.",
        ][v - 1];
      }
      const base = ["Quick, short answers.", "Balanced answers.", "Thorough answers.", "The most careful answers."][
        v - 1
      ];
      const p = provider();
      const extra =
        p === "apple"
          ? [
              "",
              "",
              " Reads the whole page in parts first, so it takes longer.",
              " Reads the whole page, drafts an answer, then refines it. Slowest.",
            ][v - 1]
          : p === "gemini" || (p === "anthropic" && claudeThinkingStyle(model()) !== "none") || takesReasoning()
            ? ["", " Thinks a little.", " Thinks harder.", " Thinks the longest."][v - 1]
            : "";
      return base + extra;
    };
    function effortControl() {
      const val = h("span", { className: "zia-ai-eff-val" });
      const hint = h("div", { className: "zia-ai-eff-hint" });
      const slider = h("input", {
        className: "zia-ai-eff-range",
        type: "range",
        min: "1",
        max: "4",
        step: "1",
        value: String(effort()),
      });
      const paint = () => {
        const v = +slider.value;
        val.textContent = EFFORT_NAMES[v - 1];
        hint.textContent = effortHint(v);
      };
      slider.addEventListener("input", paint); // the label follows the thumb…
      slider.addEventListener("change", () => setPref("effort", slider.value)); // …and the setting is saved when you let go
      paint();
      return h(
        "div",
        { className: "zia-ai-eff" },
        h("div", { className: "zia-ai-eff-top" }, h("span", { textContent: "Effort" }), val),
        slider,
        h("div", { className: "zia-ai-eff-ticks" }, ...EFFORT_NAMES.map((n) => h("span", { textContent: n }))),
        hint
      );
    }

    // ----- model picker -----
    // Under each cloud model: what the sidebar has sent it today, out of the daily limit once Google has stated one (see "Usage").
    const fmtTok = (n) =>
      n < 1000 ? String(n) : n < 1e6 ? `${+(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}K` : `${+(n / 1e6).toFixed(1)}M`;
    function usageLines(m, d) {
      const scope = usageScope(m) + ":",
        gem = m.type === "gemini",
        id = gem ? exactModel(m) : m.model;
      // "Newest Flash" and the like: the models it used today, and the others of its kind (another entry may have used the same quota)
      const exact = !gem || /^gemini-/.test(id),
        kind = /^(flash-lite|pro)$/.test(id) ? id : "flash";
      const ofKind = (k) =>
        (k.slice(scope.length).match(/^gemini-\d+(?:\.\d+)?-(flash-lite|flash|pro)(?:-|$)/) || [])[1] === kind;
      const keys = exact
        ? [scope + id]
        : [...new Set([...Object.keys(d.models), ...Object.keys(d.limits)])].filter(
            (k) => k.startsWith(scope) && (d.models[k]?.via?.includes(m.id) || ofKind(k))
          );
      const line = (text, cls) =>
        h("span", { className: "zia-ai-usage-line" + (cls ? " " + cls : ""), textContent: text });
      const bar = (f, cls) => {
        const fill = h("span", { className: "zia-ai-usage-fill" + (cls ? " " + cls : "") });
        fill.style.width = `${Math.min(100, Math.max(3, f * 100))}%`;
        return h("span", { className: "zia-ai-usage-bar" }, fill);
      };
      const out = [];
      for (const k of keys.sort((a, b) => (d.models[b]?.req || 0) - (d.models[a]?.req || 0)).slice(0, 2)) {
        const u = d.models[k],
          l = d.limits[k] || {},
          name = exact ? "" : k.slice(scope.length) + ": ";
        if (l.zero) {
          out.push(
            line(
              name +
                (l.free
                  ? "Not in your free tier: Google gives this key no quota for it"
                  : "Google gives this key no quota for it"),
              "zia-ai-u-full"
            )
          );
          continue;
        }
        const req = u?.req || 0,
          tokens = (u?.in || 0) + (u?.out || 0),
          lim = l.rpd > 0 ? l.rpd : 0;
        const cls = lim && req >= lim ? "zia-ai-u-full" : lim && req >= lim * 0.8 ? "zia-ai-u-warn" : "";
        let text =
          !req && !lim
            ? "No requests today"
            : `${req}${lim ? ` of ${lim}` : ""} request${lim || req !== 1 ? "s" : ""} today`;
        if (lim && req >= lim) {
          text = `Daily limit reached (${lim} requests)${gem ? ` · resets in ${waitText(untilPacificMidnight())}` : ""}`;
        } else if (tokens) {
          text += ` · ${fmtTok(tokens)} tokens`;
        }
        out.push(line(name + text, cls));
        if (lim) {
          out.push(bar(req / lim, cls));
        }
      }
      return out.length ? out : [line("No requests today")];
    }
    function openModelMenu() {
      if (hmenuKind === "models") {
        closeHMenu();
        return;
      }
      closeHMenu();
      const cur = activeModel(),
        models = allModels(),
        slots = [];
      const choices = models.map((m) => {
        const el = menuChoice(
          m.id === cur.id ? "check" : null,
          m.name,
          modelSub(m),
          () => pickModel(m),
          m.id === cur.id
        );
        if (usageCounted(m)) {
          const slot = h("span", {
            className: "zia-ai-usage",
            title:
              m.type === "gemini"
                ? "What this sidebar has sent since midnight Pacific time, when Google's daily limits reset. Other apps using the same key aren't counted."
                : "What this sidebar has sent since midnight. Other apps using the same key aren't counted.",
          });
          el.querySelector(".zia-ai-menu-choice-main").append(slot);
          slots.push([m, slot]);
        }
        return el;
      });
      const fill = (d) => {
        for (const [m, slot] of slots) {
          slot.replaceChildren(...usageLines(m, d));
        }
      };
      fill(usage.now());
      if (slots.length) {
        usage.read().then(fill);
      } // and what other windows have sent
      showHMenu(
        "models",
        ".zia-ai-modelbtn",
        "zia-ai-mmenu",
        ...choices,
        // macOS 27 has its own server, and only its terms stand between you and using it
        ...(cur.builtin && fmStateWas === "terms"
          ? [
              menuChoice("spark", "Use it without AFM Server…", "One command in Terminal, once", () =>
                openOnboarding("apple")
              ),
            ]
          : []),
        h("div", { className: "zia-ai-menu-rule" }),
        effortControl(),
        h("div", { className: "zia-ai-menu-rule" }),
        ...(models.some((m) => m.type === "gemini")
          ? [
              menuChoice(
                "gauge",
                "Gemini usage and limits",
                "Google's own figures in AI Studio, other apps included",
                () => openLink(GEMINI_USAGE_URL)
              ),
            ]
          : []),
        menuChoice("plus", "Add or manage models…", "Gemini, Ollama, LM Studio, OpenRouter…", () => openModels())
      );
    }
    // the model applies to the next message; it is shared by every chat and window
    function pickModel(m) {
      setPref("activemodel", m.id);
      refreshModel();
      focusInput();
      if (provider() === "apple") {
        ensureAfm();
      }
    }
    function refreshModel() {
      if (!modelBtnEl) {
        return;
      }
      const m = activeModel();
      // its logo stands for it; its name is in the tip and the menu. A star for one whose maker isn't known
      const iconEl = modelBtnEl.querySelector(".zia-ai-modelicon");
      const logo = m.noModel ? "plus" : logoFor(m) || "spark";
      if (iconEl.dataset.logo !== logo) {
        iconEl.dataset.logo = logo;
        iconEl.replaceChildren(LOGOS[logo] ? logoSvg(logo) : icon(logo));
        bump(
          iconEl,
          [
            { opacity: 0, transform: "translateY(4px)" },
            { opacity: 1, transform: "none" },
          ],
          220
        );
      }
      modelBtnEl.title = m.noModel
        ? "Choose a model to start chatting."
        : `Model: ${m.name} (${m.model}). Click to switch.`;
      modelBtnEl.setAttribute("aria-label", m.noModel ? "Choose a model" : `Model: ${m.name}`);
    }
    async function saveModel(entry) {
      const cur = store.models();
      const isNew = !cur.some((x) => x.id === entry.id);
      await store.saveModels(isNew ? [...cur, entry] : cur.map((x) => (x.id === entry.id ? entry : x)));
      if (isNew) {
        setPref("activemodel", entry.id);
      } // a model you just added is the one you want to try
      refreshModel();
    }

