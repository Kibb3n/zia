    // ----- setup guide (first run, and "Run setup again" in the mod's settings) -----
    // A short, friendly walk-through: welcome, pick an AI, how hard it should think, done. Apple Intelligence is offered on a Mac only.
    function openOnboarding(start) {
      const body = h("div", { className: "zia-ai-sheet-body zia-ai-onb" });
      openSheet("", body);
      sheetEl.dataset.onb = "1";
      sheetEl.classList.add("zia-ai-onb-sheet");
      sheetEl.prepend(h("div", { className: "zia-ai-onb-aura" }));
      const dotsEl = h("div", { className: "zia-ai-onb-steps" }, ...[0, 1, 2, 3].map(() => h("i")));
      body.before(dotsEl); // outside the body, so the active dot can stretch smoothly from step to step
      let stage = 0;
      const show = (n, ...kids) => {
        body.dataset.dir = n < stage ? "back" : "fwd";
        stage = n;
        [...dotsEl.children].forEach((d, i) => {
          d.className = i === n ? "on" : i < n ? "done" : "";
        });
        body.replaceChildren(...kids);
        body.scrollTop = 0;
      };
      const hero = (t) => h("h1", { className: "zia-ai-onb-hero", textContent: t });
      const sub = (t) => h("p", { className: "zia-ai-onb-sub", textContent: t });
      const btn = (label, fn, primary) =>
        h("button", { className: "zia-ai-btn" + (primary ? " zia-ai-primary" : ""), textContent: label, onclick: fn });
      const ghost = (label, fn) => h("button", { className: "zia-ai-onb-ghost", textContent: label, onclick: fn });
      const nav = (...b) => h("div", { className: "zia-ai-onb-nav" }, ...b);
      const mark = () => h("div", { className: "zia-ai-onb-mark" }, icon("chat"));
      const tile = (ico) => h("span", { className: "zia-ai-onb-tile" }, icon(ico));
      const ptile = (key) => {
        const t = h("span", { className: "zia-ai-onb-tile zia-ai-logo" }, key === "+" ? icon("plus") : logoSvg(key));
        if (LOGOS[key]?.c) {
          t.style.color = LOGOS[key].c;
        }
        return t;
      };
      const row = (ico, title, text) =>
        h(
          "div",
          { className: "zia-ai-onb-row" },
          tile(ico),
          h("div", {}, h("b", { textContent: title }), h("span", { textContent: text }))
        );
      const card = (key, title, text, fn, badge) =>
        h(
          "button",
          { className: "zia-ai-onb-card", onclick: fn },
          ptile(key),
          h(
            "span",
            { className: "zia-ai-onb-card-text" },
            h("b", {}, title, ...(badge ? [h("em", { textContent: badge })] : [])),
            h("span", { textContent: text })
          ),
          icon("chev")
        );
      const added = () =>
        store.models().length
          ? [
              h("div", {
                className: "zia-ai-note zia-ai-onb-added",
                textContent:
                  "Added: " +
                  store
                    .models()
                    .map((m) => m.name)
                    .join(", "),
              }),
            ]
          : [];
      let pickStep, afmStep, prefsStep, doneStep, modelAddedStep;

      const welcome = () =>
        show(
          0,
          mark(),
          hero(full ? "Before your first chat" : "Meet your new sidebar"),
          sub(
            full
              ? "Choose the AI that answers. Your question is kept for when you're done."
              : "Chat with any page, right next to it. Summarize, fact-check or dig deeper without leaving the tab."
          ),
          h(
            "div",
            { className: "zia-ai-onb-rows" },
            full
              ? row("page", "Works on pages too", `${SHORTCUT} opens a chat beside the page you're on.`)
              : row("page", "Knows the page you're on", "Drag in tabs, files or selected text for more context."),
            row("globe", "Looks things up", "Press the globe to search the web, with sources. Chat in the address bar starts with it on."),
            row(
              "spark",
              "Your AI, your choice",
              HAS_APPLE
                ? "Private on your Mac, or Gemini, Claude and GPT."
                : "Gemini, Claude, GPT or a model on this computer. Switch any time."
            )
          ),
          nav(
            ghost("Skip for now", () => closeSheet()),
            btn("Let's go", () => pickStep(), true)
          )
        );

      pickStep = () => {
        const again = () => pickStep();
        const preset = (pr) => () => renderCustomForm(body, null, (entry) => modelAddedStep(entry), again, pr);
        const haveOne = HAS_APPLE || store.models().length > 0;
        show(
          1,
          hero("Who do you want to chat with?"),
          sub("Pick one to start. You can add more and switch any time."),
          h(
            "div",
            { className: "zia-ai-onb-cards" },
            ...(HAS_APPLE
              ? [
                  card(
                    "apple",
                    "Apple Intelligence",
                    "Private and free. Runs on this Mac and nothing leaves it.",
                    () => afmStep(),
                    "On your Mac"
                  ),
                ]
              : []),
            card(
              "gemini",
              "Google Gemini",
              "Fast and capable. Needs a free API key from Google AI Studio.",
              () => renderGeminiForm(body, null, (entry) => modelAddedStep(entry), again),
              HAS_APPLE ? "" : "Easiest start"
            ),
            card(
              "claude",
              "Claude",
              "Connect with an Anthropic API key and pick from your Claude models.",
              preset(CLAUDE_PRESET)
            ),
            card(
              "openai",
              "OpenAI · ChatGPT API",
              "Use an OpenAI platform API key and list the models it can use.",
              preset(OPENAI_PRESET)
            ),
            card(
              "deepseek",
              "DeepSeek",
              "A ready-to-go DeepSeek API setup with model discovery.",
              preset(DEEPSEEK_PRESET)
            ),
            card(
              "ollama",
              "Ollama",
              `Run models locally on ${THIS_DEVICE}. No cloud API key needed.`,
              preset(OLLAMA_PRESET),
              "Private"
            ),
            card("+", "Something else", "LM Studio, OpenRouter, or any OpenAI-compatible server.", preset(undefined))
          ),
          ...added(),
          nav(
            ghost("Back", welcome),
            haveOne ? btn("Continue", () => prefsStep(), true) : ghost("Skip for now", () => closeSheet())
          )
        );
      };

      modelAddedStep = (entry) =>
        show(
          1,
          h("div", { className: "zia-ai-onb-check" }, icon("check")),
          hero(`${entry.name} is ready`),
          sub("Add another if you like. You can switch models any time from the top of the sidebar."),
          ...added(),
          nav(
            ghost("Add another", () => pickStep()),
            btn("Continue", () => prefsStep(), true)
          )
        );

      afmStep = async () => {
        // only reachable on a Mac
        const fm = pref("appleengine", "auto") === "afm" ? "none" : await fmState(true);
        const use = nav(
          ghost("Back", () => pickStep()),
          btn(
            "Use Apple Intelligence",
            () => {
              setPref("activemodel", "apple");
              refreshModel();
              afmOkAt = 0;
              ensureAfm();
              prefsStep();
            },
            true
          )
        );
        if (fm === "ready") {
          // macOS 27 with Apple's terms accepted: nothing to set up
          show(
            1,
            ptile("apple"),
            hero("Apple Intelligence"),
            sub(
              "It's built into this Mac and ready to use. There's nothing to install, and nothing leaves your computer."
            ),
            use
          );
          return;
        }
        if (fm === "terms") {
          show(
            1,
            ptile("apple"),
            hero("One step for Apple Intelligence"),
            sub(
              "It's built into this Mac, with nothing to install. Apple asks you to accept its terms once first: run this in Terminal (it asks for your Mac's password), read them, and agree if you're happy with them."
            ),
            fmSetup(() => afmStep()),
            h("div", {
              className: "zia-ai-note zia-ai-onb-added",
              textContent: "Already using AFM Server? That keeps working until then.",
            }),
            use
          );
          return;
        }
        // macOS 26, or AFM Server chosen in the settings
        const running = (await afmHealthy()) || (await afmAnswers());
        const st = h(
          "div",
          { className: "zia-ai-onb-status" },
          h("i"),
          h("span", { textContent: running ? "AFM Server is running" : "AFM Server isn't running" })
        );
        st.dataset.kind = running ? "ok" : "bad";
        show(
          1,
          ptile("apple"),
          hero("Apple Intelligence"),
          sub(
            "It runs on your Mac, so nothing leaves your computer. From macOS 27 it's built in. Here it goes through a free app, AFM Server, that waits in your menu bar."
          ),
          h("div", { className: "zia-ai-onb-center" }, st),
          afmSetup(() => afmStep()),
          h("div", {
            className: "zia-ai-note zia-ai-onb-added",
            textContent:
              "Needs a Mac with Apple Silicon and Apple Intelligence turned on. If you changed AFM Server's address or key, set them under Apple Intelligence in Zia's settings.",
          }),
          use
        );
      };

      prefsStep = () =>
        show(
          2,
          hero("How hard should it think?"),
          sub("Quick answers, or slower and more careful ones. You can change this any time from the model menu."),
          effortControl(),
          h(
            "div",
            { className: "zia-ai-onb-callout" },
            tile("globe"),
            h("span", {
              textContent:
                "In the sidebar, web search stays off until you press the globe. Chats you start from the address bar have it on; the globe turns it off.",
            })
          ),
          nav(
            ghost("Back", () => pickStep()),
            btn("Finish", () => doneStep(), true)
          )
        );

      doneStep = () =>
        show(
          3,
          h("div", { className: "zia-ai-onb-check" }, icon("check")),
          hero("You're all set"),
          sub("Here's the short version."),
          h(
            "div",
            { className: "zia-ai-onb-rows" },
            h(
              "div",
              { className: "zia-ai-onb-row" },
              tile("sidebar"),
              h(
                "div",
                {},
                h("b", {}, "Press ", h("kbd", { textContent: SHORTCUT }), " any time"),
                h("span", { textContent: "Shows or hides the sidebar." })
              )
            ),
            row("chat", "Switch models or effort", "Use the pill at the top left."),
            row("drop", "Add context", "Drag in tabs, files or selected text.")
          ),
          nav(
            btn(
              "Start chatting",
              () => {
                closeSheet();
                focusInput();
              },
              true
            )
          )
        );

      if (start === "pick") {
        pickStep();
      } else if (start === "apple") {
        afmStep();
      } else {
        welcome();
      }
    }

    // keepSplit: re-attach the other split pane(s) as locked pills. open() passes false because it
    // re-detects the split itself right after.
    function newChat(keepSplit = true) {
      ctrl?.abort();
      gen++;
      page = null;
      convo = [];
      refs = [];
      queue = [];
      started = false;
      generating = false;
      trail = [];
      puzzleFacts = toldAnswers = "";
      webOfferAt = -99;
      webNoThanks = 0;
      webTurnedOff = false;
      chatId = null;
      chatTitle = "";
      pageRefPromoted = false;
      usePage = !!srcUrl() && bool("attachpage", true);
      skill = null;
      formats = [];
      manage = false;
      webOn = full; // a chat with a tab to itself searches the web unless you turn it off
      memChat = true;
      memAsk = false;
      memFacts = memPages = "";
      refreshMemory(); // memory paused for one chat comes back with the next
      closePop();
      closePicker();
      closeHMenu();
      closeSheet();
      clearNote();
      clearWebStatus();
      if (input) {
        input.value = "";
        autosize();
      }
      logEl.replaceChildren();
      setBusy(false);
      renderEmpty();
      updateTitle();
      renderPills();
      if (keepSplit) {
        const others = members.filter((t) => t !== src && t.linkedBrowser && gBrowser.tabs.includes(t));
        members = [src, ...others];
        others.forEach((t) => addTab(t, true));
      }
      focusInput();
    }

    // Called on any top-level navigation in the source tab (including YouTube's in-page video
    // switches). A different page/video starts a fresh chat (the old one stays in History);
    // otherwise just refresh the page attachment card.
    function refreshAttach() {
      if (closed) {
        return;
      }
      ring?.setIcon(src.image);
      if (!started) {
        renderPills();
        if ((src.label || "") !== emptyLabel) {
          renderEmpty();
        }
      } else {
        updateWebBtn();
      }
    }
    // "Attach the current page automatically" changed in settings: applies right away to a chat that hasn't started
    function applyAttachPref() {
      if (closed || started) {
        return;
      }
      usePage = !!srcUrl() && bool("attachpage", true);
      renderPills();
    }
    // "Summarize automatically" also applies when you move to another page (or video) with the sidebar open, once it has loaded
    function autoSummarizeNav() {
      const mode = pref("autosummarize", "youtube");
      if (
        mode === "false" ||
        closed ||
        !panel ||
        panel.hidden ||
        userHidden ||
        !bool("setupdone", false) ||
        activeModel().noModel
      ) {
        return;
      }
      const key = srcKey();
      if (!srcUrl() || key === lastAutoKey || !(mode === "true" || (mode === "youtube" && isVid()))) {
        return;
      }
      lastAutoKey = key;
      let tries = 0;
      const tick = () => {
        if (closed || srcKey() !== key || started || busy) {
          return;
        }
        let loading = false;
        try {
          loading = !!src.linkedBrowser?.webProgress?.isLoadingDocument;
        } catch {}
        if (loading && ++tries < 25) {
          setTimeout(tick, 400);
          return;
        }
        runSkill(skillsFor(isVid())[0]);
      };
      setTimeout(tick, 600);
    }
    function onNav() {
      if (closed) {
        return;
      }
      const key = srcKey();
      if (key === lastKey) {
        refreshAttach();
        return;
      }
      lastKey = key;
      setTimeout(autoSummarizeNav, 0);
      if (started || convo.length || page) {
        newChat();
      } else {
        usePage = !!srcUrl() && bool("attachpage", true);
        logEl?.querySelector(".zia-ai-empty") && (logEl.replaceChildren(), renderEmpty());
        renderPills();
      }
    }

    function build() {
      if (!full) {
        ensureDock();
      }
      modelBtnEl = h(
        "button",
        {
          className: "zia-ai-modelbtn",
          onclick: (e) => {
            e.stopPropagation();
            openModelMenu();
          },
        },
        h("span", { className: "zia-ai-modelname" }),
        icon("chev")
      );
      const head = h(
        "div",
        { className: "zia-ai-head" },
        h(
          "div",
          { className: "zia-ai-head-left" },
          h(
            "button",
            { className: "zia-ai-icon zia-ai-new", title: "New chat", onclick: () => swapLog(() => newChat()) },
            icon("new")
          ),
          modelBtnEl
        ),
        h(
          "div",
          { className: "zia-ai-head-right" },
          (memBtnEl = h(
            "button",
            { className: "zia-ai-icon zia-ai-membtn", onclick: () => toggleMemChat() },
            icon("memory")
          )),
          h(
            "button",
            {
              className: "zia-ai-icon zia-ai-layout",
              title: "Chat history, Skills and Memory",
              onclick: (e) => {
                e.stopPropagation();
                openHeaderMenu();
              },
            },
            icon(full ? "history" : "sidebar", true),
            icon("chevs")
          ),
          ...(full
            ? []
            : [
                h(
                  "button",
                  {
                    className: "zia-ai-icon zia-ai-close",
                    title: `Hide (${SHORTCUT}), your chat is kept for this tab`,
                    onclick: () => dismiss(),
                  },
                  icon("close")
                ),
              ])
        )
      );
      refreshModel();
      logEl = h("div", { className: "zia-ai-log" });
      cardsEl = h("div", { className: "zia-ai-cards" });
      pillsEl = h("div", { className: "zia-ai-pills" });
      input = h("textarea", { className: "zia-ai-input", rows: 1, placeholder: "Ask a question about this page..." });
      input.addEventListener("input", () => {
        autosize();
        updatePop();
        updateSend();
      });
      input.addEventListener("focus", () => {
        wantFocus = false;
      });
      input.addEventListener("blur", () =>
        setTimeout(() => {
          if (pop && pop.trigger !== "plus") {
            closePop();
          }
        }, 150)
      );
      input.addEventListener("keydown", (e) => {
        if (pop) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            movePop(1);
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            movePop(-1);
            return;
          }
          if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            e.stopPropagation();
            pickPop(pop.sel[pop.idx]);
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            closePop();
            return;
          }
        }
        if (e.key === "Escape" && (sheetEl || hmenuEl)) {
          e.preventDefault();
          closeSheet();
          closeHMenu();
          return;
        }
        if (e.key === "Enter" && !e.isComposing) {
          // default: Enter sends, Shift+Enter adds a line. With "Enter sends" off it is ⌘/Ctrl+Enter that sends.
          const send = bool("entersends", true) ? !e.shiftKey : e.metaKey || e.ctrlKey;
          if (send) {
            e.preventDefault();
            e.stopPropagation();
            submit();
          }
        }
      });
      input.addEventListener("paste", (e) => {
        const fs = [...(e.clipboardData?.files || [])];
        if (fs.length) {
          e.preventDefault();
          addFiles(fs);
        }
      });
      sendBtn = h("button", {
        className: "zia-ai-send",
        onclick: () => (busy && !hasNewContent() ? stop() : submit()),
      });
      sendBtn.addEventListener("mousedown", (e) => e.preventDefault()); // keep typing focus in the box after sending
      const addBtn = h(
        "button",
        {
          className: "zia-ai-icon zia-ai-add",
          title: "Attach files, add tabs, Skills",
          onclick: (e) => {
            e.stopPropagation();
            plusMenu();
          },
        },
        icon("plus")
      );
      webBtnEl = h(
        "button",
        {
          className: "zia-ai-icon zia-ai-webbtn",
          title: "Let the assistant search the internet. Without it, it only uses links on the page you're on.",
          onclick: () => setWeb(!webOn),
        },
        h("span", { className: "zia-ai-web-ico" }, icon("globe", true))
      );
      webBtnEl.setAttribute("aria-label", "Toggle web search");
      webBtnEl.setAttribute("aria-pressed", "false");
      const tabsBtn = h(
        "button",
        {
          className: "zia-ai-icon zia-ai-tabsbtn",
          title: full ? "Add open tabs as context" : "Add tabs and page links as context",
          onclick: (e) => {
            e.stopPropagation();
            if (picker) {
              closePicker();
            } else {
              openPicker("tabs");
            }
          },
        },
        icon("tabs", true)
      );
      const camBtn = h(
        "button",
        { className: "zia-ai-icon zia-ai-cam", title: "Capture this page", onclick: () => addCapture() },
        icon("camera")
      );
      for (const b of [addBtn, tabsBtn, webBtnEl, camBtn]) {
        b.addEventListener("mousedown", (e) => e.preventDefault());
      } // keep typing focus in the box
      composerEl = h(
        "div",
        { className: "zia-ai-composer" },
        cardsEl,
        pillsEl,
        input,
        h(
          "div",
          { className: "zia-ai-row" },
          h("div", { className: "zia-ai-row-left" }, addBtn, tabsBtn, webBtnEl),
          h("div", { className: "zia-ai-row-right" }, ...(full ? [] : [camBtn]), sendBtn)
        )
      );
      ring = makeThinkingRing(composerEl, sendBtn);
      const dropzone = h(
        "div",
        { className: "zia-ai-dropzone" },
        icon("drop"),
        h("span", { textContent: "Drop to add as context" }),
        h("small", { textContent: "Files, tabs or tab groups" })
      );
      // scrolled up while there's more below (an answer still being written, say): a small arrow brings you back down
      const jumpBtn = h(
        "button",
        { className: "zia-ai-jump", type: "button", title: "Jump to latest", onclick: () => scrollDown(true) },
        icon("chev")
      );
      let jumpRaf = 0;
      const updateJump = () => {
        jumpRaf = 0;
        jumpBtn.classList.toggle("zia-ai-show", logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight > 160);
      };
      const queueJump = () => {
        if (!jumpRaf) {
          jumpRaf = requestAnimationFrame(updateJump);
        }
      };
      logEl.addEventListener(
        "scroll",
        () => {
          queueJump();
          hideCite(true);
        },
        { passive: true }
      );
      try {
        new MutationObserver(queueJump).observe(logEl, { childList: true, subtree: true, characterData: true });
      } catch {}
      const footEl = h("div", { className: "zia-ai-foot" }, jumpBtn, composerEl);
      panel = h("div", { className: "zia-ai-panel", hidden: true }, head, logEl, footEl, dropzone);
      // when the message box grows (a long message, attachments), the chat it pushes up stays pinned to the newest message
      let measureTimer = 0,
        footH = -1;
      const measure = () => {
        measureTimer = 0;
        const wait = (input?._settleAt || 0) - performance.now();
        if (wait > 0) {
          measureTimer = setTimeout(measure, wait + 16);
          return;
        } // still growing: once, when it has settled
        const fh = Math.ceil(footEl.getBoundingClientRect().height);
        if (fh === footH) {
          return;
        }
        const grew = footH < 0 ? 0 : Math.max(0, fh - footH);
        footH = fh;
        // the chat has already lost that much height, so it was at the bottom if it is within that much more of it now
        if (logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 80 + grew) {
          scrollDown(false);
        }
      };
      try {
        new ResizeObserver(() => {
          if (!measureTimer) {
            measureTimer = setTimeout(measure, 0);
          }
        }).observe(footEl);
        // a new width breaks the lines elsewhere. Opening counts: hidden, the box has no lines to measure
        let panelW = 0;
        new ResizeObserver(() => {
          const w = panel?.clientWidth || 0;
          if (w && w !== panelW) {
            autosize(true);
          }
          panelW = w;
        }).observe(panel);
      } catch {}
      // drag files, tabs (from the tab strip or Zen's sidebar) or whole tab groups onto the sidebar
      const over = (e) => {
        if (!isDroppable(e)) {
          return;
        }
        e.preventDefault();
        // "copy" matters: a tab drag that ends with dropEffect "none" makes the browser tear the tab out into a new window
        try {
          e.dataTransfer.dropEffect = "copy";
        } catch (err) {}
        panel.classList.add("zia-ai-drop");
      };
      panel.addEventListener("dragenter", over);
      panel.addEventListener("dragover", over);
      panel.addEventListener("dragleave", (e) => {
        if (!panel.contains(e.relatedTarget)) {
          panel.classList.remove("zia-ai-drop");
        }
      });
      panel.addEventListener("drop", async (e) => {
        panel.classList.remove("zia-ai-drop");
        if (!isDroppable(e)) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const dt = e.dataTransfer;
        const { tabs, groups } = tabsFromDrop(dt);
        const files = [...(dt.files || [])];
        for (const g of groups) {
          addGroup(g);
        }
        tabs.forEach((t) => addTab(t)); // cards appear at once and read in parallel
        if (files.length) {
          await addFiles(files);
        }
        if (!tabs.length && !groups.length && !files.length) {
          flashNote("Drop a file, or drag a tab onto the chat.");
        }
        focusInput();
      });
      (host || panelsEl).append(panel);
      playIcons(panel);
      setBusy(false);
    }

    // open an empty chat; the page is attached as a pill, nothing is read or sent until you ask
    function open() {
      if (!panel) {
        build();
      }
      if (provider() === "apple") {
        ensureAfm();
      } // start its server in the background now, so it's ready by the time you've typed
      newChat(false);
      lastKey = srcKey();
      lastAutoKey = lastKey; // this page is handled just below (open), so the navigation hook leaves it alone
      userHidden = false;
      sync();
      focusInput();
      const splitDone = full ? Promise.resolve() : attachSplitTabs(); // grab the other split pane(s), if any
      const mode = pref("autosummarize", "youtube"); // "true" = always, "youtube" = only on videos
      const needSetup = !bool("setupdone", false);
      if (needSetup) {
        setTimeout(() => {
          if (!closed && panel && !panel.hidden && !sheetEl) {
            openOnboarding();
          }
        }, 300);
      } // first run: the setup guide
      if (!needSetup && !activeModel().noModel && srcUrl() && (mode === "true" || (mode === "youtube" && isVid()))) {
        const first = skillsFor(isVid())[0];
        splitDone.then(() => {
          if (!closed && !started && !busy) {
            runSkill(first);
          }
        });
      }
    }

