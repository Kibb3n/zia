  // ---------- DOM helpers ----------
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElementNS(NS, tag);
    Object.assign(el, props);
    el.append(...kids);
    return el;
  };
  const icon = (name) => {
    const s = document.createElementNS(SVG_NS, "svg");
    s.setAttribute("viewBox", "0 0 16 16");
    s.setAttribute("class", FILLED.has(name) ? "zia-ai-svg zia-ai-svg-fill" : "zia-ai-svg");
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", ICONS[name] || "");
    s.append(p);
    return s;
  };
  // ---------- motion ----------
  // Every animation uses the same curve as the CSS (--ease) and is skipped when the system asks for reduced motion. CSS animations
  // are already cut to nothing by the reduced-motion block in the stylesheet; script-driven ones check motionOK() first.
  const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
  const motionOK = () => {
    try {
      return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return true;
    }
  };
  // The orb a loading tab shows (28w-ai-sidebar.js), in the states it has there: "connecting", dots joining up, while it waits on the
  // model, and "searching", the dotted globe, while it fetches or reads. null with Zia's Ultra effects off: the words shimmer alone.
  const newOrb = (state, size) => {
    try {
      return window.ziaAiMotion?.orb(state, size) || null;
    } catch {
      return null;
    }
  };
  // a <details> that opens and closes smoothly instead of snapping (the thinking section)
  function setDetails(d, open) {
    const body = d.querySelector(":scope > :not(summary)");
    d._anim?.cancel();
    d._anim = null;
    d._want = open;
    if (!body || !motionOK() || !d.isConnected) {
      d.open = open;
      d._want = undefined;
      return;
    }
    const mt = getComputedStyle(body).marginTop;
    if (open) {
      d.open = true;
      const hh = body.getBoundingClientRect().height;
      d._anim = body.animate(
        [
          { height: "0px", opacity: 0, marginTop: "0px", overflow: "hidden" },
          { height: hh + "px", opacity: 1, marginTop: mt, overflow: "hidden" },
        ],
        { duration: 260, easing: EASE }
      );
      d._anim.onfinish = () => {
        d._anim = null;
        d._want = undefined;
      };
    } else {
      const hh = body.getBoundingClientRect().height;
      d._anim = body.animate(
        [
          { height: hh + "px", opacity: 1, marginTop: mt, overflow: "hidden" },
          { height: "0px", opacity: 0, marginTop: "0px", overflow: "hidden" },
        ],
        { duration: 200, easing: EASE }
      );
      d._anim.onfinish = () => {
        d.open = false;
        d._anim = null;
        d._want = undefined;
      };
    }
  }
  function smoothDetails(d) {
    d.querySelector("summary")?.addEventListener("click", (e) => {
      e.preventDefault();
      setDetails(d, !(d._want ?? d.open));
    }); // a click mid-animation reverses it
    return d;
  }
  // Makes `el`'s children look like `fresh`'s children while touching as little of the live DOM as possible: nodes that are already
  // right are kept as they are (with their listeners, images, scroll position and any text you've selected), elements of the same kind
  // are patched from the inside, and only what really changed is replaced. Streaming re-renders the answer a few times a second;
  // rebuilding it all each time made favicons blink, restarted every fade and threw away selections.
  const MORPH_INTO = new Set([
    "P",
    "UL",
    "OL",
    "LI",
    "BLOCKQUOTE",
    "STRONG",
    "EM",
    "DEL",
    "A",
    "DIV",
    "PRE",
    "CODE",
    "TABLE",
    "THEAD",
    "TBODY",
    "TR",
    "TH",
    "TD",
  ]);
  const sameAttrs = (a, b) => {
    if (a.attributes.length !== b.attributes.length) {
      return false;
    }
    for (const at of a.attributes) {
      if (b.getAttribute(at.name) !== at.value) {
        return false;
      }
    }
    return true;
  };
  function morph(el, fresh) {
    const was = [...el.childNodes],
      now = [...fresh.childNodes];
    for (let i = 0; i < now.length; i++) {
      const a = was[i],
        b = now[i];
      if (!a) {
        el.append(b);
        continue;
      }
      if (a.nodeType === 3 && b.nodeType === 3) {
        if (a.nodeValue !== b.nodeValue) {
          a.nodeValue = b.nodeValue;
        }
        continue;
      }
      if (a.isEqualNode(b)) {
        continue;
      }
      if (
        a.nodeType === 1 &&
        b.nodeType === 1 &&
        a.tagName === b.tagName &&
        MORPH_INTO.has(a.tagName) &&
        sameAttrs(a, b)
      ) {
        morph(a, b);
        continue;
      }
      el.replaceChild(b, a);
    }
    for (let i = now.length; i < was.length; i++) {
      was[i].remove();
    }
  }
  // Puts the elements a list should hold into `parent`, reusing the ones whose signature hasn't changed (so their entrance animation
  // doesn't play again and their pictures don't reload). items: [{ key, sig, make }]
  function patchList(parent, items) {
    const old = new Map();
    for (const n of parent.children) {
      if (n._key) {
        old.set(n._key, n);
      }
    }
    const nodes = items.map((it) => {
      const n = old.get(it.key);
      if (n && n._sig === it.sig) {
        return n;
      }
      const m = it.make();
      m._key = it.key;
      m._sig = it.sig;
      return m;
    });
    nodes.forEach((n, i) => {
      if (parent.children[i] !== n) {
        parent.insertBefore(n, parent.children[i] || null);
      }
    });
    while (parent.children.length > nodes.length) {
      parent.lastElementChild.remove();
    }
  }
  // FLIP: run `change`, and if it moved `el` up or down, let `el` glide from where it was instead of jumping
  function glide(el, change, ms = 240) {
    if (!el?.isConnected || !motionOK()) {
      change();
      return;
    }
    const y0 = el.getBoundingClientRect().top;
    change();
    if (!el.isConnected) {
      return;
    }
    const dy = y0 - el.getBoundingClientRect().top;
    if (Math.abs(dy) >= 1) {
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: ms, easing: EASE });
    }
  }
  // favicons that failed once aren't asked for again (each re-render used to request them, fail, and remove them all over again)
  const badIcons = new Set();
  const favImg = (cls, url) =>
    badIcons.has(url)
      ? null
      : h("img", {
          className: cls,
          src: url,
          onerror: (e) => {
            badIcons.add(url);
            e.target.remove();
          },
        });
  // a short preview of a source when you hover its [1] or its chip under the answer: icon, site, title and a line from it
  let citeCard = null,
    citeTimer = null;
  function hideCite(now) {
    clearTimeout(citeTimer);
    citeTimer = null;
    const c = citeCard;
    citeCard = null;
    if (!c) {
      return;
    }
    if (now || !motionOK()) {
      c.remove();
      return;
    }
    c.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "translateY(3px) scale(0.98)" },
      ],
      { duration: 120, easing: "ease-in" }
    ).onfinish = () => c.remove();
  }
  function citeHover(el, src) {
    el.addEventListener("mouseenter", () => {
      clearTimeout(citeTimer);
      citeTimer = setTimeout(() => {
        const panel = el.closest(".zia-ai-panel");
        if (!panel || !el.isConnected) {
          return;
        }
        hideCite(true);
        const host = hostOf(src.url);
        const redirect = /vertexaisearch|googleusercontent/.test(host); // Gemini links go through Google; their title is the real domain
        const site = redirect ? src.title || host : host;
        const fav = redirect
          ? /^[\w.-]+\.[a-z]{2,}$/i.test(src.title || "")
            ? "page-icon:https://" + src.title
            : ""
          : "page-icon:" + src.url;
        const card = h(
          "div",
          { className: "zia-ai-citecard", onclick: () => openLink(src.url) },
          h(
            "div",
            { className: "zia-ai-citecard-site" },
            ...(fav ? [h("img", { src: fav, onerror: (e) => e.target.remove() })] : []),
            h("span", { textContent: site })
          ),
          ...(src.title && !redirect ? [h("div", { className: "zia-ai-citecard-title", textContent: src.title })] : []),
          ...(src.snippet ? [h("div", { className: "zia-ai-citecard-snip", textContent: src.snippet })] : [])
        );
        card.addEventListener("mouseenter", () => clearTimeout(citeTimer));
        card.addEventListener("mouseleave", () => {
          citeTimer = setTimeout(() => hideCite(), 160);
        });
        panel.append(card);
        const pr = panel.getBoundingClientRect(),
          ar = el.getBoundingClientRect(),
          cw = card.offsetWidth,
          ch = card.offsetHeight;
        const left = Math.max(10, Math.min(pr.width - cw - 10, ar.left - pr.left + ar.width / 2 - cw / 2));
        let top = ar.top - pr.top - ch - 8;
        const below = top < 56;
        if (below) {
          top = ar.bottom - pr.top + 8;
        }
        card.style.left = left + "px";
        card.style.top = top + "px";
        card.style.transformOrigin = `${ar.left - pr.left + ar.width / 2 - left}px ${below ? "0" : "100%"}`;
        citeCard = card;
      }, 260);
    });
    el.addEventListener("mouseleave", () => {
      clearTimeout(citeTimer);
      citeTimer = setTimeout(() => hideCite(), 160);
    });
    return el;
  }
  const copyText = (t) => {
    try {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(t);
    } catch {}
  };
  const timeAgo = (ts) => {
    const m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) {
      return "just now";
    }
    if (m < 60) {
      return m + "m ago";
    }
    const hr = Math.round(m / 60);
    if (hr < 24) {
      return hr + "h ago";
    }
    const d = Math.round(hr / 24);
    return d < 30 ? d + "d ago" : new Date(ts).toLocaleDateString();
  };
  const hostOf = (u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  };


