  // ---------- activity flow: what the agent is doing, in a compact style ----------
  // By default you only see ONE small pill for the step that is running right now ("Reading 1 attachment", "Searching the
  // web" with the favicons of the pages it opens, or three dots while it thinks). A finished step settles into a muted
  // line ("Read 1 attachment"). Click the pill or the line to maximise the whole process (every step, every page it
  // opened, how long it took); click again to minimise it.
  function makeFlow(block, before, atEnd) {
    const t0 = Date.now();
    const root = h("div", { className: "zia-ai-flow zia-ai-live", hidden: true });
    const sumIco = h("span", { className: "zia-ai-sum-ico" });
    const sumText = h("span", { className: "zia-ai-flow-sumtext" });
    const chev = icon("chev");
    chev.setAttribute("class", "zia-ai-svg zia-ai-chev");
    const sum = h("button", { className: "zia-ai-flow-sum", type: "button", hidden: true }, sumIco, sumText, chev);
    const list = h("div", { className: "zia-ai-flow-list" });
    const pill = h("button", { className: "zia-ai-flow-pill", type: "button", hidden: true });
    const pillTime = h("span", { className: "zia-ai-pill-time" });
    root.append(sum, h("div", { className: "zia-ai-flow-body" }, list), pill);
    if (atEnd) {
      block.append(root);
    } else if (before && before.parentNode === block) {
      block.insertBefore(root, before);
    } else {
      block.prepend(root);
    }
    const toggle = () => {
      const open = root.classList.toggle("zia-ai-open");
      sum.setAttribute("aria-expanded", String(open));
      pill.setAttribute("aria-expanded", String(open));
      repaint();
    };
    sum.addEventListener("click", toggle);
    pill.addEventListener("click", toggle);
    const steps = [];
    let active = null,
      timer = null,
      ended = false,
      mode = "done",
      total = 0,
      pillKey = "",
      pillOrb = null,
      sumKey = "";
    const fmt = (ms) => (ms < 9950 ? (ms / 1000).toFixed(1) : Math.round(ms / 1000)) + "s";
    // after a few seconds the running step shows how long it has been going, so a slow model never looks hung
    const tick = () => {
      if (active?.state !== "active") {
        return;
      }
      const ms = Date.now() - active.start;
      active.time.textContent = ms >= 3000 ? fmt(ms) : "";
      pillTime.textContent = ms >= 4000 ? fmt(ms) : "";
    };
    const orbState = (s) => {
      if (s.quiet || s.dots || s.kind === "misc") {
        return "connecting";
      }
      return s.ico === "memory" ? "weaving" : "searching";
    };
    const paintPill = () => {
      const s = active;
      if (!s || s.state !== "active") {
        pillOrb = null; // (out of the window, it stops by itself)
        pill.replaceChildren();
        pill.hidden = true;
        pillKey = "";
        pillTime.textContent = "";
        return;
      }
      pill.hidden = false;
      const dots = s.quiet || s.dots;
      const favs = s.favs.slice(0, 3);
      const key = dots ? "dots" : (s.pillText || s.label) + "|" + favs.join("|") + "|" + (s.ico || "");
      if (key === pillKey) {
        return;
      }
      const first = !pillKey; // the pill just appeared: it pops in; after that only its words change, with a crossfade
      pillKey = key;
      if (first) {
        pill.classList.remove("zia-ai-pill-pop");
        void pill.offsetWidth;
        pill.classList.add("zia-ai-pill-pop");
      }
      const words = h("span", {
        className: "zia-ai-pill-text" + (first ? "" : " zia-ai-swap-in"),
        textContent: dots ? "Thinking" : s.pillText || s.label,
      });
      // One orb for as long as anything runs: it turns from one shape into the next with the step, rather than starting again.
      // The words shimmer beside it, and the pages being read show their icons.
      if (pillOrb?.canvas.isConnected) {
        pillOrb.setState(orbState(s));
      } else {
        pillOrb = newOrb(orbState(s), 20);
      }
      const orb = pillOrb ? [pillOrb.canvas] : [];
      if (dots || (orb.length && !favs.length)) {
        pill.replaceChildren(...orb, words, pillTime);
      } else {
        pill.replaceChildren(
          ...orb,
          favs.length
            ? h(
                "span",
                { className: "zia-ai-favs" },
                ...favs.map((u) => h("img", { src: u, onerror: (e) => e.target.remove() }))
              )
            : h("span", { className: "zia-ai-pill-ico" }, icon(s.ico || "search")),
          words,
          pillTime
        );
      }
    };
    // the muted line: what has been done so far
    const refresh = () => {
      const done = steps.filter(
        (s) => !s.quiet && s.state !== "dropped" && s.state !== "active" && s.kind !== "links" && s.kind !== "plan"
      );
      const open = root.classList.contains("zia-ai-open");
      if (!done.length && !open) {
        sum.hidden = true;
      } else if (!done.length) {
        // opened while the first step is still running: keep a line to click to minimise it again
        sum.hidden = false;
        sumText.textContent = "Hide steps";
        if (sumKey !== "hide") {
          sumKey = "hide";
          sumIco.replaceChildren(icon("spark"));
        }
      } else {
        sum.hidden = false;
        const parts = done.map((s) => s.doneLabel || s.label);
        const lead = parts.length > 2 ? `${parts[0]} · ${parts[1]} · +${parts.length - 2}` : parts.join(" · ");
        sumText.textContent =
          (mode === "stopped" ? "Paused · " : "") + lead + (ended && total >= 3000 ? " · " + fmt(total) : "");
        const ico = done[0].ico || "check";
        if (ico !== sumKey) {
          sumKey = ico;
          sumIco.replaceChildren(icon(ico));
        }
      }
      root.hidden =
        !open &&
        sum.hidden &&
        pill.hidden &&
        !steps.some((s) => s.state !== "dropped" && s.state !== "active" && !s.quiet && s.kind !== "plan");
    };
    const repaint = () => {
      paintPill();
      refresh();
    };
    function mk(label, o) {
      const ico = h(
        "span",
        { className: "zia-ai-step-ico" },
        newOrb(orbState({ kind: "", ...o }), 16)?.canvas || h("i", { className: "zia-ai-spin" })
      );
      const text = h("span", { className: "zia-ai-step-text", textContent: label });
      const time = h("span", { className: "zia-ai-step-time" });
      const chips = h("div", { className: "zia-ai-step-chips" });
      const el = h(
        "div",
        { className: "zia-ai-step zia-ai-active" },
        ico,
        h("div", { className: "zia-ai-step-main" }, h("div", { className: "zia-ai-step-label" }, text, time), chips)
      );
      const s = {
        el,
        time,
        label,
        kind: o.kind || "",
        ico: o.ico || "",
        pillText: o.pill || "",
        dots: !!o.dots,
        favs: [],
        quiet: !!o.quiet,
        doneText: o.done || "",
        doneLabel: "",
        state: "active",
        start: Date.now(),
        set(t) {
          s.label = t;
          text.textContent = t;
          if (active === s) {
            paintPill();
          }
          return s;
        },
        chip(d) {
          const src = d.icon || "page-icon:" + d.url;
          const c = h(
            "span",
            { className: "zia-ai-chipsrc", title: d.url || d.label },
            h("img", { src, onerror: (e) => e.target.remove() }),
            h("span", { textContent: d.label }),
            h("i")
          );
          chips.append(c);
          s.favs.push(src);
          if (active === s) {
            paintPill();
          }
          return {
            done() {
              c.classList.add("zia-ai-ok");
            },
            fail() {
              c.classList.add("zia-ai-bad");
            },
          };
        },
        finish(state, glyph, t) {
          if (s.state !== "active") {
            return s;
          }
          s.state = state;
          // a page that was still loading when the step ended (paused, failed, or finished early) must not keep spinning
          chips
            .querySelectorAll(".zia-ai-chipsrc:not(.zia-ai-ok):not(.zia-ai-bad)")
            .forEach((c) => c.classList.add(state === "done" ? "zia-ai-ok" : "zia-ai-halt"));
          el.classList.remove("zia-ai-active");
          el.classList.add("zia-ai-" + state);
          ico.replaceChildren(icon(glyph));
          if (t || s.doneText) {
            s.set(t || s.doneText);
          }
          s.doneLabel = s.label;
          time.textContent = "";
          repaint();
          return s;
        },
        done(t) {
          return s.finish("done", "check", t);
        },
        fail(t) {
          return s.finish("fail", "close", t);
        },
        halt() {
          return s.finish("stopped", "close");
        },
        drop() {
          if (s.state === "dropped") {
            return s;
          }
          s.state = "dropped";
          el.remove();
          repaint();
          return s;
        },
      };
      return s;
    }
    const api = {
      root,
      get active() {
        return active;
      },
      get steps() {
        return steps;
      },
      begin(label, o = {}) {
        ended = false;
        root.classList.add("zia-ai-live");
        if (active) {
          if (active.quiet) {
            active.drop();
          } else {
            active.done();
          }
        }
        const s = mk(label, o);
        steps.push(s);
        active = s;
        list.append(s.el);
        clearInterval(timer);
        timer = setInterval(tick, 1000);
        pillTime.textContent = "";
        repaint();
        return s;
      },
      // the three dots: shown whenever nothing else is running, so something is always alive on screen
      wait() {
        if (!active || active.state !== "active") {
          api.begin("Thinking", { quiet: true });
        }
      },
      dropQuiet() {
        if (active?.quiet) {
          active.drop();
          active = null;
          repaint();
        }
      },
      note(label, o = {}) {
        const s = mk(label, o);
        s.done();
        steps.push(s);
        list.append(s.el);
        repaint();
        return s;
      },
      end(how = "done") {
        if (ended) {
          return;
        }
        ended = true;
        mode = how;
        clearInterval(timer);
        timer = null;
        if (active) {
          if (active.quiet) {
            active.drop();
          } else if (how === "done") {
            active.done();
          } else if (how === "failed") {
            active.fail();
          } else {
            active.halt();
          }
          active = null;
        }
        total = Date.now() - t0;
        root.classList.remove("zia-ai-live");
        repaint();
      },
    };
    return api;
  }

