    // ----- Memory -----
    async function memDo(cmd) {
      const where = full
        ? "under **Memory** in the menu at the top right"
        : "under **Memory** in the sidebar's menu (the button next to ✕)";
      if (!memoryOn()) {
        return IS_PRIVATE
          ? "Memory isn't used in private windows, so nothing is saved here."
          : cmd.kind === "remember"
            ? `Memory is off, so I'll only keep that in mind for this chat. To have me remember things from one chat to the next, turn on Memory ${where}.`
            : `Memory is off, so I haven't saved anything about you. You can turn it on ${where}.`;
      }
      if (!memChat) {
        return "Memory is paused in this chat, so I haven't changed anything. Turn it back on with the memory button at the top of the chat.";
      }
      if (cmd.kind === "remember") {
        const t = memCap(cmd.text.trim().replace(/[.!]+$/, ""));
        if (MEM_SECRET.test(t)) {
          return "I don't keep passwords, PINs, or card and account numbers in memory.";
        }
        const saved = await memory.change((d) => memAdd(d, [{ text: t }], "you"));
        memJustSaved = saved; // the notice under the answer says so, with Undo
        return saved.length ? `Got it. I'll remember: **${t}**` : `I already remember that: **${t}**`;
      }
      if (cmd.kind === "forget") {
        const gone = await memory.change((d) => {
          const hits = memMatch(d.facts, cmd.text),
            ids = new Set(hits.map((f) => f.id));
          d.facts = d.facts.filter((f) => !ids.has(f.id));
          return hits;
        });
        memJustSaved = gone.map((f) => ({ id: f.id, text: f.text, gone: f })); // the notice says so too, with Undo
        return gone.length
          ? `Done. I've forgotten:\n\n${gone.map((f) => "- " + f.text).join("\n")}`
          : `I couldn't find anything about “${cmd.text}” in what I remember about you. Everything I remember is ${where}.`;
      }
      if (cmd.kind === "forgetall") {
        return `To forget everything, open Memory ${where} and press **Clear all memory**. I don't wipe it from a chat message.`;
      }
      if (cmd.kind === "list") {
        const d = await memory.read(),
          n = d.pages.length;
        return (
          (d.facts.length
            ? `Here's what I remember about you:\n\n${d.facts.map((f) => "- " + f.text).join("\n")}`
            : "I don't remember anything about you yet. Tell me about yourself, or say “remember that…”.") +
          (memoryPages()
            ? `\n\nI also remember ${n} page${n === 1 ? "" : "s"} you've spent time on in the last ${MEM_DAYS} days.`
            : "") +
          ` You can see and change all of it ${where}.`
        );
      }
      return "";
    }
    // Memory is off, and you just said something it would have kept: the answer says so (once a chat) instead of quietly forgetting it. "Turn on"
    // opens Memory, where both switches are explained, and what you said is kept if you do turn it on. "Don't ask" is for good.
    const offersMemory = (u) =>
      !IS_PRIVATE &&
      !memoryOn() &&
      !bool("memorynoask", false) &&
      !u.fromSkill &&
      !u.manage &&
      !logEl?.querySelector(".zia-ai-memoffer") &&
      (memCommand(u.label || u.content)?.kind === "remember" ||
        MEM_ABOUT_ME.test(String(u.label || u.content || "").replace(/[’‘]/g, "'")));
    function memOffer(block, u) {
      const row = h(
        "div",
        { className: "zia-ai-weboffer zia-ai-memoffer" },
        icon("memory"),
        h("span", {
          className: "zia-ai-weboffer-text",
          textContent: "Memory is off",
          title: "Memory is off, so what you said about yourself won't be remembered in other chats",
        }),
        h("button", {
          className: "zia-ai-weboffer-go",
          type: "button",
          textContent: "Turn on…",
          title: "See what Memory keeps, and turn it on",
          onclick: () =>
            openMemory(() => {
              row.remove();
              keepNow(u, block);
            }),
        }),
        h("button", {
          className: "zia-ai-mini",
          type: "button",
          textContent: "Don't ask",
          onclick: () => {
            try {
              Services.prefs.setBoolPref(PREF + "memorynoask", true);
            } catch {}
            row.remove();
          },
        })
      );
      return row;
    }
    // what you said just before turning Memory on
    async function keepNow(u, block) {
      const cmd = memCommand(u.label || u.content);
      if (cmd?.kind !== "remember") {
        learnFrom(u, block);
        return;
      }
      if (!useMemory() || MEM_SECRET.test(cmd.text)) {
        return;
      }
      const saved = await memory.change((d) => memAdd(d, [{ text: cmd.text }], "you"));
      if (saved.length) {
        showSaved(block, saved);
      }
    }
    // "Memory updated" in the chat: on the notice under the answer when it has one, else on a new one. If that answer is gone by now
    // (a new chat was started while the model was still deciding), it's said above the message box instead.
    function showSaved(block, saved) {
      if (closed) {
        return;
      }
      if (!block?.isConnected) {
        flashNote("Memory updated: " + saved.map((s) => s.text).join(" · "));
        return;
      }
      const atEnd = nearBottom();
      const entry = blockEntry.get(block),
        notice = block.querySelector(".zia-ai-memx");
      if (notice) {
        notice._saved(saved);
      } else {
        const mu = { facts: [], pages: [], saved };
        if (entry) {
          entry.memUsed = mu;
        }
        block.insertBefore(memNotice(block, mu), block.querySelector(".zia-ai-actions"));
      }
      if (atEnd) {
        scrollDown(true);
      } // it comes in after the answer, so it could land just out of sight
      saveChat();
    }
    // After an answer: lasting facts about you in what you just wrote (never in the answer). Only a message that says something lasting
    // about you is looked at, the model is asked for a few facts at most, and what it suggests is checked again here (nothing passing,
    // vague or sensitive) before it's kept.
    async function learnFrom(u, block) {
      if (!u || u.memCmd || u.fromSkill || u.manage || !useMemory() || activeModel().noModel || !llmReady()) {
        return;
      }
      const text = String(u.label || u.content || "").trim(),
        plain = text.replace(/[’‘]/g, "'");
      if (text.length < 15 || !MEM_ABOUT_ME.test(plain)) {
        return;
      }
      const c = new AbortController(),
        timer = setTimeout(() => c.abort(), 30000);
      try {
        const known = (await memory.read()).facts.slice(-40);
        const out = await askOnce(
          LEARN_SYSTEM,
          `Already remembered:\n${known.length ? known.map((f, i) => `[${i + 1}] ${f.text}`).join("\n") : "(nothing yet)"}${
            known.length
              ? '\nOnly if the message changes one of these, start the new fact with its number, like "- [2] I live in Paris now". Any other fact has no number.'
              : ""
          }\n\nThe user's message:\n${text.slice(0, 1500)}`,
          c.signal,
          true,
          500
        );
        if (!out.trim() || /^\s*NONE\b/i.test(out) || isRefusal(out) || closed || !useMemory()) {
          return;
        }
        const found = [];
        for (const line of out.split("\n")) {
          const m = line.match(/^\s*[-*•]\s*(?:\[(\d+)\]\s*)?(.+?)\s*$/);
          if (!m) {
            continue;
          }
          const t = m[2]
            .replace(/^["“']+|["”']+$/g, "")
            .replace(/[’‘]/g, "'")
            .trim();
          if (t.length < 5 || t.length > 140 || /^none\b/i.test(t) || memJunk(t) || !memSaid(t, text)) {
            continue;
          }
          found.push({ text: t, replaces: m[1] ? known[+m[1] - 1]?.id : null });
        }
        if (!found.length) {
          return;
        }
        const saved = await memory.change((d) => memAdd(d, found.slice(0, MEM_LEARN), "chat"));
        if (saved.length) {
          showSaved(block, saved);
        }
      } catch (e) {
        if (e.name !== "AbortError") {
          console.warn("[Zia] AI sidebar: memory: learning", e);
        }
      } finally {
        clearTimeout(timer);
      }
    }
    // The memory notice under an answer, as in Dia: "Personalized with memory" when what it remembers shaped the answer, and "Memory
    // updated" when something was just saved. It opens to show each memory, with Forget (and Undo for what was just saved). It comes in
    // with a little life: the pill rises, the mark draws itself, two ripples and a few sparks go out from it, and a shimmer crosses the
    // words. It does so again when something is saved while it's showing. (None of this moves with reduced motion.)
    function memNotice(block, mu) {
      const used = () => (mu.facts || []).length + (mu.pages || []).length > 0;
      const sparks = [0, 1, 2, 3, 4].map((k) =>
        h("i", { className: "zia-ai-memx-spark", style: `--a: ${k * 72 - 90}deg` })
      );
      const mark = h(
        "span",
        { className: "zia-ai-memx-mark" },
        icon("memory"),
        h("i", { className: "zia-ai-memx-ring" }),
        h("i", { className: "zia-ai-memx-ring zia-ai-memx-ring2" }),
        ...sparks
      );
      const label = h("span", { className: "zia-ai-memx-label" });
      const head = h("button", { className: "zia-ai-memx-head", type: "button" }, mark, label, icon("chev"));
      const list = h("div", { className: "zia-ai-memx-list" });
      const el = h("div", { className: "zia-ai-memx" }, head, list);
      let playTimer = 0;
      const play = () => {
        el.classList.remove("zia-ai-memx-go");
        void el.offsetWidth;
        el.classList.add("zia-ai-memx-go");
        clearTimeout(playTimer);
        playTimer = setTimeout(() => el.classList.remove("zia-ai-memx-go"), 2400); // settled: back to plain colours
      };
      const paintLabel = () => {
        // what changed is said right there, not only after a click
        const saved = mu.saved || [],
          what = saved.length && (saved[0].gone ? "forgot " : "") + `“${saved[0].text}”` + (saved.length > 1 ? ` +${saved.length - 1}` : "");
        label.textContent = what ? `Memory updated: ${what}` : "Personalized with memory";
        head.title = what
          ? "Memory updated:\n" + saved.map((s) => (s.gone ? "Forgot: " : "") + s.text).join("\n") + (used() ? "\nMemory was used for this answer too." : "")
          : "See what it remembered for this answer";
      };
      const row = (lead, text, btnLabel, act, goneLabel, href) => {
        const t = href
          ? h("a", {
              className: "zia-ai-memx-text",
              textContent: text,
              title: href,
              href: "#",
              onclick: (e) => {
                e.preventDefault();
                openLink(href);
              },
            })
          : h("span", { className: "zia-ai-memx-text", textContent: text });
        const r = h("div", { className: "zia-ai-memx-row" }, lead, t);
        const b = h("button", {
          className: "zia-ai-mini",
          type: "button",
          textContent: btnLabel,
          onclick: async () => {
            b.disabled = true;
            try {
              await act();
              r.classList.add("zia-ai-gone");
              b.textContent = goneLabel;
            } catch {
              b.disabled = false;
            }
          },
        });
        r.append(b);
        return r;
      };
      const paintList = () => {
        const out = [];
        if ((mu.saved || []).length) {
          out.push(h("div", { className: "zia-ai-memx-sec", textContent: "Updated just now" }));
          for (const s of mu.saved) {
            out.push(
              row(
                icon("memory"),
                s.gone ? "Forgot: " + s.text : s.before != null ? `${s.text} (was: ${s.before})` : s.text,
                "Undo",
                () =>
                  memory.change((d) => {
                    if (s.gone) {
                      if (!d.facts.some((f) => f.id === s.id)) {
                        d.facts.push(s.gone);
                      }
                      return;
                    }
                    if (s.before == null) {
                      d.facts = d.facts.filter((f) => f.id !== s.id);
                      return;
                    }
                    const f = d.facts.find((x) => x.id === s.id);
                    if (f) {
                      f.text = s.before;
                    }
                  }),
                "Undone"
              )
            );
          }
        }
        if ((mu.facts || []).length || (mu.pages || []).length) {
          out.push(h("div", { className: "zia-ai-memx-sec", textContent: "Used for this answer" }));
        }
        for (const f of mu.facts || []) {
          out.push(
            row(
              icon("memory"),
              f.text,
              "Forget",
              () =>
                memory.change((d) => {
                  d.facts = d.facts.filter((x) => x.id !== f.id);
                }),
              "Forgotten"
            )
          );
        }
        for (const p of mu.pages || []) {
          out.push(
            row(
              h("img", { src: "page-icon:" + p.url, onerror: (e) => e.target.replaceWith(icon("page")) }),
              p.title || hostOf(p.url),
              "Forget",
              () =>
                memory.change((d) => {
                  d.pages = d.pages.filter((x) => x.url !== p.url);
                }),
              "Forgotten",
              p.url
            )
          );
        }
        out.push(
          h(
            "div",
            { className: "zia-ai-memx-foot" },
            h("button", {
              className: "zia-ai-mini",
              type: "button",
              textContent: "Manage memory",
              onclick: () => openMemory(),
            })
          )
        );
        list.replaceChildren(...out);
      };
      head.addEventListener("click", () => {
        const open = el.classList.toggle("zia-ai-open");
        head.setAttribute("aria-expanded", String(open));
        if (open) {
          paintList();
        }
      });
      head.setAttribute("aria-expanded", "false");
      // something saved after the answer (what it learned from your message): the notice says so, and comes alive again
      el._saved = (saved) => {
        mu.saved = [...(mu.saved || []), ...saved];
        paintLabel();
        if (el.classList.contains("zia-ai-open")) {
          paintList();
        }
        play();
      };
      paintLabel();
      if (!block.classList.contains("zia-ai-noanim")) {
        play();
      } // (a chat reopened from history shows it as it was, without the show)
      return el;
    }
    // the switch in the header: shown while Memory is on; off means this chat neither uses nor adds to it
    function refreshMemory() {
      if (!memBtnEl) {
        return;
      }
      memBtnEl.hidden = !memoryOn();
      memBtnEl.classList.toggle("zia-ai-off", !memChat);
      memBtnEl.title = memChat
        ? "Memory is on: answers can use what it remembers about you. Click to leave it out of this chat"
        : "This chat doesn't use or add to memory. Click to turn it back on";
      memBtnEl.setAttribute("aria-pressed", String(memChat));
    }
    function toggleMemChat() {
      memChat = !memChat;
      if (!memChat) {
        memAsk = false;
      }
      refreshMemory();
      renderPills();
      flashNote(memChat ? "Memory is back on for this chat." : "This chat won't use or add to memory.");
    }
    // Memory, as a sheet: the switch, what it remembers about you, the pages you spent time on, and the sites it never keeps
    // turnedOn: called once if Memory is switched on here
    async function openMemory(turnedOn = null) {
      const q = h("input", { type: "text", placeholder: "Search memory" });
      const body = h("div", { className: "zia-ai-sheet-body zia-ai-mem" });
      openSheet("Memory", h("div", { className: "zia-ai-search" }, icon("search"), q), body);
      let d = await memory.read(),
        shown = 60,
        form = null;
      const sheet = sheetEl;
      const redo = async (fn) => {
        await memory.change(fn);
        d = await memory.read();
        if (sheetEl === sheet) {
          paint();
        }
      };
      const btn = (ico, title, fn) =>
        h(
          "button",
          {
            className: "zia-ai-icon",
            title,
            onclick: (e) => {
              e.stopPropagation();
              fn();
            },
          },
          icon(ico)
        );
      const sec = (label, ...extra) =>
        h(
          "div",
          { className: "zia-ai-mem-sec" },
          h("div", { className: "zia-ai-menu-sep", textContent: label }),
          ...extra
        );
      const check = (label, on, change, disabled) => {
        const box = h("input", { type: "checkbox", checked: on, disabled: !!disabled });
        box.addEventListener("change", () => change(box.checked));
        return h("label", { className: "zia-ai-check" }, box, h("span", { textContent: label }));
      };
      const setBool = (k, v) => {
        // a checkbox in Sine's settings is a real boolean (one saved as text is replaced)
        try {
          Services.prefs.setBoolPref(PREF + k, v);
        } catch {
          try {
            Services.prefs.clearUserPref(PREF + k);
            Services.prefs.setBoolPref(PREF + k, v);
          } catch {}
        }
      };
      const blockSite = (host) => {
        const site = memSite(host),
          n = d.pages.filter((p) => memBlocked(hostOf(p.url), [site])).length;
        const at = Services.wm.getMostRecentWindow("navigator:browser") || window;
        if (
          !Services.prompt.confirm(
            at,
            `Never remember ${site}?`,
            n
              ? `This also forgets the ${n} page${n === 1 ? "" : "s"} it remembers from ${site}.`
              : `Pages on ${site} won't be kept from now on.`
          )
        ) {
          return;
        }
        redo((m) => {
          if (!m.blocked.includes(site)) {
            m.blocked.push(site);
          }
          m.pages = m.pages.filter((p) => !memBlocked(hostOf(p.url), [site]));
        });
      };
      const factForm = (f) => {
        const ta = h("textarea", {
          value: f?.text || "",
          placeholder: f
            ? ""
            : "One per line, like “I'm vegetarian” or “I prefer short answers”. You can paste a list from another assistant.",
        });
        ta.style.minHeight = f ? "60px" : "90px";
        const save = h("button", {
          className: "zia-ai-btn zia-ai-primary",
          textContent: "Save",
          onclick: async () => {
            const lines = ta.value
              .split("\n")
              .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
              .filter((s) => s.length >= 3 && !MEM_SECRET.test(s));
            form = null;
            if (f) {
              await redo((m) => {
                const x = m.facts.find((y) => y.id === f.id);
                if (!x) {
                  return;
                }
                if (lines[0]) {
                  x.text = memCap(lines[0]);
                  x.ts = Date.now();
                } else {
                  m.facts = m.facts.filter((y) => y.id !== f.id);
                }
              });
            } else if (lines.length) {
              await redo((m) =>
                memAdd(
                  m,
                  lines.slice(0, 100).map((text) => ({ text })),
                  "you"
                )
              );
            } else {
              paint();
            }
          },
        });
        const el = h(
          "div",
          { className: "zia-ai-form" },
          ta,
          h(
            "div",
            { className: "zia-ai-edit-row" },
            h("button", {
              className: "zia-ai-btn",
              textContent: "Cancel",
              onclick: () => {
                form = null;
                paint();
              },
            }),
            save
          )
        );
        setTimeout(() => ta.focus(), 0);
        return el;
      };
      const paint = () => {
        const t = q.value.trim().toLowerCase(),
          has = (...s) =>
            !t ||
            s.some((x) =>
              String(x || "")
                .toLowerCase()
                .includes(t)
            );
        const on = memoryOn(),
          out = [];
        const top = h(
          "div",
          { className: "zia-ai-form" },
          check(
            "Remember things about me",
            on,
            (v) => {
              setBool("memory", v);
              if (v && turnedOn) {
                turnedOn();
                turnedOn = null;
              }
              setTimeout(paint, 0);
            },
            IS_PRIVATE
          ),
          h("div", {
            className: "zia-ai-mem-intro",
            textContent: IS_PRIVATE
              ? "Memory isn't used in private windows."
              : "What you tell it about yourself and the pages you spend time on, so answers can fit you. It's kept on this computer, and goes to your model only with a message you send.",
          })
        );
        if (on) {
          top.append(
            check("Remember pages I spend time on", bool("memorypages", true), (v) => setBool("memorypages", v)),
            h("div", {
              className: "zia-ai-mem-intro",
              textContent:
                "Only pages that hold your attention, and only their title and a short description. Never front pages, feeds or search results, banking, health, email, messages, sign-in or checkout pages, or private windows.",
            })
          );
        }
        if (IS_PRIVATE) {
          body.replaceChildren(top);
          return;
        } // nothing from Memory is shown or changed in a private window
        if (!t) {
          out.push(top);
        }
        if (!on && (d.facts.length || d.pages.length) && !t) {
          out.push(
            h("div", {
              className: "zia-ai-note",
              textContent: "Memory is off: what's saved below isn't used, and stays until you clear it.",
            })
          );
        }
        // what it remembers about you
        const facts = d.facts.filter((f) => has(f.text)).reverse();
        out.push(
          sec(
            "About you",
            ...(form === "new"
              ? []
              : [
                  h("button", {
                    className: "zia-ai-mini",
                    textContent: "＋ Add",
                    onclick: () => {
                      form = "new";
                      paint();
                    },
                  }),
                ])
          )
        );
        if (form === "new") {
          out.push(factForm(null));
        }
        for (const f of facts) {
          if (form === f.id) {
            out.push(factForm(f));
            continue;
          }
          out.push(
            h(
              "div",
              {
                className: "zia-ai-row-item zia-ai-mem-fact",
                title: "Click to edit",
                onclick: () => {
                  form = f.id;
                  paint();
                },
              },
              h(
                "div",
                { className: "zia-ai-row-main" },
                h("div", { className: "zia-ai-row-title", textContent: f.text }),
                h("div", {
                  className: "zia-ai-row-sub",
                  textContent: `${f.from === "you" ? "Added by you" : "From a chat"} · ${timeAgo(f.ts)}`,
                })
              ),
              btn("trash", "Forget this", () =>
                redo((m) => {
                  m.facts = m.facts.filter((x) => x.id !== f.id);
                })
              )
            )
          );
        }
        if (!facts.length && form !== "new") {
          out.push(
            h("div", {
              className: "zia-ai-note",
              textContent: t
                ? "Nothing matches."
                : on
                  ? "Nothing yet. Tell it about yourself in a chat, say “remember that…”, or add something here."
                  : "Nothing saved.",
            })
          );
        }
        // the pages you spent time on, by day
        const pages = d.pages.filter((p) => has(p.title, p.url, p.summary, p.site));
        if (pages.length || bool("memorypages", true)) {
          out.push(sec(`Pages you spent time on${pages.length ? ` (${pages.length})` : ""}`));
          let day = "";
          for (const p of pages.slice(0, shown)) {
            const dd = memDay(p.last);
            if (dd !== day) {
              day = dd;
              out.push(h("div", { className: "zia-ai-mem-day", textContent: dd }));
            }
            out.push(
              h(
                "div",
                { className: "zia-ai-row-item", title: p.summary || p.url, onclick: () => openLink(p.url) },
                h("img", {
                  className: "zia-ai-pk-fav",
                  src: "page-icon:" + p.url,
                  onerror: (e) => e.target.replaceWith(icon("page")),
                }),
                h(
                  "div",
                  { className: "zia-ai-row-main" },
                  h("div", { className: "zia-ai-row-title", textContent: p.title }),
                  h("div", {
                    className: "zia-ai-row-sub",
                    textContent: `${p.site || hostOf(p.url)} · ${memClock(p.last)}${p.secs >= 60 ? ` · ${Math.round(p.secs / 60)} min` : ""}${p.n > 1 ? ` · ${p.n} visits` : ""}`,
                  })
                ),
                btn("block", `Never remember ${memSite(hostOf(p.url))}`, () => blockSite(hostOf(p.url))),
                btn("trash", "Forget this page", () =>
                  redo((m) => {
                    m.pages = m.pages.filter((x) => x.url !== p.url);
                  })
                )
              )
            );
          }
          if (pages.length > shown) {
            out.push(
              h("button", {
                className: "zia-ai-mini",
                textContent: `Show more (${pages.length - shown})`,
                onclick: () => {
                  shown += 120;
                  paint();
                },
              })
            );
          }
          if (!pages.length) {
            out.push(
              h("div", {
                className: "zia-ai-note",
                textContent: t
                  ? "No pages match."
                  : on && bool("memorypages", true)
                    ? `Pages that hold your attention for ${MEM_DWELL} seconds show up here. A brief visit is kept for ${MEM_BRIEF_DAYS} days, a page you spend a while on or come back to for ${MEM_DAYS}.`
                    : "No pages saved.",
              })
            );
          }
        }
        // sites it never keeps
        if (!t) {
          const here = srcUrl() ? hostOf(srcUrl()) : "",
            hereSite = here && memWorthy(srcUrl(), d.blocked) ? memSite(here) : "";
          if (d.blocked.length || (on && hereSite)) {
            out.push(sec("Sites it never remembers"));
          }
          for (const b of d.blocked) {
            out.push(
              h(
                "div",
                { className: "zia-ai-row-item", onclick: () => {} },
                icon("block"),
                h("div", { className: "zia-ai-row-main" }, h("div", { className: "zia-ai-row-title", textContent: b })),
                btn("close", "Allow again", () =>
                  redo((m) => {
                    m.blocked = m.blocked.filter((x) => x !== b);
                  })
                )
              )
            );
          }
          if (on && hereSite) {
            out.push(
              h("button", {
                className: "zia-ai-mini",
                textContent: `Never remember ${hereSite}`,
                onclick: () => blockSite(here),
              })
            );
          }
          if (d.facts.length || d.pages.length) {
            out.push(
              h(
                "div",
                { className: "zia-ai-mem-foot" },
                h("button", {
                  className: "zia-ai-mini",
                  textContent: "Clear all memory",
                  onclick: () => {
                    const at = Services.wm.getMostRecentWindow("navigator:browser") || window;
                    if (
                      Services.prompt.confirm(
                        at,
                        "Clear all memory?",
                        "This forgets everything it remembers about you and every page it kept. Sites you opted out of stay opted out."
                      )
                    ) {
                      redo((m) => {
                        m.facts = [];
                        m.pages = [];
                      });
                    }
                  },
                })
              )
            );
          }
        }
        body.replaceChildren(...out);
      };
      q.addEventListener("input", () => {
        shown = 60;
        paint();
      });
      q.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          closeSheet();
          focusInput();
        }
      });
      paint();
    }

    // ■ stops generating and keeps what was already written (Resume continues it). With sendNext, the
    // next queued message goes out right after ("steer").
    function stop(sendNext = false) {
      stopped = true;
      drainAfter = sendNext;
      ctrl?.abort();
      panel?.classList.remove("zia-ai-working");
      ring?.set(false); // at once, not when the answer has wound down
      logEl?.querySelectorAll(".zia-ai-ai").forEach((b) => b._flow?.end("stopped")); // the running step, its pill and its spinners settle at once
      updateSend(); // shows "Pausing…" right away
      if (!generating) {
        // still reading the page
        gen++;
        setBusy(false);
        logEl?.querySelectorAll(".zia-ai-pending").forEach((n) => {
          n._flow?.end("stopped");
          n.remove();
        });
        if (sendNext) {
          drainAfter = false;
          drainQueue();
        }
      }
    }
    function resume(block) {
      if (busy || convo.at(-1)?.role !== "assistant") {
        return;
      }
      generate({ resume: true, block });
    }
    function regenerate() {
      if (busy || !page) {
        return;
      }
      const blocks = logEl.querySelectorAll(".zia-ai-ai");
      blocks[blocks.length - 1]?.remove();
      if (convo.at(-1)?.role === "assistant") {
        convo.pop();
      }
      generate();
    }

    // The first message loads the page text; later ones reuse it
    async function startFirst(entry) {
      const url = srcUrl();
      if (!url) {
        logEl.append(
          h("p", {
            className: "zia-ai-msg zia-ai-error",
            textContent: "Open a regular web page first, or remove the page from the message to chat without it.",
          })
        );
        return;
      }
      ctrl?.abort();
      const my = ++gen;
      setBusy(true);
      // the answer's block exists from the first moment, so "Reading this page" is already visible and the same
      // activity list simply carries on into searching / thinking / writing
      const block = h("div", { className: "zia-ai-msg zia-ai-ai zia-ai-pending" });
      const flow = (block._flow = makeFlow(block, null));
      const video = !!ytId(url);
      const rd = flow.begin(video ? "Fetching the video captions" : "Reading 1 attachment", {
        kind: "read",
        ico: video ? "play" : "clip",
        done: video ? "Read the captions" : "Read 1 attachment",
      });
      const pd0 = pageData();
      const chip = rd.chip({ url, label: (pd0?.label || hostOf(url) || "this page").slice(0, 40), icon: pd0?.image });
      appendTurn(block); // your message moves to the top, with room below it for the answer
      try {
        page = await getPageText(src.linkedBrowser);
      } catch (e) {
        if (closed || my !== gen) {
          flow.end("stopped");
          return;
        }
        if (entry.pageContext === false) {
          page = { none: true, title: "", url: "", text: "" };
          pageRefPromoted = true;
          flow.end("stopped");
          block.remove();
          convo.push(entry);
          renderPills();
          generate();
          return;
        }
        const msg = e.noCaptions
          ? "This video has no captions, so there's no transcript to read. Answering without it."
          : `Couldn't read this ${video ? "video" : "page"}, so I'm answering without it.` +
            (entry.web ? "" : " Press the globe if you'd like me to search the web.");
        chip.fail();
        rd.fail(video ? "Couldn't read the captions" : "Couldn't read the page");
        console.warn("[Zia] AI sidebar: page read failed", e);
        page = { none: true, title: "", url: "", text: "" };
        pageRefPromoted = true;
        block.append(h("div", { className: "zia-ai-note", textContent: msg }));
        convo.push(entry);
        renderPills();
        generate({ block });
        return;
      }
      if (closed || my !== gen) {
        flow.end("stopped");
        if (!closed) {
          page = null;
        }
        return;
      }
      page.text = page.text.slice(0, PAGE_MAX);
      page.justRead = true; // for this very message: the answer doesn't read it a second time
      logPageRead(page, "first message");
      ctrl = new AbortController();
      try {
        page.context = pageCtx();
      } catch (e) {
        page.context = page.text.slice(0, chunkSize());
      }
      chip.done();
      rd.done();
      if (page.links?.length) {
        flow.note(`Found ${page.links.length} link${page.links.length === 1 ? "" : "s"} on the page`, {
          kind: "links",
        });
      }
      pageRefPromoted = true;
      if (!refs.some((r) => r.pageSource)) {
        const pd = pageData() || { label: page.title || page.url, image: src.image };
        refs.push({
          id: ++refSeq,
          kind: "tab",
          pageSource: true,
          label: page.title || pd.label,
          url: page.url || url,
          image: pd.image,
          text: page.text,
        });
      }
      renderPills();
      convo.push(entry);
      generate({ block });
    }

