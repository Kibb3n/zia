  // ---------- page text ----------
  // Collects the links on a page WITH their meaning: anchor text, the sentence/row around the link, the heading it sits
  // under, and whether it is a reference, an outbound link, an in-site link or just navigation. Nothing is skipped just
  // because it is outside <main>, so listing pages (search results, forums, link roundups) work too.
  // IMPORTANT: this function is also stringified into a frame script, so it must not use anything outside itself.
  function extractPageLinks(doc) {
    try {
      const loc = doc.location;
      const base = loc?.href || "";
      const pageNoHash = base.replace(/#.*$/, "").replace(/\/$/, "");
      const pageHost = (loc?.hostname || "").replace(/^www\./, "");
      const main = doc.querySelector("article, main, [role=main], #mw-content-text, #content, .post, .entry-content");
      const NAV =
        "nav, footer, aside, [role=navigation], [role=contentinfo], [role=complementary], .navbox, .toc, #toc, .mw-editsection, .navbar, .menu, .breadcrumb, .breadcrumbs, .pagination, .sidebar";
      const REFS =
        ".references, .reflist, #references, .footnotes, .endnotes, .bibliography, .citation, cite, .sources, #sources, [id^=cite_note]";
      const NOISE_TEXT =
        /^(skip to (main )?content|sign ?in|log ?in|sign ?up|register|subscribe|share|tweet|pin it|email|print|save|reply|permalink|report|flag|hide|menu|home|top|back to top|cookies?|accept( all)?|reject( all)?|manage|privacy( policy)?|terms( of (use|service))?|contact( us)?|about( us)?|advertis\w*|more|next|previous|prev|older|newer|[«»‹›…×x])$/i;
      const NOISE_URL =
        /^https?:\/\/(?:[^/]+\.)?(?:facebook\.com\/(?:sharer|share|dialog)|(?:twitter|x)\.com\/(?:intent|share)|linkedin\.com\/(?:shareArticle|sharing)|pinterest\.com\/pin\/create|reddit\.com\/submit|api\.whatsapp\.com\/send|wa\.me|t\.me\/share)/i;
      const TRACK =
        /^(utm_[a-z]+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|ref_src|ref_url|cmpid|spm|yclid|_hsenc|_hsmi)$/i;
      const found = new Map();
      let order = 0,
        scanned = 0,
        section = "";
      const all = [...doc.querySelectorAll("h1, h2, h3, a[href]")];
      try {
        // links inside web components
        let seen = 0;
        const dig = (root) => {
          for (const el of root.querySelectorAll("*")) {
            if (++seen > 12000) {
              return;
            }
            const sr = el.openOrClosedShadowRoot || el.shadowRoot;
            if (sr) {
              all.push(...sr.querySelectorAll("a[href]"));
              dig(sr);
            }
          }
        };
        dig(doc);
      } catch {}
      for (const el of all) {
        if (++scanned > 5000) {
          break;
        }
        if (el.localName !== "a") {
          const t = (el.textContent || "").replace(/\s+/g, " ").trim();
          if (t) {
            section = t.slice(0, 60);
          }
          continue;
        }
        const raw = el.getAttribute("href") || "";
        if (!raw || raw[0] === "#" || /^(javascript|mailto|tel|data|blob|about|file|sms):/i.test(raw)) {
          continue;
        }
        let u;
        try {
          u = new URL(raw, base);
        } catch {
          continue;
        }
        if (!/^https?:$/.test(u.protocol)) {
          continue;
        }
        // see through the redirect wrappers sites put around outbound links
        const hn = u.hostname.replace(/^www\./, "");
        let inner = "";
        if (/^google\.[a-z.]+$/.test(hn) && u.pathname === "/url") {
          inner = u.searchParams.get("q") || u.searchParams.get("url") || "";
        } else if (/^l?m?\.facebook\.com$/.test(hn) && u.pathname.startsWith("/l.php")) {
          inner = u.searchParams.get("u") || "";
        } else if (hn === "duckduckgo.com" && u.pathname.startsWith("/l/")) {
          inner = u.searchParams.get("uddg") || "";
        } else if (hn === "out.reddit.com") {
          inner = u.searchParams.get("url") || "";
        }
        if (/^https?:\/\//i.test(inner)) {
          try {
            u = new URL(inner);
          } catch {}
        }
        for (const k of [...u.searchParams.keys()]) {
          if (TRACK.test(k)) {
            u.searchParams.delete(k);
          }
        }
        u.hash = "";
        const href = u.href;
        if (href.replace(/\/$/, "") === pageNoHash || NOISE_URL.test(href)) {
          continue;
        }

        let text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
        if (el.firstElementChild && text.length < 200) {
          // words set apart only by the layout ("Issues" and its count, "Actions" and what it's for) ran together: "Issues891"
          const w = doc.createTreeWalker(el, 4);
          let last = "";
          while (w.nextNode()) {
            const t = w.currentNode.data.trim();
            if (last && t && /(?:\p{L}\d|\p{Ll}\p{Lu})$/u.test(last.slice(-1) + t[0])) {
              text = text.replace(last.slice(-20) + t.slice(0, 20), () => last.slice(-20) + " " + t.slice(0, 20));
            }
            last = t || last;
          }
        }
        let title =
          text ||
          (
            el.getAttribute("aria-label") ||
            el.getAttribute("title") ||
            el.querySelector("img[alt]")?.getAttribute("alt") ||
            ""
          )
            .replace(/\s+/g, " ")
            .trim();
        if (!title) {
          try {
            title = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || "")
              .replace(/\.[a-z0-9]{2,5}$/i, "")
              .replace(/[-_+]+/g, " ")
              .trim();
          } catch {}
          if (title.length < 3) {
            title = u.hostname.replace(/^www\./, "");
          }
        }
        title = title.replace(/(\b[\d.,]+[KkMm]?) \(\1\)/, "$1").slice(0, 120); // a count that's there twice, once for screen readers
        if (title.length < 2 || NOISE_TEXT.test(title)) {
          continue;
        }

        const prev = found.get(href);
        if (prev) {
          prev.n++;
          if (prev.title.length < 8 && title.length > prev.title.length) {
            prev.title = title;
          }
          continue;
        }
        const inRefs = !!el.closest(REFS);
        const inMain = !!(main && main.contains(el));
        const navish = !inRefs && !!(el.closest(NAV) || (!main && el.closest("header, [role=banner]")));
        const external = u.hostname.replace(/^www\./, "") !== pageHost;
        const kind = inRefs ? "ref" : navish ? "nav" : external ? "out" : "in";
        const score =
          (kind === "ref" ? 2 : kind === "out" ? 1.5 : kind === "in" ? 1 : -1) +
          (inMain ? 1.5 : 0) +
          Math.min(title.length, 60) / 20;
        found.set(href, { title, url: href, kind, section, n: 1, order: order++, score, el, text });
      }
      // keep the 240 most useful links, then restore page order so "the third link" means what it looks like
      const picked = [...found.values()]
        .sort((a, b) => b.score - a.score)
        .slice(0, 240)
        .sort((a, b) => a.order - b.order);
      return picked.map((l) => {
        let ctx = "";
        try {
          const block = l.el.closest("li, tr, article, p, dd, blockquote, figcaption, td, div") || l.el.parentElement;
          const bt = (block?.textContent || "").replace(/\s+/g, " ").trim();
          const at = l.text || l.title;
          const i = at ? bt.indexOf(at) : -1;
          ctx =
            i >= 0
              ? bt.length <= 260
                ? bt
                : bt.slice(Math.max(0, i - 110), Math.min(bt.length, i + at.length + 110))
              : bt.length <= 260
                ? bt
                : "";
          if (ctx === l.title) {
            ctx = "";
          }
        } catch {}
        return { title: l.title, url: l.url, kind: l.kind, section: l.section, ctx, n: l.n };
      });
    } catch (e) {
      return [];
    }
  }
  // The page as the model gets it: what is on screen (labels and states of interactive elements, such as a game board's
  // tiles, keys and cards) followed by the page's text. Web games keep their state in attributes (aria-label="1st letter, C,
  // correct", data-state="absent"), not in text, so without the first part a hint for Wordle or Connections is impossible.
  // The text uses innerText, never textContent: textContent also returns <script> and <style> bodies, which used to fill a
  // game page's whole budget with JavaScript.
  // IMPORTANT: this function is also stringified into a frame script, so it must not use anything outside itself.
  function readPageDom(doc) {
    const clean = (s) =>
      String(s || "")
        .replace(/\s+/g, " ")
        .trim();
    const shown = (el) => {
      try {
        return !el.getClientRects || el.getClientRects().length > 0;
      } catch {
        return true;
      }
    };
    const body = doc.body;
    if (!body) {
      return "";
    }
    // Some games are built inside shadow DOM (web components), which ordinary queries can't see into. Find those roots once
    // (privileged code can open closed ones too) so the board inside them is read like any other.
    const shadowRoots = [];
    try {
      let n = 0;
      const walk = (root) => {
        for (const el of root.querySelectorAll("*")) {
          if (++n > 6000) {
            return;
          }
          const sr = el.openOrClosedShadowRoot || el.shadowRoot;
          if (sr) {
            shadowRoots.push(sr);
            walk(sr);
          }
        }
      };
      walk(doc);
    } catch {}
    const deepAll = (sel) => {
      const out = [...doc.querySelectorAll(sel)];
      for (const r of shadowRoots) {
        out.push(...r.querySelectorAll(sel));
      }
      return out;
    };
    // ----- reading what's laid out, whatever it's built from -----
    // Text the way it looks: a new line wherever the page starts one, nothing that's hidden, and web components looked into. (textContent
    // runs neighbours together, "Alan Turing23 June 1912Maida Vale", and includes hidden copies and <style> bodies.)
    const view = doc.defaultView;
    const looks = new Map();
    const struck = new WeakSet(); // crossed out: a price from before the sale
    const lookOf = (el) => {
      let k = looks.get(el);
      if (k === undefined) {
        k = "block";
        try {
          const cs = view.getComputedStyle(el);
          k =
            cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse"
              ? "none"
              : cs.display === "contents"
                ? "contents"
                : cs.display === "inline" || cs.display === "ruby"
                  ? "inline"
                  : /^inline|^table-cell/.test(cs.display)
                    ? "box"
                    : "block";
          if (/line-through/.test(cs.textDecorationLine)) {
            struck.add(el);
          }
        } catch {}
        looks.set(el, k);
      }
      return k;
    };
    const DEAD = /^(?:script|style|noscript|template|svg|iframe|object|canvas|video|audio|select|datalist|head|link|meta)$/i;
    // what an element shows, web components included: a slot shows what was put in it
    const inside = (el) => {
      try {
        if (el.localName === "slot") {
          const put = el.assignedNodes({ flatten: true });
          return put.length ? [...put] : [...el.childNodes];
        }
        const sr = el.openOrClosedShadowRoot || el.shadowRoot;
        return [...(sr && sr.childNodes.length ? sr : el).childNodes];
      } catch {
        return [...(el.childNodes || [])];
      }
    };
    let visited = 0;
    const linesOf = (top) => {
      const out = [""];
      const nl = () => {
        if (out[out.length - 1].trim()) {
          out.push("");
        }
      };
      const go = (n, depth) => {
        if (n.nodeType === 3) {
          out[out.length - 1] += n.data;
          return;
        }
        if (n.nodeType !== 1 || depth > 60 || ++visited > 60000) {
          return;
        }
        const tag = n.localName;
        if (tag === "br") {
          nl();
          return;
        }
        if (tag === "img") {
          const alt = n.getAttribute("alt") || "";
          if (alt && alt.length <= 4) {
            out[out.length - 1] += alt;
          } // an emoji drawn as a picture
          return;
        }
        const how = DEAD.test(tag) ? "none" : lookOf(n);
        if (how === "none") {
          // stars and gauges are drawn, with what they say in a label: "4.5 out of 5 stars"
          return;
        }
        if (how === "block") {
          nl();
        } else if (how === "box") {
          out[out.length - 1] += " ";
        }
        const before = out.length,
          had = out[out.length - 1].length;
        for (const c of inside(n)) {
          go(c, depth + 1);
        }
        const said = out.length === before ? out[out.length - 1].slice(had) : "";
        if (struck.has(n) && /^\s*[^\d\s]{0,4}\s?\d[\d.,\s]*[^\d\s]{0,4}\s*$/.test(said)) {
          out[out.length - 1] = out[out.length - 1].slice(0, had) + " was " + said.trim() + " ";
        }
        if (out.length === before && !out[out.length - 1].slice(had).trim()) {
          const label = n.getAttribute("aria-label") || "";
          if (label.length < 80 && /\d/.test(label) && /\b(?:stars?|out of|rating|rated|score|%|percent)\b/i.test(label)) {
            out[out.length - 1] += " " + label + " ";
          }
        }
        if (how === "block") {
          nl();
        } else if (how === "box") {
          out[out.length - 1] += " ";
        }
      };
      go(top, 0);
      return out.map(clean).filter(Boolean);
    };
    // one line of text for an element: the quick way when nothing inside could be hidden or run together
    const textOf = (el, sep) => {
      if (!el.firstElementChild) {
        return clean(el.textContent);
      }
      const l = linesOf(el);
      return l.length ? l.join(sep || " ") : "";
    };
    // buttons and counters that come with every card, post and comment
    const BUTTONS =
      /^(?:[·•|,/\\–—…&+-]+|\(?opens? in (?:a )?new (?:tab|window)\)?|reply|replies|share|shared?|save[ds]?|likes?|dislike|follow(?:ing)?|unfollow|more|less|report|award|(?:up|down)?vote[sd]?|copy link|embed|hide|edit|delete|options|menu|(?:show|see|read|view|load) (?:more|less|all|details?)|learn more|details|add to (?:cart|bag|basket|wish ?list|favou?rites|list)|buy now|quick (?:view|look|shop)|compare|next|previous|prev|close|play|pause|(?:photo|image|slide) \d+ of \d+|skip to .{3,40}|advertisement|loading\W*|translate(?: post)?|show translation)$/i;
    const CONSENT =
      /(?:^|[-_\s])(?:cookie[-_]?(?:banner|consent|notice|bar|popup|law|wall|dialog|modal|message|policy-banner)s?|consent(?:[-_]?(?:banner|popup|modal|manager|wall))?|onetrust|didomi|gdpr|truste|qc-cmp\d?|cmp(?:box)?|sp_message_container|usercentrics|cookiebot|cybot\w*)(?=$|[-_\s\d])/i;
    const isConsent = (el) => {
      const c = el.className;
      return CONSENT.test((el.id || "") + " " + (typeof c === "string" ? c : (c && c.baseVal) || ""));
    };
    // One item of a list (a product, a post, a search result, a match) on one line, its parts separated by " · ". Said twice, for the eye
    // and for a screen reader, counts once.
    const asCard = (lines) => {
      const have = new Set(),
        out = [];
      for (const l of lines) {
        const k = l.toLowerCase();
        if (have.has(k) || BUTTONS.test(l)) {
          continue;
        }
        const last = out.length ? out[out.length - 1].toLowerCase() : "";
        if (last && k.length > 3 && last.includes(k)) {
          continue;
        }
        if (last.length > 3 && k.includes(last) && k.length < last.length + 60) {
          out[out.length - 1] = l;
          have.add(k);
          continue;
        }
        have.add(k);
        out.push(l);
      }
      return out;
    };
    const HEADS = { h1: "# ", h2: "## ", h3: "### ", h4: "### " };
    function readLaidOut(top) {
      const out = [],
        t0 = Date.now();
      let room = 160000;
      const put = (t) => {
        if (t && t !== out[out.length - 1] && room > 0) {
          out.push(t);
          room -= t.length + 1;
        }
      };
      const kindOf = (el) => {
        const c = typeof el.className === "string" ? el.className.trim().split(/\s+/)[0] || "" : "";
        return el.localName + "|" + (el.getAttribute("role") || "") + "|" + c;
      };
      const isPost = (el) =>
        el.localName === "article" || /^(?:article|listitem|row|option|gridcell)$/.test(el.getAttribute("role") || "");
      const walk = (el, depth) => {
        if (room <= 0 || depth > 70 || visited > 60000 || Date.now() - t0 > 1500) {
          return;
        }
        const tag = el.localName,
          role = el.getAttribute("role") || "";
        if (DEAD.test(tag) || lookOf(el) === "none") {
          return;
        }
        if (el !== top) {
          if (/^(?:nav|footer)$/.test(tag) || /^(?:navigation|contentinfo|search|banner|toolbar|menu|menubar|tablist)$/.test(role)) {
            return;
          }
          if ((tag === "aside" || role === "complementary") && !el.closest("article")) {
            return;
          }
          if (tag === "header" && !el.closest("article, main, [role=main]") && !el.querySelector("h1")) {
            return;
          }
          if (isConsent(el) || el.matches(".navbox, .reflist, .references, .toc, #toc, .mw-editsection")) {
            return;
          }
        }
        if (tag === "pre") {
          const code = String(el.textContent || "").replace(/^\n+|\s+$/g, "");
          if (code.length > 1) {
            put("```\n" + code.slice(0, 6000) + "\n```");
          }
          return;
        }
        if (HEADS[tag] || role === "heading") {
          const t = linesOf(el).join(" ");
          if (t) {
            put((HEADS[tag] || "## ") + t.slice(0, 200));
          }
          return;
        }
        if (tag === "tr" && el.children.length > 1 && !el.querySelector("table, p, h1, h2, h3")) {
          const cells = [...el.children].map((c) => textOf(c, ", ")).filter(Boolean);
          if (cells.length > 1 && cells.every((c) => c.length <= 300)) {
            put(cells.join(" | "));
            return;
          }
        }
        const nodes = inside(el),
          kids = nodes.filter((n) => n.nodeType === 1);
        if (tag === "button" || role === "button") {
          const t = linesOf(el).join(" ");
          if (t.length > 25) {
            put(t);
          } // a question that unfolds, a row that's pressed; not "Subscribe"
          return;
        }
        // a post, or a row of an app's list: everything in it belongs together
        if (isPost(el) && el !== top) {
          const l = asCard(linesOf(el)),
            n = l.reduce((a, x) => a + x.length + 3, 0);
          if (l.length && n <= (tag === "article" || role === "article" ? 1800 : 900)) {
            put((l.length > 1 ? "- " : "") + l.join(" · "));
            return;
          }
        }
        // the same kind of thing three times or more: a list of cards
        const count = new Map();
        for (const k of kids) {
          if (lookOf(k) !== "none" && !DEAD.test(k.localName)) {
            const s = kindOf(k);
            count.set(s, (count.get(s) || 0) + 1);
          }
        }
        let run = "";
        const endRun = () => {
          run = clean(run);
          if (run.length > 1 && !BUTTONS.test(run)) {
            put(run);
          }
          run = "";
        };
        for (const n of nodes) {
          if (n.nodeType === 3) {
            run += n.data;
            continue;
          }
          if (n.nodeType !== 1 || DEAD.test(n.localName)) {
            continue;
          }
          const how = lookOf(n);
          if (how === "none") {
            continue;
          }
          if (n.localName === "br") {
            endRun();
            continue;
          }
          const small = how === "inline" || how === "box";
          if (small && !n.querySelector("p, div, ul, ol, table, article, h1, h2, h3, h4, pre") && n.localName !== "slot" && !n.openOrClosedShadowRoot) {
            if (n.localName !== "button" && n.getAttribute("role") !== "button") {
              run += (how === "box" ? " " : "") + linesOf(n).join(" ") + (/\s$/.test(n.textContent || "") || how === "box" ? " " : "");
            }
            continue;
          }
          endRun();
          if (count.get(kindOf(n)) >= 3 && !/^(?:p|h[1-6]|section|main|pre|table|tbody|thead|tr|dl)$/.test(n.localName) && (n.textContent || "").length < 6000) {
            const l = asCard(linesOf(n)),
              len = l.reduce((a, x) => a + x.length + 3, 0);
            if (!l.length) {
              continue;
            }
            // (a card that's a list itself, "This week's top five", is read item by item)
            const holdsList =
              l.length >= 12 &&
              [...n.querySelectorAll("ul, ol, div, section")].some((x) => {
                const same = [...x.children].filter((c) => kindOf(c) === kindOf(x.children[0]) && (c.textContent || "").trim().length >= 40);
                return same.length >= 3;
              });
            if (!holdsList && len <= 900 && (l.length > 1 || n.localName === "li")) {
              put((l.length > 1 ? "- " : "") + l.join(" · "));
              continue;
            }
          }
          walk(n, depth + 1);
        }
        endRun();
      };
      walk(top, 0);
      return out;
    }
    // 1) the text
    // A discussion (a post and its replies) or a feed of posts is read whole: it used to stop at the first <article>, which on X is the
    // first post of the thread and on some forums the post without its replies. (Keep this list in step with THREAD_SITE.)
    const host = String((doc.location && doc.location.hostname) || "").replace(/^www\./, "");
    const THREADS =
      /(?:^|\.)(?:reddit\.com|news\.ycombinator\.com|x\.com|twitter\.com|bsky\.app|threads\.(?:net|com)|lobste\.rs|tildes\.net|stackoverflow\.com|stackexchange\.com|superuser\.com|serverfault\.com|askubuntu\.com|mathoverflow\.net)$/i;
    const articles = [...doc.querySelectorAll("article")].filter(
      (a) => !(a.parentElement && a.parentElement.closest("article"))
    );
    const sizes = articles.map((a) => String(a.textContent || "").length),
      total = sizes.reduce((a, b) => a + b, 0);
    const feed = articles.length > 1 && Math.max(...sizes) < total * 0.6; // several posts of similar size, not one article and its teasers
    const root =
      (THREADS.test(host) || feed
        ? doc.querySelector("main, [role=main]")
        : doc.querySelector("article, main, [role=main], #mw-content-text, #content")) || body;
    const skip = "nav, footer, aside, header, form, .navbox, .reflist, .references, .toc, #toc, .mw-editsection";
    const parts = [],
      BLOCKS = "h1,h2,h3,h4,p,li,blockquote,pre,tr,dt,dd",
      onPitchfork = /(?:^|\.)pitchfork\.com$/.test(host);
    let readers = 0;
    // Also read: table rows (a Wikipedia infobox, a spec sheet, standings: they weren't read at all), definition lists (spec sheets),
    // h4 headings, and code, which keeps its line breaks (it used to be squashed onto one line).
    // Notion: every block is a <div data-block-id>, with no <p> or <li>, so the page is read block by block, in order, with its kind
    const notionBody = /(?:^|\.)notion\.(?:so|com|site)$/.test(host) ? doc.querySelector(".notion-page-content") : null;
    if (notionBody) {
      const head = doc.querySelector(".notion-frame h1, .notion-page-controls + div h1, h1[placeholder]");
      if (head && clean(head.textContent)) {
        parts.push(clean(head.textContent));
      }
      for (const b of notionBody.querySelectorAll("[data-block-id]")) {
        const cls = String(b.className || "");
        let depth = 0;
        for (let p = b.parentElement; p && p !== notionBody; p = p.parentElement) {
          if (p.hasAttribute && p.hasAttribute("data-block-id")) {
            depth++;
          }
        }
        const ind = "  ".repeat(depth);
        if (/notion-table-block/.test(cls)) {
          for (const tr of b.querySelectorAll("tr")) {
            const cells = [...tr.children].map((c) => clean(c.textContent));
            if (cells.some(Boolean)) {
              parts.push(cells.join(" | "));
            }
          }
          continue;
        }
        if (b.parentElement && b.parentElement.closest(".notion-table-block")) {
          continue;
        }
        const leaf = [...b.querySelectorAll("[data-content-editable-leaf], [contenteditable]")].find(
          (x) => x.closest("[data-block-id]") === b
        );
        let t = leaf ? clean(leaf.innerText || leaf.textContent) : "";
        if (/notion-(?:page|alias)-block/.test(cls)) {
          t = clean(b.innerText || b.textContent);
          if (t) {
            parts.push(ind + "[Page] " + t);
          }
          continue;
        }
        if (/notion-code-block/.test(cls) && leaf) {
          parts.push(
            "```\n" +
              String(leaf.innerText || leaf.textContent || "")
                .trim()
                .slice(0, 6000) +
              "\n```"
          );
          continue;
        }
        if (!t) {
          continue;
        }
        const box = b.querySelector("input[type=checkbox], [role=checkbox]");
        const done = box && (box.checked || box.hasAttribute("checked") || box.getAttribute("aria-checked") === "true");
        parts.push(
          /notion-header-block/.test(cls)
            ? "# " + t
            : /notion-sub_sub_header-block/.test(cls)
              ? "### " + t
              : /notion-sub_header-block/.test(cls)
                ? "## " + t
                : /notion-bulleted_list-block/.test(cls)
                  ? ind + "- " + t
                  : /notion-numbered_list-block/.test(cls)
                    ? ind + "1. " + t
                    : /notion-to_do-block/.test(cls)
                      ? ind + (done ? "[x] " : "[ ] ") + t
                      : /notion-toggle-block/.test(cls)
                        ? ind + "▸ " + t
                        : /notion-quote-block/.test(cls)
                          ? ind + "> " + t
                          : ind + t
        );
      }
    }
    for (const el of notionBody
      ? []
      : root.querySelectorAll(
          "h1,h2,h3,h4,p,li,blockquote,pre,tr,dt,dd,.commtext,.toptext,[role=row],.review_body,.albumReviewText,.userReviewText"
        )) {
      if (el.closest(skip)) {
        continue;
      }
      const tag = el.localName;
      if (tag === "li" && el.querySelector(".tracklist_num")) {
        continue;
      } // Rate Your Music's track list ("1360" for track 1, 360): the page's own data has it
      if (onPitchfork && el.closest('[class*="ReviewListWrapper"]')) {
        // readers' reviews sit under the critic's: kept apart, each with its score, without the buttons and badges around it
        if (tag !== "li" || !/ReviewItem-/.test(String(el.className))) {
          continue;
        }
        const g = (s) => clean(el.querySelector(s) ? el.querySelector(s).textContent : ""),
          said = g('[class*="ClampContent"]'),
          gave = g('[class*="CircularRatingNumber"]');
        if (said.length > 8 && ++readers <= 12) {
          parts.push(
            `${readers === 1 ? "READERS' REVIEWS (by members of the public, not by Pitchfork's critic)\n" : ""}A reader${gave ? ` who gave it ${gave} out of 10` : ""}: ${said.slice(0, 600)}`
          );
        }
        continue;
      }
      if (
        onPitchfork &&
        el.closest('[data-testid="ListenerScore"], [class*="ReviewListTitle"], [class*="ListenerScoreWrapper"]')
      ) {
        continue;
      } // (the readers' score is in the page's own data)
      if (tag === "p" && el.closest(".commtext, .toptext")) {
        continue;
      } // read with its whole comment below
      if (el.parentElement && el.parentElement.closest(".review_body, .albumReviewText, .userReviewText")) {
        continue;
      } // read with its whole review below
      if (tag === "pre") {
        const code = String(el.textContent || "")
          .replace(/\r\n?/g, "\n")
          .replace(/[ \t]+$/gm, "")
          .replace(/\n{3,}/g, "\n\n")
          .replace(/^\n+|\s+$/g, "");
        if (code.length > 1) {
          parts.push("```\n" + code.slice(0, 6000) + "\n```");
        }
        continue;
      }
      let t;
      const divRow = tag !== "tr" && el.getAttribute("role") === "row";
      if (
        !divRow &&
        tag !== "tr" &&
        /^(?:p|li|dt|dd|h[1-4])$/.test(tag) &&
        el.closest("[role=row]") &&
        !el.closest("tr")
      ) {
        continue;
      } // read with its row
      if (tag === "tr" || divRow) {
        if (!divRow && el.querySelector("p, li, pre, table, h1, h2, h3")) {
          continue;
        } // its cells' own paragraphs are read on their own
        const cells = (
          divRow
            ? [...el.querySelectorAll("[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]")]
            : [...el.children].filter((c) => c.localName === "td" || c.localName === "th")
        ).map((c) =>
          textOf(c, ", ")
            .replace(/\[\d+\]/g, "")
            .trim()
        );
        const full = cells.filter(Boolean);
        if (full.length < 2 || full.some((c) => c.length > 300)) {
          continue;
        } // one cell, or long cells: a layout table, not data
        t = full.join(" | ");
      } else if (el.matches(".review_body, .albumReviewText, .userReviewText")) {
        // a review, with who wrote it and what they gave it
        const row = el.closest(".review, .albumReviewRow, .userReviewBlock, .userReviewRow"),
          g = (s) => clean(row && row.querySelector(s) ? row.querySelector(s).textContent : "");
        const im = row && row.querySelector(".review_rating img[alt]"),
          who = g(".review_user, .publication, .userReviewName"),
          rate = clean(im ? im.getAttribute("alt") : "") || g(".albumReviewRating, .rating");
        t =
          (who || rate ? `Review${who ? " by " + who : ""}${rate ? " (" + rate + ")" : ""}: ` : "") +
          clean(el.textContent);
      } else if (el.matches(".commtext, .toptext")) {
        // Hacker News: a comment's first paragraph isn't in a <p>; say who wrote it
        const row = el.closest("tr"),
          who = clean(row && row.querySelector(".hnuser") ? row.querySelector(".hnuser").textContent : "");
        t = (who ? who + ": " : "") + clean([...el.childNodes].map((n) => n.textContent).join(" "));
      } else if (/^(?:li|dt|dd|blockquote)$/.test(tag) && el.querySelector(BLOCKS)) {
        // a list item with paragraphs or a list inside: those are read on their own, so only its own words here (they used to come twice)
        const own = [],
          w = doc.createTreeWalker(el, 4);
        while (w.nextNode()) {
          const p = w.currentNode.parentElement;
          if (p && p.closest(BLOCKS) === el && !/^(?:script|style|noscript)$/.test(p.localName)) {
            own.push(w.currentNode.data);
          }
        }
        t = clean(own.join(""))
          .replace(/\[\d+\]/g, "")
          .trim();
      } else {
        t = (el.querySelector("style, script, br, [hidden], [aria-hidden=true]") ? textOf(el) : clean(el.textContent))
          .replace(/\[\d+\]/g, "")
          .trim();
      }
      if (t.length > 1) {
        parts.push((HEADS[tag] || "") + t);
      }
    }
    // a file shown in a code viewer that keeps it in a read-only text box (GitHub's file view)
    for (const ta of doc.querySelectorAll("textarea[readonly]")) {
      const v = String(ta.value || "");
      if (v.length > 200 && shown(ta)) {
        parts.push("```\n" + v.replace(/\r\n?/g, "\n").slice(0, 20000) + "\n```");
      }
    }
    const inner = (el) =>
      String((el && el.innerText) || "")
        .replace(/[ \t ]+/g, " ")
        .replace(/\s*\n\s*/g, "\n")
        .trim();
    let text = parts.join("\n");
    // Many pages keep little of what they show in paragraphs, lists and headings: shops, feeds, dashboards, search results and most web
    // apps are built from plain boxes, and all that came out of them was a few headings and stray numbers. There the page is read as it's
    // laid out. An article, where paragraphs hold nearly everything, stays as read above.
    let laidOut = [];
    if (!notionBody && !onPitchfork) {
      try {
        const whole = doc.querySelector("main, [role=main]");
        laidOut = readLaidOut(whole && String(whole.textContent || "").length > 400 ? whole : body);
        let t = laidOut.join("\n");
        if (t.length < 600 && whole) {
          const b = readLaidOut(body);
          if (b.join("\n").length > t.length * 1.5) {
            laidOut = b;
            t = b.join("\n");
          }
        }
        const sum = (list) => list.reduce((a, l) => a + l.length + 1, 0);
        const prose = sum(parts.filter((l) => l.length >= 80)); // paragraphs were found, and hold most of it: an article or a discussion
        const written = prose > 3000 && prose > text.length * 0.6;
        // cards count for more than their length: they keep each thing's parts together, where the other reading has them loose
        const cards = laidOut.filter((l) => l.startsWith("- ") && l.includes(" · "));
        // a feed of posts can be mostly paragraphs too, with every post's title, author and votes left out of them
        const names = cards.map((l) => l.slice(2).split(" · ").find((x) => x.length >= 15)).filter(Boolean);
        const lost = names.filter((x) => !text.includes(x.slice(0, 60))).length;
        const feed = names.length >= 5 && lost > names.length * 0.6 && sum(cards) > t.length * 0.5;
        if (
          feed ||
          t.length > text.length * (written ? 2 : 1.35) ||
          (!written && cards.length >= 6 && sum(cards) > t.length * 0.3 && t.length > text.length * 0.5)
        ) {
          text = t;
        } else {
          // what stands near the top in plain boxes (who wrote it, when, its score) isn't in the paragraphs
          const flat = clean(text).toLowerCase(),
            missed = [];
          for (const l of laidOut.slice(0, 30)) {
            const bare = clean(l.replace(/^(?:#+|-) /, ""));
            if (bare.length >= 12 && bare.length <= 400 && !/\b(?:donat\w+|cookies?|\d+ languages|subscribe|sign (?:in|up)|log ?in)\b/i.test(bare) && !flat.includes(bare.slice(0, 60).toLowerCase()) && missed.join(" ").length + bare.length < 800) {
              missed.push(bare);
            }
          }
          if (missed.length) {
            text = "Near the top of the page:\n" + missed.join("\n") + "\n\n" + text;
          }
        }
      } catch {}
    }
    // Something open on top of the page (a post, a job, a photo's comments) is what you're looking at, so it goes first; a cookie notice or
    // a sign-in wall isn't.
    try {
      for (const d of deepAll('[role=dialog], [aria-modal="true"], dialog[open]')) {
        if (!shown(d) || lookOf(d) === "none" || isConsent(d) || (d.parentElement && d.parentElement.closest("[role=dialog], dialog"))) {
          continue;
        }
        const r = d.getBoundingClientRect();
        if (r.width < 200 || r.height < 120) {
          continue;
        }
        const t = readLaidOut(d).join("\n");
        if (
          t.length < 60 ||
          /\b(?:cookies?|sign (?:in|up)|log ?in|create an account|subscribe|newsletter|your privacy|consent|turn on notifications|captcha|(?:complete|solve) (?:this|the) challenge|(?:you(?:'re| are)|not a) (?:human|robot))\b/i.test(t.slice(0, 300)) ||
          text.slice(0, 4000).includes(t.slice(0, 80))
        ) {
          continue;
        }
        text = "## Open on top of the page\n" + t.slice(0, 20000) + "\n\n## The page behind it\n" + text;
        break;
      }
    } catch {}
    // a page inside the page, from the same site (course sites, older web apps, embedded viewers)
    try {
      for (const fr of doc.querySelectorAll("iframe, frame")) {
        const fd = fr.contentDocument;
        if (!fd || !fd.body || !shown(fr)) {
          continue;
        }
        const r = fr.getBoundingClientRect();
        if (r.width < 250 || r.height < 150) {
          continue;
        }
        const t = String(fd.body.innerText || "")
          .replace(/[ \t\u00a0]+/g, " ")
          .replace(/\s*\n\s*/g, "\n")
          .trim();
        if (t.length > 200 && !text.includes(t.slice(0, 100))) {
          text += "\n" + t.slice(0, 60000);
        }
      }
    } catch {}
    if (text.length < 200) {
      const t = inner(root);
      if (t.length > text.length) {
        text = t;
      }
    }
    if (text.length < 200 && root !== body) {
      const t = inner(body);
      if (t.length > text.length) {
        text = t;
      }
    }
    if (text.length < 200 && shadowRoots.length) {
      // text that lives inside web components
      const t = shadowRoots
        .map((r) =>
          [...r.children]
            .filter((c) => !/^(?:script|style|template)$/i.test(c.localName))
            .map((c) => inner(c) || clean(c.textContent))
            .join("\n")
        )
        .join("\n")
        .trim();
      if (t.length > text.length) {
        text = (text ? text + "\n" : "") + t;
      }
    }
    // 2) what is on screen
    const NOISE =
      /^(?:close|menu|open menu|settings|help|share|search|back|home|more|log ?in|sign ?in|sign ?up|subscribe|account|profile|notifications?|dismiss|ok|got it|accept( all)?|reject( all)?|cookie.*|advertisement|skip to .*)$/i;
    const CHROME =
      "nav, footer, header, [role=navigation], [role=banner], [role=contentinfo], [role=dialog][aria-modal=true] [aria-label*=cookie i]";
    const lines = [],
      seen = new Set(),
      svgLetters = [];
    let budget = 3500,
      strong = 0,
      scanned = 0;
    const push = (s, isStrong) => {
      s = clean(s).slice(0, 160);
      if (s.length < 2 || seen.has(s) || s.length + 1 > budget) {
        return;
      }
      seen.add(s);
      lines.push(s);
      budget -= s.length + 1;
      if (isStrong) {
        strong++;
      }
    };
    const STATE_SEL =
      "[aria-label], [data-state], [evaluation], [aria-pressed], [aria-checked], [aria-selected], input, textarea, select, svg text";
    const sameKind = (el) => [...(el.parentElement?.children || [])].filter((c) => c.localName === el.localName);
    for (const el of deepAll(STATE_SEL)) {
      if (++scanned > 4000 || budget < 40) {
        break;
      }
      if (el.closest(CHROME) || !shown(el)) {
        continue;
      }
      const tag = (el.localName || "").toLowerCase();
      const all = String(el.textContent || "");
      if (all.length > 400) {
        continue;
      } // a label on a whole part of the page ("Main content"), not on a control
      const own = clean(all).slice(0, 60);
      if (tag === "text") {
        // letters drawn in SVG (Spelling Bee's hive, crossword cells)
        if (own && own.length <= 30) {
          svgLetters.push(own + (el.closest("[class*=center i]") ? " (centre)" : ""));
        }
        continue;
      }
      if (tag === "input" || tag === "textarea" || tag === "select") {
        const type = (el.getAttribute("type") || "").toLowerCase();
        if (/^(password|hidden|submit|button|image|file)$/.test(type)) {
          continue;
        }
        const name = clean(
          el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("name") || type || tag
        );
        if (/(?:url|token|csrf|nonce|captcha|session|^_|-id$|_id$)/i.test(name)) {
          continue;
        } // the page's own bookkeeping
        const val =
          type === "checkbox" || type === "radio" ? (el.checked ? "checked" : "") : clean(el.value).slice(0, 120);
        if (val) {
          push(`${name}: ${val}`, true);
        }
        continue;
      }
      const label = clean(el.getAttribute("aria-label"));
      const lc = label.toLowerCase();
      const ds = clean(el.getAttribute("data-state") || el.getAttribute("evaluation"));
      // a game tile that only carries its colour (no label): say where it is, so the board can be rebuilt
      if (!label && /^(?:correct|present|absent)$/i.test(ds) && tag !== "button") {
        const letter = (own || el.getAttribute("letter") || "").trim();
        if (/^[a-z]$/i.test(letter)) {
          const row = el.parentElement,
            rows = row ? sameKind(row) : [];
          push(
            `Row ${Math.max(1, rows.indexOf(row) + 1)}, tile ${sameKind(el).indexOf(el) + 1}: ${letter.toUpperCase()} (${ds.toLowerCase()})`,
            true
          );
          continue;
        }
      }
      if (/^(?:empty|none|default|idle|tbd|blank)$/i.test(ds) || /,\s*empty$/i.test(label)) {
        continue;
      } // an unused tile says nothing
      const states = [];
      if (ds && !lc.includes(ds.toLowerCase())) {
        states.push(ds);
      }
      const structured = /,/.test(label); // "1st letter, C, correct": the label itself is the state
      for (const a of ["aria-pressed", "aria-checked", "aria-selected"]) {
        if (el.getAttribute(a) === "true") {
          states.push(a.slice(5));
        }
      }
      if (!states.length && !structured) {
        // a label that only repeats the visible text ("add q" on the Q key), or a plain control, adds nothing
        if (!label || NOISE.test(label) || (own && (lc === own.toLowerCase() || lc.includes(own.toLowerCase())))) {
          continue;
        }
        if (!own) {
          continue;
        } // an icon button's name, not information
      }
      const name = label
        ? own && !lc.includes(own.toLowerCase())
          ? `${label}: ${own}`
          : label
        : own || clean(el.getAttribute("role")) || tag;
      push(name + (states.length ? ` (${states.join(", ")})` : ""), states.length > 0 || structured);
    }
    if (svgLetters.length) {
      push("Letters drawn on the board: " + svgLetters.slice(0, 60).join(" "), true);
    }
    // a grid of one-letter boxes: a crossword or a sudoku (a sign-in code has six at most)
    try {
      const boxes = deepAll('input[maxlength="1"]').filter((el) => shown(el));
      if (boxes.length >= 16) {
        push(
          `A grid of ${boxes.length} one-character boxes (${boxes.filter((b) => clean(b.value)).length} filled)`,
          true
        );
      }
    } catch {}
    // a board of squares drawn in SVG (the NYT crosswords): its size, from where the squares sit, tells a 5×5 Mini from a 9×9 Midi or
    // a 15×15 daily crossword. Only equal squares laid out in rows and columns count (black squares included), never a chart.
    try {
      for (const svg of deepAll("svg")) {
        const rects = [...svg.querySelectorAll("rect")];
        if (rects.length < 16 || rects.length > 1200 || svg.closest(CHROME) || !shown(svg)) {
          continue;
        }
        const num = (r, a) => Math.round(parseFloat(r.getAttribute(a)) || 0);
        const bySize = new Map();
        for (const r of rects) {
          const k = num(r, "width") + "x" + num(r, "height");
          bySize.set(k, (bySize.get(k) || 0) + 1);
        }
        const [k, n] = [...bySize].sort((a, b) => b[1] - a[1])[0];
        const [w, hgt] = k.split("x").map(Number);
        if (n < 16 || w <= 0 || Math.abs(w - hgt) > 1) {
          continue;
        }
        const cells = rects.filter((r) => num(r, "width") + "x" + num(r, "height") === k);
        const cols = new Set(cells.map((r) => num(r, "x"))).size,
          rows = new Set(cells.map((r) => num(r, "y"))).size;
        if (cols >= 3 && rows >= 3 && cols <= 30 && rows <= 30 && n <= rows * cols && n >= rows * cols * 0.7) {
          push(`A board of ${rows} rows × ${cols} columns of squares`, true);
          break;
        }
      }
    } catch {}
    // 3) the page's own data: the schema.org facts that shops, recipe sites, job boards and news sites embed for search engines. Exact,
    // and a few lines long, where the page itself may run to thousands of words (a recipe after a life story) or scatter them.
    const data = [],
      kinds = [];
    try {
      const items = [];
      const take = (o) => {
        if (!o || typeof o !== "object") {
          return;
        }
        if (Array.isArray(o)) {
          o.forEach(take);
          return;
        }
        if (o["@graph"]) {
          take(o["@graph"]);
        }
        items.push(o);
      };
      for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          take(JSON.parse(s.textContent));
        } catch {}
      }
      const S = (v) =>
        v == null
          ? ""
          : typeof v === "string" || typeof v === "number"
            ? clean(String(v).replace(/<[^>]+>/g, " "))
            : Array.isArray(v)
              ? v.map(S).filter(Boolean).join(", ")
              : clean(v.name || v.text || v["@value"] || "");
      const types = (o) => [].concat(o["@type"] || []).map(String);
      const dur = (v) => {
        const m = String(v || "").match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
        return m && (m[1] || m[2] || m[3])
          ? [m[1] && m[1] + " d", m[2] && m[2] + " h", m[3] && m[3] + " min"].filter(Boolean).join(" ")
          : "";
      };
      const day = (v) =>
        String(v || "")
          .slice(0, 16)
          .replace("T", " ");
      const moment = (v) => {
        const m = String(v || "").match(/T\d\d:\d\d(?::\d\d(?:\.\d+)?)?\s*(Z|[+-]\d\d:?\d\d)$/);
        return day(v) + (m ? " UTC" + (m[1] === "Z" ? "" : m[1].replace(/^(...)(\d\d)$/, "$1:$2")) : "");
      };
      const rating = (r) =>
        r && r.ratingValue
          ? `${S(r.ratingValue)} out of ${S(r.bestRating) || 5}` +
            (r.reviewCount || r.ratingCount
              ? ` (${S(r.reviewCount || r.ratingCount)} ${r.reviewCount ? "reviews" : "ratings"})`
              : "")
          : "";
      const place = (l) => {
        const a = l && (l.address || l);
        if (!a || typeof a !== "object") {
          return S(l);
        }
        return [S(l.name), S(a.streetAddress), S(a.addressLocality), S(a.addressRegion), S(a.addressCountry)]
          .filter(Boolean)
          .join(", ");
      };
      const add = (k, lines) => {
        const out = lines.filter((l) => l && (!/:\s*$/.test(l) || /^(?:Ingredients|Steps):$/.test(l)));
        if (out.length > 1 && !kinds.includes(k)) {
          kinds.push(k);
          data.push(...out);
        }
      };
      const songs = (a) =>
        `Tracks: ${a.length} songs, called ${a
          .slice(0, 40)
          .map((x) => `“${x}”`)
          .join(", ")}`; // (a song called “360” isn't 360 tracks)
      for (const o of items) {
        const t = types(o);
        if (t.some((x) => /^(?:Product|ProductGroup|IndividualProduct|Vehicle|Book|SoftwareApplication)$/.test(x))) {
          const offers = [].concat(o.offers || []).flatMap((x) => [].concat(x.offers || x));
          const of = offers[0] || {};
          const price =
            of.price != null
              ? `${S(of.price)} ${S(of.priceCurrency)}`
              : of.lowPrice != null
                ? `${S(of.lowPrice)}–${S(of.highPrice)} ${S(of.priceCurrency)}`
                : "";
          add("product", [
            `Product: ${S(o.name)}`,
            o.brand && `Brand: ${S(o.brand)}`,
            price &&
              `Price: ${price.trim()}` +
                (of.availability
                  ? ` (${String(of.availability)
                      .replace(/^.*\//, "")
                      .replace(/([a-z])([A-Z])/g, "$1 $2")
                      .toLowerCase()})`
                  : ""),
            o.aggregateRating && `Rating: ${rating(o.aggregateRating)}`,
            o.color && `Colour: ${S(o.color)}`,
            o.weight &&
              `Weight: ${S(o.weight.value != null ? `${o.weight.value} ${o.weight.unitText || o.weight.unitCode || ""}` : o.weight)}`,
            o.material && `Material: ${S(o.material)}`,
            // the spec sheet, when the site gives one: "Battery life: 30 hours"
            ...[]
              .concat(o.additionalProperty || [])
              .filter((x) => x && x.name && x.value != null)
              .slice(0, 14)
              .map((x) => {
                const n = S(x.name)
                    .replace(/[^\p{L}\p{N} '-]+/gu, " ")
                    .replace(/\s+/g, " ")
                    .trim()
                    .slice(0, 24),
                  v = S(x.value).slice(0, 80);
                return n.length > 1 &&
                  v &&
                  !/^(?:product|brand|price|rating|colou?r|description|weight|material)$/i.test(n)
                  ? `${n[0].toUpperCase()}${n.slice(1)}: ${v}${x.unitText ? " " + S(x.unitText) : ""}`
                  : /^(?:weight|material)$/i.test(n) && v && !o[n.toLowerCase()]
                    ? `${n[0].toUpperCase()}${n.slice(1).toLowerCase()}: ${v}${x.unitText ? " " + S(x.unitText) : ""}`
                    : "";
              }),
            o.description && `Description: ${S(o.description).slice(0, 300)}`,
          ]);
        } else if (t.includes("Recipe")) {
          const steps = []
            .concat(o.recipeInstructions || [])
            .flatMap((x) => (x && x.itemListElement ? [].concat(x.itemListElement) : [x]))
            .map(S)
            .filter(Boolean);
          add("recipe", [
            `Recipe: ${S(o.name)}`,
            o.recipeYield && `Makes: ${S([].concat(o.recipeYield)[0])}`,
            [
              o.prepTime && "prep " + dur(o.prepTime),
              o.cookTime && "cook " + dur(o.cookTime),
              o.totalTime && "total " + dur(o.totalTime),
            ]
              .filter((x) => x && !/ $/.test(x))
              .join(", ")
              .replace(/^./, (c) => c.toUpperCase()),
            o.aggregateRating && `Rating: ${rating(o.aggregateRating)}`,
            o.nutrition && o.nutrition.calories && `Calories: ${S(o.nutrition.calories)}`,
            "Ingredients:",
            ...[]
              .concat(o.recipeIngredient || [])
              .slice(0, 40)
              .map((x) => "- " + S(x)),
            steps.length ? "Steps:" : "",
            ...steps.slice(0, 20).map((x, i) => `${i + 1}. ${x.slice(0, 400)}`),
          ]);
        } else if (t.includes("JobPosting")) {
          const pay =
            o.baseSalary && o.baseSalary.value
              ? (() => {
                  const v = o.baseSalary.value;
                  const amt =
                    v.minValue != null ? `${S(v.minValue)}–${S(v.maxValue)}` : S(v.value != null ? v.value : v);
                  return `${amt} ${S(o.baseSalary.currency)}${v.unitText ? " per " + S(v.unitText).toLowerCase() : ""}`;
                })()
              : "";
          add("job", [
            `Job: ${S(o.title)}`,
            o.hiringOrganization && `Employer: ${S(o.hiringOrganization)}`,
            `Where: ${
              o.jobLocationType === "TELECOMMUTE"
                ? "remote"
                : []
                    .concat(o.jobLocation || [])
                    .map(place)
                    .join("; ")
            }`,
            pay && `Pay: ${pay.trim()}`,
            o.employmentType && `Type: ${S(o.employmentType)}`,
            o.datePosted && `Posted: ${day(o.datePosted)}`,
            o.validThrough && `Apply by: ${day(o.validThrough)}`,
          ]);
        } else if (t.some((x) => /Event$/.test(x))) {
          const of = [].concat(o.offers || [])[0] || {};
          add("event", [
            `Event: ${S(o.name)}`,
            o.startDate && `Starts: ${moment(o.startDate)}`,
            o.endDate && `Ends: ${moment(o.endDate)}`,
            o.location && `Where: ${place([].concat(o.location)[0])}`,
            of.price != null && `Tickets: ${S(of.price)} ${S(of.priceCurrency)}`.trim(),
            o.eventStatus && `Status: ${String(o.eventStatus).replace(/^.*\//, "")}`,
          ]);
        } else if (
          t.some((x) =>
            /^(?:LocalBusiness|Restaurant|CafeOrCoffeeShop|BarOrPub|Bakery|FastFoodRestaurant|FoodEstablishment|Hotel|LodgingBusiness|Store|\w+Store|Museum|TouristAttraction|MovieTheater)$/.test(
              x
            )
          )
        ) {
          add("place", [
            `Place: ${S(o.name)}`,
            o.address && `Address: ${place(o)}`,
            o.telephone && `Phone: ${S(o.telephone)}`,
            o.openingHours && `Hours: ${S(o.openingHours)}`,
            o.priceRange && `Price range: ${S(o.priceRange)}`,
            o.servesCuisine && `Cuisine: ${S(o.servesCuisine)}`,
            o.aggregateRating && `Rating: ${rating(o.aggregateRating)}`,
          ]);
        } else if (t.includes("MusicAlbum")) {
          const tr = []
            .concat((o.track && (o.track.itemListElement || o.track)) || [])
            .map((x) => S(x && x.item ? x.item : x))
            .filter(Boolean);
          add("album", [
            `Album: ${S(o.name)}`,
            o.byArtist && `Artist: ${S(o.byArtist)}`,
            o.datePublished && `Released: ${day(o.datePublished).slice(0, 10)}`,
            o.genre && `Genres: ${S(o.genre)}`,
            o.aggregateRating && `Rating: ${rating(o.aggregateRating)}`,
            tr.length && songs(tr),
          ]);
        } else if (t.some((x) => /(?:Article|BlogPosting)$/.test(x))) {
          add("article", [
            o.headline && `Headline: ${S(o.headline)}`,
            o.author && `By: ${S(o.author)}`,
            o.datePublished && `Published: ${day(o.datePublished)}`,
            o.dateModified && `Updated: ${day(o.dateModified)}`,
          ]);
        }
      }
      // Album pages on Rate Your Music, Album of the Year and Pitchfork: the names come from the page's title, which all three write in a
      // fixed way, and the scores from the words on the page ("Critic Score 95 Based on 28 reviews"), so a redesign doesn't break it.
      const path = String((doc.location && doc.location.pathname) || ""),
        ttl = clean(doc.title);
      const one = (sel) => clean(doc.querySelector(sel) ? doc.querySelector(sel).textContent : "");
      const all = (sel, n) =>
        [...new Set([...doc.querySelectorAll(sel)].map((e) => clean(e.textContent)).filter(Boolean))].slice(0, n);
      const seenText = () => String(body.innerText || body.textContent || "").replace(/[ \t\u00a0]+/g, " ");
      if (/(?:^|\.)(?:rateyourmusic|sonemic)\.com$/.test(host) && /^\/release\//.test(path)) {
        const m = ttl.match(/^(.+) by (.+?) \(([^)]*)\)/),
          txt = seenText();
        const row = (k) => {
          for (const tr of doc.querySelectorAll(".album_info tr, table tr")) {
            const c = [...tr.children];
            if (c.length === 2 && clean(c[0].textContent).toLowerCase() === k) {
              return clean(c[1].textContent);
            }
          }
          return "";
        };
        const rt = txt.match(/RYM Rating\s*([\d.]+)\s*\/\s*5(?:\.0)?\s*from\s*([\d,.]+)/i),
          rank = row("ranked");
        kinds.splice(0);
        data.splice(0);
        add("album", [
          `Album: ${m ? m[1] : one(".album_title")}`,
          `Artist: ${m ? m[2] : one(".album_artist_small a.artist, .album_info a.artist")}`,
          row("type") && `Type: ${row("type")}`,
          row("released") && `Released: ${row("released")}`,
          (rt || one(".avg_rating")) &&
            `RYM rating: ${rt ? rt[1] : one(".avg_rating")} out of 5${rt ? ` (${rt[2]} ratings)` : ""}`,
          rank && `Ranked: ${rank}`,
          (all(".release_pri_genres a.genre, .release_pri_genres .genre", 8).join(", ") || row("genres")) &&
            `Genres: ${all(".release_pri_genres a.genre, .release_pri_genres .genre", 8).join(", ") || row("genres")}`,
          all(".release_sec_genres a.genre, .release_sec_genres .genre", 8).length &&
            `Secondary genres: ${all(".release_sec_genres a.genre, .release_sec_genres .genre", 8).join(", ")}`,
          (one(".release_pri_descriptors") || row("descriptors")) &&
            `Descriptors: ${one(".release_pri_descriptors") || row("descriptors")}`,
          all(".tracklist_title", 40).length && songs(all(".tracklist_title", 40)),
        ]);
      } else if (/(?:^|\.)albumoftheyear\.org$/.test(host) && /^\/album\/\d/.test(path)) {
        const m = ttl.match(/^(.+?) - (.+?)(?: - (?:Reviews|Album|Ratings).*| \| .*)?$/),
          txt = seenText();
        const sc = (who) => {
          const x = txt.match(
            new RegExp(who + " score\\s*(\\d{1,3}|NR)\\s*(?:based on\\s*)?([\\d,]+)?\\s*(ratings?|reviews?)?", "i")
          );
          return x && x[1] !== "NR" ? `${x[1]} out of 100${x[2] ? ` (${x[2]} ${x[3] || "reviews"})` : ""}` : "";
        };
        const det = (k) => {
          const x = txt.match(new RegExp("^\\s*(.{2,160}?)\\s*/\\s*" + k + "\\s*$", "im"));
          return x ? clean(x[1]) : "";
        };
        const rev = [...doc.querySelectorAll(".albumReviewRow")]
          .slice(0, 14)
          .map((r) => {
            const g = (s) => clean(r.querySelector(s) ? r.querySelector(s).textContent : "");
            const p = g(".publication");
            return p ? `${p} ${g(".albumReviewRating")}`.trim() : "";
          })
          .filter(Boolean);
        kinds.splice(0);
        data.splice(0);
        add("album", [
          `Album: ${one(".albumTitle") || (m ? m[2] : "")}`,
          `Artist: ${one(".albumHeadline .artist, .artist") || (m ? m[1] : "")}`,
          det("Release Date") && `Released: ${det("Release Date")}`,
          sc("critic") && `Critic score: ${sc("critic")}`,
          sc("user") && `User score: ${sc("user")}`,
          det("Genres?") && `Genres: ${det("Genres?")}`,
          det("Labels?") && `Label: ${det("Labels?")}`,
          det("Producers?") && `Producer: ${det("Producers?")}`,
          rev.length && `Critics: ${rev.join("; ")}`,
          all(".trackTitle", 40).length && songs(all(".trackTitle", 40)),
        ]);
      } else if (/(?:^|\.)pitchfork\.com$/.test(host) && /^\/reviews\/albums\/[\w-]+/.test(path)) {
        const m = ttl.match(/^(.+?): (.+?)(?: Album Review)?(?: \| Pitchfork)?$/),
          info = {};
        for (const li of doc.querySelectorAll('[class*="InfoSliceListItem"]')) {
          const k = clean(
              li.querySelector('[class*="InfoSliceKey"]') ? li.querySelector('[class*="InfoSliceKey"]').textContent : ""
            )
              .replace(/:$/, "")
              .toLowerCase(),
            v = clean(
              li.querySelector('[class*="InfoSliceValue"]')
                ? li.querySelector('[class*="InfoSliceValue"]').textContent
                : ""
            );
          if (k && v) {
            info[k] = v;
          }
        }
        let best = "",
          score = one('[class*="ScoreCircle"] [class*="Rating"], [class*="ScoreCircle"] p');
        for (const s of doc.querySelectorAll("script:not([src])")) {
          const j = String(s.textContent || "").match(
            /"musicRating":\{"isBestNewMusic":(true|false),"isBestNewReissue":(true|false),"score":([\d.]+)/
          );
          if (j) {
            score = score || j[3];
            best = j[1] === "true" ? ", Best New Music" : j[2] === "true" ? ", Best New Reissue" : "";
            break;
          }
        }
        kinds.splice(0);
        data.splice(0);
        add("album", [
          `Album: ${one('h1[data-testid="ContentHeaderHed"]') || (m ? m[2] : "")}`,
          `Artist: ${one('[class*="SplitScreenContentHeaderArtist-"]') || (m ? m[1] : "")}`,
          score && `Pitchfork score: ${score} out of 10${best}`,
          (() => {
            const x = one('[data-testid="ListenerScore"]'),
              n = (x.match(/(\d{1,2}(?:\.\d)?)\s*$/) || [])[1],
              of = (x.match(/([\d,]+) readers?/i) || [])[1];
            return n && `Reader score: ${n} out of 10${of ? ` (${of} readers)` : ""}`;
          })(),
          info.genre && `Genres: ${info.genre}`,
          info.label && `Label: ${info.label}`,
          info["release date"] && `Released: ${info["release date"]}`,
          info.reviewed && `Reviewed: ${info.reviewed}`,
          (() => {
            const a = doc.querySelector('meta[name="author"]'),
              by = clean(a ? a.getAttribute("content") : "");
            return by && by.length < 80 && `Pitchfork's critic: ${by}`;
          })(),
        ]);
      }
      // Amazon doesn't embed product data: read its product page's own fields
      if (!kinds.includes("product") && doc.getElementById("productTitle")) {
        const q = (sel) => clean(doc.querySelector(sel) ? doc.querySelector(sel).textContent : "");
        const stars = doc.querySelector("#acrPopover");
        add("product", [
          `Product: ${q("#productTitle")}`,
          q("#bylineInfo") && `Brand: ${q("#bylineInfo")}`,
          (q("#corePriceDisplay_desktop_feature_div .a-price .a-offscreen") ||
            q("#corePrice_feature_div .a-price .a-offscreen") ||
            q("#apex_desktop .a-price .a-offscreen")) &&
            `Price: ${q("#corePriceDisplay_desktop_feature_div .a-price .a-offscreen") || q("#corePrice_feature_div .a-price .a-offscreen") || q("#apex_desktop .a-price .a-offscreen")}`,
          (clean(stars ? stars.getAttribute("title") : "") || q("#averageCustomerReviews .a-icon-alt")) &&
            `Rating: ${clean(stars ? stars.getAttribute("title") : "") || q("#averageCustomerReviews .a-icon-alt")}${q("#acrCustomerReviewText") ? " (" + q("#acrCustomerReviewText") + ")" : ""}`,
          q("#availability") && `Availability: ${q("#availability")}`,
        ]);
      }
    } catch {}
    // what kind of page the site says it is, and whether it's forum software: a discussion on any site, not only the well-known ones
    const metaOf = (...names) => {
      for (const n of names) {
        const m = doc.querySelector(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`),
          v = clean(m ? m.getAttribute("content") : "");
        if (v) {
          return v;
        }
      }
      return "";
    };
    try {
      const made = metaOf("generator", "application-name");
      if (
        /\b(?:discourse|phpbb|vbulletin|xenforo|invision|flarum|nodebb|mybb|lemmy|vanilla|simple machines)\b/i.test(made) ||
        doc.querySelector('meta[name="discourse_theme_id"], #phpbb, html#XF, html[data-app="public"][data-template^="thread"], [itemtype*="DiscussionForumPosting"], [itemtype*="QAPage"]') ||
        /"@type"\s*:\s*"(?:DiscussionForumPosting|QAPage)"/.test(
          [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join("\n").slice(0, 60000)
        )
      ) {
        kinds.push("discussion");
        data.push("Kind of page: a discussion, a post and its replies");
      }
      const about = [],
        have = (l) => data.some((x) => x.startsWith(l + ": "));
      const site = metaOf("og:site_name", "application-name"),
        desc = metaOf("description", "og:description", "twitter:description");
      if (site && site.length < 60) {
        about.push("Site: " + site);
      }
      if (desc.length > 30 && !have("Description")) {
        about.push("Summary: " + desc.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&(?:quot|#39);/g, "'").replace(/&amp;/g, "&").slice(0, 320));
      }
      const by = metaOf("author", "article:author", "parsely-author");
      if (by && by.length < 80 && !/^https?:/.test(by) && !have("By")) {
        about.push("By: " + by);
      }
      const out = metaOf("article:published_time", "datePublished", "date", "dc.date", "citation_publication_date", "citation_date");
      // papers and journals list their authors one tag each
      const authors = [...doc.querySelectorAll('meta[name="citation_author" i]')].map((m) => clean(m.getAttribute("content"))).filter(Boolean);
      if (authors.length && !have("By") && !have("Authors")) {
        about.push("Authors: " + authors.slice(0, 12).join("; ") + (authors.length > 12 ? ` and ${authors.length - 12} more` : ""));
      }
      const journal = metaOf("citation_journal_title", "citation_conference_title");
      if (journal) {
        about.push("Journal: " + journal.slice(0, 120));
      }
      if (/\d{4}/.test(out) && !have("Published")) {
        about.push("Published: " + out.slice(0, 16).replace("T", " "));
      }
      const crumbs = doc.querySelector('[aria-label*="breadcrumb" i], [class*="breadcrumb" i], [itemtype*="BreadcrumbList"]');
      if (crumbs && shown(crumbs) && !crumbs.querySelector("button, input, form") && clean(crumbs.textContent).length < 240) {
        const c = asCard(linesOf(crumbs)).filter((x) => !/^[>›»/]+$/.test(x)).slice(0, 6).join(" > ");
        if (c.length > 4 && c.length < 160) {
          about.push("Where it sits: " + c);
        }
      }
      // where you've scrolled to: "this section" and "what does this mean" are about what's in front of you
      if (view && view.scrollY > view.innerHeight * 0.6) {
        let at = "";
        for (const el of doc.querySelectorAll("h1, h2, h3, h4")) {
          const r = el.getBoundingClientRect();
          if (r.height && r.top < view.innerHeight * 0.5) {
            at = clean(el.textContent) || at;
          } else if (r.height && r.top > view.innerHeight) {
            break;
          }
        }
        let near = "";
        for (const y of [0.35, 0.5, 0.25, 0.65]) {
          const el = doc.elementFromPoint(view.innerWidth * 0.45, view.innerHeight * y),
            p = el && el.closest("p, li, blockquote, pre, td, dd, h2, h3");
          near = p ? clean(p.textContent) : "";
          if (near.length > 30) {
            break;
          }
        }
        if (at || near.length > 30) {
          about.push(
            "The user has scrolled to: " +
              [at && `the section “${at.slice(0, 80)}”`, near.length > 30 && `the part that says “${near.slice(0, 220)}”`].filter(Boolean).join(", ")
          );
        }
      }
      if (about.length) {
        kinds.push("page");
        data.push(...about);
      }
    } catch {}
    let dataBlock = data.join("\n");
    if (dataBlock.length > 3000) {
      dataBlock = dataBlock.slice(0, dataBlock.lastIndexOf("\n", 3000));
    }
    const head = dataBlock
      ? `=== THE PAGE'S OWN DATA (exact facts the site provides: ${kinds.join(", ")}) ===\n${dataBlock}`
      : "";
    // an ordinary page: nothing on screen that the text doesn't already say (letters drawn in SVG always count: a board)
    if (strong < 2 && svgLetters.length < 3) {
      return head ? head + "\n\n=== PAGE TEXT ===\n" + text : text;
    }
    return (
      (head ? head + "\n\n" : "") +
      "=== WHAT'S ON SCREEN (labels and states of the page's interactive elements, e.g. a game board, its tiles and its keys) ===\n" +
      lines.join("\n") +
      "\n\n=== PAGE TEXT ===\n" +
      text
    );
  }
  function extractInContent(extractLinks, readDom) {
    const doc = content.document;
    sendAsyncMessage("zia-ai:text", {
      title: doc.title,
      url: doc.location.href,
      text: readDom(doc),
      links: extractLinks ? extractLinks(doc) : [],
    });
  }

  // Read the live document from browser chrome first when it's reachable (only for pages in the parent process; with Fission
  // web pages are out of process and this returns nothing, so the frame script below does the real work).
  function extractFromDocument(doc) {
    return readPageDom(doc);
  }

  // Runs inside the page: reports text the user selects (after mouse/keyboard selection)
  function selectionWatcher() {
    let last = "";
    const read = () => {
      let t = "";
      try {
        t = content.getSelection()?.toString() || "";
      } catch {}
      try {
        // text selected in a box you're typing in isn't part of the page's selection
        const a = content.document.activeElement;
        if (
          !t.trim() &&
          a &&
          (a.localName === "textarea" ||
            (a.localName === "input" && /^(?:text|search|url|)$/i.test(a.getAttribute("type") || ""))) &&
          a.selectionEnd > a.selectionStart
        ) {
          t = a.value.slice(a.selectionStart, a.selectionEnd);
        }
      } catch {}
      t = t
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t\u00a0]+/g, (s) => (s.length > 1 && /^ +$/.test(s) ? s : " "))
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (!t) {
        last = "";
        return;
      }
      if (t === last) {
        return;
      }
      last = t;
      sendAsyncMessage("zia-ai:selection", { text: t.slice(0, 8000) });
    };
    // The last box on the page you were typing in, for the Insert button. Only you decide when something goes in it, and nothing is sent.
    let box = null;
    const typing = (el) => {
      el = el && el.nodeType === 1 ? el : el && el.parentElement;
      if (!el) {
        return null;
      }
      if (
        el.localName === "textarea" ||
        (el.localName === "input" && /^(?:text|search|)$/i.test(el.getAttribute("type") || ""))
      ) {
        return el.readOnly || el.disabled ? null : el;
      }
      return el.isContentEditable ? el.closest("[contenteditable]:not([contenteditable=false])") || el : null;
    };
    const note = (e) => {
      const b = typing(e.composedTarget || e.target);
      if (b) {
        box = { el: b, range: null };
      }
    };
    addEventListener("focusin", note, true);
    addEventListener("mousedown", note, true);
    addEventListener(
      "focusout",
      () => {
        try {
          const s = content.getSelection();
          if (box && box.el.isContentEditable && s.rangeCount && box.el.contains(s.getRangeAt(0).startContainer)) {
            box.range = s.getRangeAt(0).cloneRange();
          }
        } catch {}
      },
      true
    );
    addMessageListener("zia-ai:insert", (m) => {
      let ok = false;
      try {
        const doc = content.document;
        if (!box || !box.el.isConnected) {
          const b = typing(doc.activeElement);
          box = b ? { el: b, range: null } : null;
        }
        if (box && box.el.isConnected) {
          box.el.focus();
          if (box.range) {
            const s = content.getSelection();
            s.removeAllRanges();
            s.addRange(box.range);
          }
          // right after other words ("Dear Dana,") it starts on a new line, or after a space when it's one line itself
          let prev = "";
          if (box.el.isContentEditable) {
            const s = content.getSelection();
            if (s.rangeCount && s.isCollapsed) {
              const r = s.getRangeAt(0).cloneRange();
              r.setStart(box.el, 0);
              prev = r.toString();
            }
          } else if (box.el.selectionStart === box.el.selectionEnd) {
            prev = box.el.value.slice(0, box.el.selectionStart);
          }
          const lines = /\n/.test(m.data.text),
            glue =
              !prev.trim() || /\n\s*$/.test(prev)
                ? ""
                : lines
                  ? "\n"
                  : /\s$/.test(prev) && !box.el.isContentEditable
                    ? ""
                    : " ";
          ok = doc.execCommand("insertText", false, glue + m.data.text); // one step for the page's own undo, and the page notices the change
        }
      } catch {}
      sendAsyncMessage("zia-ai:inserted", { ok });
    });
    addEventListener("mouseup", () => content.setTimeout(read, 40), true);
    addEventListener("keyup", () => content.setTimeout(read, 40), true);
  }

