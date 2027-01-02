    // ----- messages in the log -----
    function userMsg(entry, pageAtt) {
      const chips = [];
      if (pageAtt) {
        chips.push(pill({ label: pageAtt.label, image: pageAtt.image, ico: "page", tip: pageAtt.url }));
      }
      for (const r of entry.refs || []) {
        const skipped = r.pageSource && entry.pageSkipped;
        const el = pill(
          skipped
            ? { ...refMeta(r), tip: "Left out of this message: it doesn't look like it's about this page" }
            : refMeta(r),
          null,
          skipped ? "zia-ai-skipped" : ""
        );
        if (r.pageSource) {
          pagePills.set(entry, el);
        }
        chips.push(el);
      }
      const imgs = (entry.refs || [])
        .filter((r) => r.kind === "image" && r.dataUrl)
        .map((r) => h("img", { className: "zia-ai-sentimg", src: r.dataUrl, title: r.label }));
      const bubble = h("div", { className: "zia-ai-ubub", textContent: entry.label || entry.content });
      const block = h(
        "div",
        { className: "zia-ai-msg zia-ai-ug" },
        ...(imgs.length ? [h("div", { className: "zia-ai-sent" }, ...imgs)] : []),
        ...(chips.length ? [h("div", { className: "zia-ai-sent" }, ...chips)] : []),
        bubble,
        h(
          "div",
          { className: "zia-ai-ug-tools" },
          h(
            "button",
            { className: "zia-ai-icon", title: "Edit message", onclick: () => editMsg(block, entry) },
            icon("edit")
          )
        )
      );
      return block;
    }
    // edit a message you sent: everything after it is dropped and the answer is regenerated
    function editMsg(block, entry) {
      if (busy || block.querySelector(".zia-ai-edit")) {
        return;
      }
      const bubble = block.querySelector(".zia-ai-ubub");
      const ta = h("textarea", { value: entry.label || entry.content, rows: 3 });
      const done = () => {
        editor.remove();
        bubble.hidden = false;
      };
      const save = () => {
        const v = ta.value.trim();
        if (!v) {
          return;
        }
        const i = convo.indexOf(entry);
        if (i < 0) {
          return done();
        }
        convo.length = i + 1; // drop the old answer and everything after
        entry.content = v;
        entry.label = v;
        bubble.textContent = v;
        while (block.nextSibling) {
          block.nextSibling.remove();
        }
        done();
        generate();
      };
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          save();
        }
        if (e.key === "Escape") {
          e.stopPropagation();
          done();
        }
      });
      const editor = h(
        "div",
        { className: "zia-ai-edit" },
        ta,
        h(
          "div",
          { className: "zia-ai-edit-row" },
          h("button", { className: "zia-ai-btn", textContent: "Cancel", onclick: done }),
          h("button", { className: "zia-ai-btn zia-ai-primary", textContent: "Save & resend", onclick: save })
        )
      );
      bubble.hidden = true;
      bubble.after(editor);
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }

    const blockEntry = new WeakMap(); // answer block -> its message in `convo`
    const citesOf = (m) => (m?.numbered ? m.sources : null); // numbered sources behind [1], [2]… citations
    // "Searched “…”" plus a chip per source (numbered when the answer cites them as [n])
    function sourcesRow(m) {
      const src = m?.sources || [],
        qs = m?.queries || [];
      if (!src.length && !qs.length) {
        return null;
      }
      const row = h("div", { className: "zia-ai-sources" });
      if (qs.length) {
        row.append(
          h(
            "span",
            { className: "zia-ai-searched" },
            icon("search"),
            `Searched “${qs[0]}”` + (qs.length > 1 ? ` +${qs.length - 1}` : "")
          )
        );
      }
      src.slice(0, 6).forEach((s, i) => {
        const host = hostOf(s.url);
        const redirect = /vertexaisearch|googleusercontent/.test(host); // Gemini links go through Google; its title is the real domain
        const label = redirect ? s.title || host : host || s.title;
        const fav = redirect
          ? /^[\w.-]+\.[a-z]{2,}$/i.test(s.title || "")
            ? "page-icon:https://" + s.title
            : ""
          : "page-icon:" + s.url;
        row.append(
          citeHover(
            h(
              "a",
              {
                className: "zia-ai-src",
                href: "#",
                style: `animation-delay: ${60 + i * 45}ms`,
                onclick: (e) => {
                  e.preventDefault();
                  hideCite(true);
                  openLink(s.url);
                },
              },
              ...(m.numbered ? [h("b", { textContent: String(i + 1) })] : []),
              ...(fav ? [h("img", { className: "zia-ai-fav", src: fav, onerror: (e) => e.target.remove() })] : []),
              h("span", { textContent: label })
            ),
            s
          )
        );
      });
      if (src.length > 6) {
        row.append(h("span", { className: "zia-ai-searched", textContent: `+${src.length - 6}` }));
      }
      return row;
    }
    const previewLine = (r) =>
      String(r.snippet || r.desc || (r.failed ? "" : r.text) || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 170);
    const seekFn = () =>
      page?.youtube && ytId(page.url) === ytId(srcUrl() || "") ? (s) => seekVideo(src.linkedBrowser, s) : null;
    function actionsRow(block, partial) {
      const mini = (ico, label, fn) =>
        h("button", { className: "zia-ai-mini", title: label, onclick: fn }, icon(ico), label);
      const row = h("div", { className: "zia-ai-actions" });
      row.append(copyBtn(() => blockEntry.get(block)?.content || ""));
      row.append(mini("edit", "Edit", () => editAnswer(block)));
      if (partial) {
        row.append(mini("play", "Resume", () => resume(block)));
      }
      row.append(mini("refresh", "Regenerate", regenerate));
      // a reply, a draft or a rewrite goes straight into the box you're writing in. It's only typed there: sending it stays up to you.
      if (blockEntry.get(block)?.writing && srcUrl()) {
        const b = mini("insert", "Insert", async () => {
          const ok = await insertText(plainOf(sansChanges(blockEntry.get(block)?.content)));
          flashNote(
            ok
              ? "Put it in the box on the page. Check it before you send it."
              : "Click into the box on the page where it should go, then press Insert again."
          );
        });
        b.title = "Insert this where you were typing on the page";
        row.append(b);
      }
      return row;
    }
    function insertText(text) {
      return new Promise((resolve) => {
        if (!mm || !text) {
          resolve(false);
          return;
        }
        const done = (m) => {
          clearTimeout(timer);
          mm.removeMessageListener("zia-ai:inserted", done);
          resolve(!!m?.data?.ok);
        };
        const timer = setTimeout(done, 1500);
        mm.addMessageListener("zia-ai:inserted", done);
        mm.sendAsyncMessage("zia-ai:insert", { text });
      });
    }
    // ----- the event on this page, in your calendar app -----
    // A calendar file made from the site's own data and opened with whatever app you use for those. The app asks before it adds anything.
    async function addToCalendar(text) {
      const ev = eventOf(
        text ||
          (peeked?.key === srcKey() ? peeked.text : (await getPageText(src.linkedBrowser).catch(() => null))?.text)
      );
      if (!ev) {
        flashNote("Couldn't find this event's date on the page.");
        return null;
      }
      try {
        const path = PathUtils.join(PathUtils.tempDir, `event-${Date.now()}.ics`),
          f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        await IOUtils.writeUTF8(path, eventIcs(ev, srcUrl()));
        f.initWithPath(path);
        f.launch();
        setTimeout(() => IOUtils.remove(path, { ignoreAbsent: true }).catch(() => {}), 120000);
        flashNote("Opened in your calendar app. Check it there, then add it.");
        return ev;
      } catch (e) {
        console.warn("[Zia] AI sidebar: couldn't open the calendar file", e);
        flashNote("Couldn't open your calendar app.");
        return null;
      }
    }
    // ----- "Compare with my other tabs" -----
    function similarTabs(it) {
      const re = SAME_KIND[it?.kind];
      if (!re) {
        return [];
      }
      const mine = new Set(ltokens(it.name)),
        here = (srcUrl() || "").split(/[?#]/)[0];
      return webTabs()
        .filter((t) => wsOf(t) === wsOf(src) && re.test(tabUrl(t)) && tabUrl(t).split(/[?#]/)[0] !== here)
        .filter((t) => it.kind === "album" || ltokens(t.label).some((w) => w.length > 3 && mine.has(w)))
        .slice(0, 4); // two products only when their names share a word ("headphones")
    }
    function compareSimilar(it) {
      const tabs = similarTabs(it);
      if (!tabs.length) {
        flashNote("Those tabs are closed now.");
        return;
      }
      tabs.forEach((t) => addTab(t));
      submit({
        text:
          it.kind === "album"
            ? "Compare this album with the ones in my other tabs: how they're rated and how they differ."
            : "Compare this product with the ones in my other tabs. Which is better for whom?",
      });
    }
    // Apple's own server is on this Mac but its terms haven't been accepted. That has to be done by hand, once, in Terminal.
    function fmSetup(onReady) {
      const said = h("span", { className: "zia-ai-note" });
      const check = h("button", {
        className: "zia-ai-btn",
        textContent: "Check again",
        onclick: async () => {
          check.disabled = true;
          said.textContent = "Checking…";
          const s = await fmState(true);
          check.disabled = false;
          if (s !== "ready") {
            said.textContent = "Not yet: Apple's terms still aren't accepted.";
            return;
          }
          afmOkAt = 0;
          said.textContent = "Ready.";
          onReady?.();
        },
      });
      return h(
        "div",
        { className: "zia-ai-cmd" },
        h(
          "div",
          { className: "zia-ai-cmd-line" },
          h("code", { textContent: "sudo fm license" }),
          copyBtn(() => "sudo fm license")
        ),
        h(
          "div",
          { className: "zia-ai-cmd-row" },
          h("button", {
            className: "zia-ai-btn",
            textContent: "Open Terminal",
            onclick: () => runTool("/usr/bin/open", ["-a", "Terminal"]).catch(() => {}),
          }),
          check,
          said
        )
      );
    }
    const fmTermsNote = (orAfmServer = true) =>
      h(
        "div",
        { className: "zia-ai-note zia-ai-fmterms" },
        h("div", {
          textContent:
            "Apple Intelligence is built into your version of macOS, but Apple asks you to accept its terms once before other apps can use it. Run this in Terminal (it asks for your Mac's password), read the terms, and agree if you're happy with them:",
        }),
        fmSetup(() => {
          if (!busy) {
            regenerate();
          }
        }),
        ...(orAfmServer ? [afmInstead()] : [])
      );
    // Private Cloud Compute's helper (10b-apple-pcc.js) has to be put in place by hand, once
    async function pccNote() {
      const line = await pccSetupLine();
      const said = h("span", { className: "zia-ai-note" });
      return h(
        "div",
        { className: "zia-ai-note zia-ai-fmterms" },
        h("div", {
          textContent:
            "Apple only allows its Private Cloud Compute model from Terminal. Paste this there once and press Return: it saves a small script that Zia opens in a hidden Terminal window when you ask this model something. The window closes 10 minutes after your last question, or when Zen quits.",
        }),
        h(
          "div",
          { className: "zia-ai-cmd" },
          h("div", { className: "zia-ai-cmd-line" }, h("code", { textContent: line }), copyBtn(() => line)),
          h(
            "div",
            { className: "zia-ai-cmd-row" },
            h("button", {
              className: "zia-ai-btn",
              textContent: "Open Terminal",
              onclick: () => runTool("/usr/bin/open", ["-a", "Terminal"]).catch(() => {}),
            }),
            h("button", {
              className: "zia-ai-btn",
              textContent: "Done, try again",
              onclick: async () => {
                if (!(await pccHelperReady())) {
                  said.textContent = "Not yet: the script isn't there.";
                } else if (!busy) {
                  regenerate();
                }
              },
            }),
            said
          )
        ),
        h("div", {
          textContent:
            "Your questions, and what's attached to them, go to Apple's servers. Apple's terms for its fm tool limit using its models from other software, so read them and decide whether this is for you.",
        })
      );
    }
    // With Apple's terms still to be accepted, AFM Server does as well, for whoever has it already
    function afmInstead() {
      const box = h("div", { className: "zia-ai-afm-instead", hidden: true });
      afmApp().then((path) => {
        if (!path) {
          return;
        }
        box.hidden = false;
        box.append(
          h("div", { textContent: "Or carry on with AFM Server, which is on this Mac but isn't running:" }),
          afmSetup(() => {
            if (!busy) {
              regenerate();
            }
          })
        );
      });
      return box;
    }
    // AFM Server is what Apple Intelligence needs here, and it isn't running. It's the user's app, so nothing opens it behind their
    // back: this says what's wanted, offers to open it now, and shows how to have it there every time.
    //   onReady: its server answers. main: opening it is the one thing to do here, so its button is the filled one
    function afmSetup(onReady, main = false) {
      const box = h("div", { className: "zia-ai-cmd zia-ai-afmsetup" });
      const said = h("span", { className: "zia-ai-note" });
      const check = async () => {
        afmOkAt = 0;
        said.textContent = "Checking…";
        if ((await afmHealthy()) || (await afmAnswers())) {
          said.textContent = "It's running.";
          onReady?.();
          return;
        }
        said.textContent = "Not running yet.";
        fill(); // (it may have been installed meanwhile)
      };
      const button = (text, onclick, first = false) =>
        h("button", { className: "zia-ai-btn" + (first ? " zia-ai-primary" : ""), textContent: text, onclick });
      const step = (n, ...what) =>
        h("div", { className: "zia-ai-afm-step" }, h("i", { textContent: n }), h("span", {}, ...what));
      const fill = async () => {
        const path = await afmApp();
        if (!path) {
          box.replaceChildren(
            step(1, "Download AFM Server (free) and move it to your Applications folder."),
            step(2, "Open it once. A lightning bolt appears in the menu bar."),
            step(3, "Add it to your login items, so it's there whenever you are."),
            h(
              "div",
              { className: "zia-ai-cmd-row" },
              button("Get AFM Server", () => openLink(AFM_RELEASES), main),
              button("Check again", check),
              said
            )
          );
          return;
        }
        const open = button("Open AFM Server", async () => {
          open.disabled = true;
          said.textContent = "Opening it…";
          const up = await startAfm();
          open.disabled = false;
          said.textContent = up ? "It's running." : "It opened, but its server isn't answering yet.";
          if (up) {
            onReady?.();
          }
        }, main);
        const always = h("input", { type: "checkbox", checked: opensAfm() });
        always.addEventListener("change", () => {
          try {
            Services.prefs.setBoolPref(PREF + OPEN_AFM, always.checked);
          } catch (e) {
            console.warn("[Zia] AI sidebar: couldn't save that", e);
          }
        });
        box.replaceChildren(
          h("div", { className: "zia-ai-cmd-row" }, open, button("Check again", check), said),
          h(
            "div",
            { className: "zia-ai-afm-tip" },
            h("b", { textContent: "Have it ready every time" }),
            h("span", {
              textContent:
                "Add AFM Server under Open at Login, in System Settings. It then starts with your Mac, and nothing has to open it for you.",
            }),
            button("Open Login Items…", () =>
              runTool("/usr/bin/open", ["x-apple.systempreferences:com.apple.LoginItems-Settings.extension"]).catch(
                () => {}
              )
            )
          ),
          h("label", { className: "zia-ai-afm-always" }, always, "Or let the sidebar open it when it's needed")
        );
      };
      fill();
      return box;
    }
    const afmNote = () =>
      h(
        "div",
        { className: "zia-ai-note zia-ai-afm" },
        h("div", { textContent: "Apple Intelligence goes through AFM Server on this Mac, and it isn't running." }),
        afmSetup(() => {
          if (!busy) {
            regenerate();
          }
        }, true)
      );
    // edit an answer in place: your edit becomes what the model sees on the next turn
    function editAnswer(block) {
      const entry = blockEntry.get(block);
      if (busy || !entry || block.querySelector(".zia-ai-edit")) {
        return;
      }
      const answerEl = block.querySelector(".zia-ai-answer");
      const ta = h("textarea", { value: entry.content, rows: 8 });
      const actions = block.querySelector(".zia-ai-actions");
      const done = () => {
        editor.remove();
        answerEl.hidden = false;
        if (actions) {
          actions.hidden = false;
        }
      };
      const save = () => {
        const v = ta.value.trim();
        if (!v) {
          return;
        }
        entry.content = v;
        entry.partial = false;
        const { text } = extractActions(v);
        renderMd(answerEl, text, seekFn(), Infinity, citesOf(entry));
        block.querySelector(".zia-ai-mini[title=Resume]")?.remove();
        done();
        saveChat();
      };
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          done();
        }
      });
      const editor = h(
        "div",
        { className: "zia-ai-edit" },
        ta,
        h(
          "div",
          { className: "zia-ai-edit-row" },
          h("button", { className: "zia-ai-btn", textContent: "Cancel", onclick: done }),
          h("button", { className: "zia-ai-btn zia-ai-primary", textContent: "Save", onclick: save })
        )
      );
      answerEl.hidden = true;
      if (actions) {
        actions.hidden = true;
      }
      answerEl.after(editor);
      ta.focus();
    }

    // a proposal from "@Tabs": nothing happens until you press Apply
    function actionCard(actions) {
      const lines = [],
        runs = [];
      const byId = (id) => tabSnap[Number(id) - 1];
      for (const a of actions) {
        if (a.type === "close") {
          const ts = (a.ids || []).map(byId).filter((t) => t && !t.pinned && t !== src);
          if (ts.length) {
            lines.push([
              "close",
              `Close ${ts.length} tab${ts.length > 1 ? "s" : ""}`,
              `${ts
                .slice(0, 4)
                .map((t) => t.label)
                .join(", ")}${ts.length > 4 ? "…" : ""}`,
            ]);
            runs.push(() => ts.forEach((t) => gBrowser.removeTab(t)));
          }
        } else if (a.type === "group") {
          const ts = (a.ids || []).map(byId).filter(Boolean);
          if (ts.length) {
            lines.push([
              "folder",
              `Group ${ts.length} tab${ts.length > 1 ? "s" : ""} as “${String(a.name || "Group").slice(0, 40)}”`,
              `${ts
                .slice(0, 6)
                .map((t) => shortName(t.label, 40))
                .join(", ")}${ts.length > 6 ? "…" : ""}`,
            ]);
            runs.push(() => {
              const on = ts.filter((t) => t.isConnected);
              if (on.length) {
                gBrowser.addTabGroup(on, { label: String(a.name || "Group").slice(0, 40), insertBefore: on[0] });
              }
            });
          } // (Zen needs to be told where the group goes)
        } else if (a.type === "open") {
          const us = (a.urls || []).filter((u) => /^https?:\/\//.test(u)).slice(0, 10);
          if (us.length) {
            lines.push([
              "globe",
              `Open ${us.length} link${us.length > 1 ? "s" : ""}`,
              `${us.slice(0, 3).map(hostOf).join(", ")}${us.length > 3 ? "…" : ""}`,
            ]);
            runs.push(() => us.forEach(openLink));
          }
        } else if (a.type === "switch") {
          const t = byId(a.id);
          if (t) {
            lines.push(["tabs", "Switch to a tab", t.label]);
            runs.push(() => {
              gBrowser.selectedTab = t;
            });
          }
        }
      }
      if (!runs.length) {
        return null;
      }
      const apply = h("button", {
        className: "zia-ai-btn zia-ai-primary",
        textContent: "Apply",
        onclick: () => {
          apply.disabled = true;
          let ok = true;
          for (const r of runs) {
            try {
              r();
            } catch (e) {
              ok = false;
              console.warn("[Zia] AI sidebar: tab action failed", e);
            }
          }
          apply.textContent = ok ? "Done" : "Some actions failed";
        },
      });
      return h(
        "div",
        { className: "zia-ai-act" },
        h(
          "ul",
          {},
          ...lines.map(([ico, what, which]) =>
            h(
              "li",
              {},
              h("span", { className: "zia-ai-act-icon" }, icon(ico)),
              h("span", { className: "zia-ai-act-text" }, h("b", { textContent: what }), h("span", { textContent: which }))
            )
          )
        ),
        h("div", { className: "zia-ai-act-row" }, apply)
      );
    }

    // ----- queued messages (typed while an answer is still streaming) -----
    function renderQueue() {
      logEl?.querySelectorAll(".zia-ai-queued").forEach((n) => n.remove());
      for (const q of queue) {
        logEl.append(
          h(
            "div",
            { className: "zia-ai-queued" },
            h("span", { textContent: q.label }),
            h("button", {
              className: "zia-ai-mini",
              textContent: "Edit",
              title: "Pull this back into the message box",
              onclick: () => {
                queue = queue.filter((x) => x !== q);
                renderQueue();
                refs = [...q.refs.filter((r) => !(r.pageSource && refs.some((x) => x.pageSource))), ...refs];
                skill = q.skill || null;
                formats = q.formats;
                manage = q.manage;
                input.value = q.raw || "";
                autosize();
                renderPills();
                focusInput();
              },
            }),
            h("button", {
              className: "zia-ai-mini",
              textContent: "Send now",
              title: "Stop the current answer and send this now",
              onclick: () => {
                queue = [q, ...queue.filter((x) => x !== q)];
                renderQueue();
                stop(true);
              },
            }),
            h(
              "button",
              {
                className: "zia-ai-mini",
                title: "Remove",
                onclick: () => {
                  queue = queue.filter((x) => x !== q);
                  renderQueue();
                },
              },
              icon("close")
            )
          )
        );
      }
      fitRoom(); // queued messages sit inside the room kept for the answer, so they're in view
    }
    function drainQueue() {
      if (busy || closed || !queue.length) {
        return;
      }
      const next = queue.shift();
      renderQueue();
      dispatch(next);
    }

