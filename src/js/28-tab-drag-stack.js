  // Several selected tabs dragged together (28-tab-dragging.js): the others fly in behind the
  // one in hand as a small stack, trail after it as it moves, and fly out to their own rows
  // when it's let go. They're drawn over the window, with the place of the tab in hand cut
  // out, so they look to be under it wherever it is: a row in the list, a tile over the
  // essentials or a picture of its page out over the page.
  const STACK_SHOWN = 3;
  const STACK_FLY_MS = 220;
  // how far each one behind sits from the one before it, and how much it's turned
  const STACK_STEP = {
    row: { x: 6, y: 7, narrower: 12, turn: 0 },
    tile: { x: 5, y: 5, narrower: 0, turn: 5 },
    picture: { x: 9, y: 9, narrower: 0, turn: 3 },
  };

  // tabs: the others, nearest to the one in hand first, still in their rows (made before they
  // fold away). leadOf: the box of what's in hand now and its shape ({ node, shape, solid }), or null
  function makeTabStack(tabs, leadOf) {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bgOf = (tab) => tab.querySelector(":scope > .tab-stack > .tab-background") || tab;
    const host = document.createElementNS(XHTML_NS, "div");
    host.className = "zia-drag-stack";

    const first = leadOf()?.node.getBoundingClientRect();
    const cards = tabs.map((tab, i) => {
      const box = bgOf(tab).getBoundingClientRect();
      const list = tab.closest("arrowscrollbox")?.getBoundingClientRect();
      // (one scrolled out of sight, or in a shut folder, comes out from behind the tab in hand)
      const seen = box.height > 4 && (!list || (box.bottom > list.top && box.top < list.bottom));
      const from = seen ? box : first || box;
      const node = document.createElementNS(XHTML_NS, "div");
      const icon = document.createElementNS(XHTML_NS, "img");
      const name = document.createElementNS(XHTML_NS, "span");
      const label = tab.querySelector(".tab-label");
      icon.setAttribute("decoding", "sync");
      icon.setAttribute("src", gBrowser.getIcon(tab) || DEFAULT_TAB_ICON);
      name.textContent = label?.textContent || tab.label;
      node.append(icon, name);
      node.style.zIndex = String(tabs.length - i);
      if (seen && label) {
        // (its icon and name where the row has them, so it lifts off without a jump)
        const at = tab.querySelector(".tab-icon-image")?.getBoundingClientRect();
        const text = label.getBoundingClientRect();
        if (at?.width) {
          node.style.setProperty("--zia-stack-icon", `${at.left + at.width / 2 - box.left - 8}px`);
        }
        node.style.setProperty("--zia-stack-name", `${text.left - box.left}px`);
        node.style.font = getComputedStyle(label).font;
      }
      host.append(node);
      const shown = seen || i < STACK_SHOWN;
      return { tab, node, depth: i + 1, x: from.left, y: from.top, w: from.width, h: from.height, turn: 0, fade: shown ? 1 : 0, drawn: {} };
    });

    const set = (card, name, value) => {
      if (card.drawn[name] !== value) {
        card.drawn[name] = value;
        card.node.style.setProperty(name, value);
      }
    };
    const draw = (card) => {
      set(card, "width", `${Math.round(card.w)}px`);
      set(card, "height", `${Math.round(card.h)}px`);
      set(card, "transform", `translate(${card.x.toFixed(1)}px, ${card.y.toFixed(1)}px) rotate(${card.turn.toFixed(2)}deg)`);
      set(card, "opacity", card.fade.toFixed(3));
    };

    // the tab in hand's own box, cut out of the stack
    let round = { node: null, shape: "", px: 0 };
    let cut = "";
    const cutOut = (lead, box) => {
      // (the page's picture hides what's under it by itself)
      if (lead.solid) {
        cut = "";
        host.style.clipPath = "";
        return;
      }
      if (round.node !== lead.node || round.shape !== lead.shape) {
        round = { ...lead, px: parseFloat(getComputedStyle(lead.node).borderTopLeftRadius) || 0 };
      }
      const r = Math.min(round.px, box.width / 2, box.height / 2);
      const [x, y, w, h] = [box.left, box.top, box.width - 2 * r, box.height - 2 * r].map((n) => Math.round(n * 10) / 10);
      const arc = (dx, dy) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
      const path =
        `M0 0H${window.innerWidth}V${window.innerHeight}H0Z` +
        `M${x + r} ${y}h${w}${arc(r, r)}v${h}${arc(-r, r)}h${-w}${arc(-r, -r)}v${-h}${arc(r, -r)}Z`;
      if (path !== cut) {
        cut = path;
        host.style.clipPath = `path(evenodd, "${path}")`;
      }
    };

    let raf = 0;
    let last = 0;
    const began = performance.now();
    const follow = (now) => {
      raf = requestAnimationFrame(follow);
      const lead = leadOf();
      const box = lead?.node.getBoundingClientRect();
      if (!box?.width) {
        return;
      }
      const passed = Math.min(64, Math.max(0, now - (last || now)));
      last = now;
      const step = STACK_STEP[lead.shape];
      host.setAttribute("zia-shape", lead.shape);
      // Slower to gather than to follow, and the further back the later, so a quick move
      // spreads them out behind it
      const gathering = Math.max(0, 1 - (now - began) / 320);
      for (const card of cards) {
        const depth = Math.min(card.depth, STACK_SHOWN);
        const lag = (depth * 30 + 6) * (1 - gathering) + (60 + depth * 14) * gathering;
        const k = still ? 1 : 1 - Math.exp(-passed / lag);
        const to = {
          x: box.left + step.x * depth,
          y: box.top + step.y * depth,
          w: box.width - step.narrower * depth,
          h: box.height,
          turn: step.turn * depth,
          fade: card.depth > STACK_SHOWN ? 0 : 1,
        };
        for (const key of Object.keys(to)) {
          card[key] += (to[key] - card[key]) * k;
        }
        draw(card);
      }
      cutOut(lead, box);
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    cards.forEach(draw);
    root.append(host);
    raf = requestAnimationFrame(follow);

    return {
      // held where it is, till it lands
      hold: stop,
      // gone from where it is (the tabs went out of the window, or Zen has the drag)
      drop() {
        stop();
        if (still) {
          host.remove();
          return;
        }
        host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "ease-out", fill: "forwards" }).finished.then(
          () => host.remove(),
          () => host.remove()
        );
      },
      // Out to the tabs' own places, each tab showing under its card as that arrives. Their places are
      // asked every frame: the rows are still opening up for them
      land(lead) {
        stop();
        if (still) {
          host.remove();
          return;
        }
        host.removeAttribute("zia-shape");
        for (const card of cards) {
          card.from = { x: card.x, y: card.y, w: card.w, h: card.h, turn: card.turn, fade: card.fade };
          card.wait = (Math.min(card.depth, STACK_SHOWN) - 1) * 18;
          // (into the essentials it goes as a tile, its icon alone)
          if (card.tab.hasAttribute("zen-essential")) {
            card.node.setAttribute("zia-tile", "true");
            card.node.style.borderRadius = getComputedStyle(bgOf(card.tab)).borderRadius;
          }
          if (card.tab.isConnected) {
            card.tab.animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], { duration: card.wait + STACK_FLY_MS });
          }
        }
        const start = performance.now();
        const fly = (now) => {
          let flying = false;
          const places = cards.map(({ tab }) => {
            const box = tab.isConnected ? bgOf(tab).getBoundingClientRect() : null;
            const list = box && tab.closest("arrowscrollbox")?.getBoundingClientRect();
            return box?.width && (!list || (box.top < list.bottom && box.bottom > list.top)) ? box : null;
          });
          const leadBox = lead?.isConnected ? bgOf(lead).getBoundingClientRect() : null;
          cards.forEach((card, i) => {
            const t = Math.min(1, Math.max(0, (now - start - card.wait) / STACK_FLY_MS));
            const out = Math.max(0, (now - start - card.wait - STACK_FLY_MS) / 90);
            flying ||= out < 1;
            const { from } = card;
            const to = places[i];
            if (!to) {
              // (nowhere to be seen: into a shut folder, or past the end of the list)
              card.fade = from.fade * (1 - t);
              draw(card);
              return;
            }
            const k = 1 - (1 - t) ** 3;
            card.x = from.x + (to.left - from.x) * k;
            card.y = from.y + (to.top - from.y) * k;
            card.w = from.w + (to.width - from.w) * k;
            card.h = from.h + (Math.max(to.height, card.tab.hasAttribute("zen-essential") ? 0 : from.h) - from.h) * k;
            card.turn = from.turn * (1 - k);
            card.fade = Math.min(from.fade + (1 - from.fade) * Math.min(1, t * 2), Math.max(0, 1 - out));
            draw(card);
          });
          if (leadBox?.width) {
            cutOut({ node: bgOf(lead), shape: "landing" }, leadBox);
          }
          if (flying) {
            requestAnimationFrame(fly);
          } else {
            host.remove();
          }
        };
        requestAnimationFrame(fly);
      },
    };
  }

