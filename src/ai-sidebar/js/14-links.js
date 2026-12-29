  // ---------- links: understanding them, picking the right ones, reading them ----------
  // The page's links arrive from extractPageLinks with their context. Here we (1) work out whether the user wants links
  // followed, (2) pick the right ones locally (explicit URLs, "the third source", names, keywords) so even the tiny
  // on-device model only has to choose between a short list, (3) open them and keep only the passages that matter for the
  // question, and (4) turn the model's [L3] labels back into real clickable links.
  const LSTOP = new Set(
    (
      "the and for with that this from what which who whom how why about page pages link links tell read open check look find any all are was were has have had can could does did " +
      "you your into onto over than then them they their there these those its me my our out get got want need please show give summarize summarise explain article articles first second third fourth fifth last next one two three"
    ).split(" ")
  );
  const ltokens = (s) =>
    (
      String(s || "")
        .toLowerCase()
        .match(/[\p{L}\p{N}]{3,}/gu) || []
    ).filter((w) => !LSTOP.has(w));
  const ORD_WORDS = {
    first: 1,
    second: 2,
    third: 3,
    fourth: 4,
    fifth: 5,
    sixth: 6,
    seventh: 7,
    eighth: 8,
    ninth: 9,
    tenth: 10,
    last: -1,
  };
  const LNOUN = "(links?|hyperlinks?|references?|citations?|footnotes?|sources?)";
  const LINK_NEAR =
    /\b(?:open|read|follow|check|visit|click|go (?:to|through)|look (?:at|into|through|up)|dig (?:into|through)|browse|fetch|pull up|scan|crawl|explore|summari[sz]e|compare|verify)\b[^.?!]{0,80}\b(?:links?|hyperlinks?|urls?|references?|citations?|footnotes?|sources?)\b|\b(?:links?|hyperlinks?|references?|citations?|sources?)\b[^.?!]{0,60}\b(?:on|in|from|within|inside|embedded)\b[^.?!]{0,40}\b(?:page|site|website|article|post|thread)\b/i;
  const LINKED_THING =
    /\blinked\s+(?:article|page|post|story|study|paper|report|docs?|documentation|site|source|video|thread|resource|content)s?\b|\b(?:article|page|post|study|paper|report|source)s?\s+(?:it|they|this|that|the \w+)\s+(?:links?|cites?|references?)\b/i;
  const LEARN_MORE =
    /\b(?:learn more|read more|original (?:source|study|paper|report|announcement)|primary source|where (?:did|does) (?:this|that|it|the \w+) come from)\b/i;
  function linkIntent(text) {
    const t = String(text || "");
    const urls = [
      ...new Set((t.match(/https?:\/\/[^\s<>()"'`]+/g) || []).map((u) => u.replace(/[.,;:!?\]]+$/, ""))),
    ].slice(0, 3);
    const ord = [];
    const add = (word, noun) => {
      const n = ORD_WORDS[word.toLowerCase()] ?? parseInt(word, 10);
      if (n && !ord.some((o) => o.n === n)) {
        ord.push({ n, refs: /^(?:refer|citation|footnote|source)/i.test(noun) });
      }
    };
    for (const m of t.matchAll(
      new RegExp(
        `\\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|\\d{1,3}(?:st|nd|rd|th))\\s+(?:\\w+\\s+)?${LNOUN}\\b`,
        "gi"
      )
    )) {
      add(m[1], m[2]);
    }
    for (const m of t.matchAll(
      new RegExp(`\\b${LNOUN}\\s*(?:#|no\\.?\\s*|number\\s*)?\\[?(\\d{1,3})\\]?(?!\\d)`, "gi")
    )) {
      add(m[2], m[1]);
    }
    // "what do these links say", "summarise the sources", "are any of the stories about Apple?": the links themselves are the subject
    const ABOUT_LINKS =
      /\b(?:these|those|the|all(?: of)?(?: the)?|every|each|any of the|which of the)\s+(?:links?|hyperlinks?|sources|references|linked (?:pages|articles)|stories|headlines|articles|posts)\b/i;
    const textWants = !!(
      ord.length ||
      LINK_NEAR.test(t) ||
      LINKED_THING.test(t) ||
      LEARN_MORE.test(t) ||
      WANTS_PAGE_LINKS.test(t) ||
      ABOUT_LINKS.test(t)
    );
    return { wants: textWants || urls.length > 0, textWants, urls, ord };
  }

  // "Is there a link to the docs?", "where can I change my plan?", "take me to pricing": they want to be pointed at a link on this page. The
  // list of links answers that. It used to be taken for "open the links and read them".
  const FINDS_LINK =
    /\b(?:what|which|list|show(?: me)?|give me|are there|is there|any|how many|find(?: me)?)\b[^.?!]{0,40}\blinks?\b|\blinks? (?:to|for)\b|\bwhere (?:can|do|would|should|could) (?:i|you|we) (?:find|get|go|see|download|buy|sign|log|contact|read|change|cancel|apply|register|watch|book|report)\b|\bwhere(?:'s| is| are) the\b.{0,40}\b(?:page|link|button|section|settings?|docs|documentation|menu|form)\b|\bhow (?:do|can) i (?:get to|find|contact|reach|navigate)\b|\btake me to\b|\bwhich page\b/i;
  const READS_LINK =
    /\b(?:say|says|said|open|summari[sz]e|follow|contents?|compare|go through|look (?:in|into|through)|read (?:the|these|those|that|this|each|all|it|them))\b/i;

  // ----- offering a web search (globe off) -----
  // Shown under an answer as a button, and only when two things agree: the model flagged it (or the answer admits the material
  // doesn't have it) AND there's a reason in the question or the answer, never for page tasks like summaries. The session adds
  // a cooldown on top, so it doesn't turn up all the time.
  const WEB_MARK = /[ \t]*\[\[\s*suggest-web\s*\]\][ \t]*\n?/gi;
  const PAGE_JOB =
    /\b(?:summari[sz]e|summary|tl;?dr|proofread|translate|rewrite|rephrase|reword|key (?:points|takeaways|moments)|takeaways|flashcards|explain (?:this|it|that) (?:simply|to me)|action items|outline)\b/i;
  const ADMITS_GAP =
    /\b(?:doesn'?t|does not|didn'?t|did not) (?:say|mention|cover|include|specify|state|give|list|show)\b|\bnot (?:mentioned|covered|stated|included|specified|listed|given|on (?:the|this) page|in (?:the|this) (?:page|article))\b|\bno (?:information|details?|mention|data)\b|\bcan'?t (?:find|see|tell|confirm)\b|\bisn'?t (?:on|in|covered|mentioned|stated|listed)\b|\b(?:i|we) don'?t (?:know|have)\b|\bbeyond (?:what|the) (?:the )?page\b/i;
  const NEEDS_NOW =
    /\b(?:latest|newest|current(?:ly)?|right now|today|tonight|this (?:week|month|year)|recent(?:ly)?|news|price|prices|cost|how much|release date|releas(?:e|ed|ing)|launch(?:es|ed|ing)?|coming out|come out|ship(?:s|ping)?|available|in stock|score|scores|result|results|standings|weather|who (?:won|is the current)|when (?:will|is|does|did)|still (?:open|available|on)|reviews?|compare|vs\.?|alternatives?)\b/i;
  function webWouldHelp(ask, answer, flagged) {
    const q = String(ask || ""),
      a = String(answer || "");
    if (!q.trim() || PAGE_JOB.test(q)) {
      return false;
    }
    const admits = ADMITS_GAP.test(a),
      now = NEEDS_NOW.test(q);
    return flagged ? admits || now : admits && now;
  }
  // ----- is this message about the page? -----
  // The page you're on stays attached after you send, and is re-read for each follow-up. A message that is plainly about something
  // else ("what's the capital of France?") is answered without it, so it doesn't crowd the small model's window or steer the
  // answer. It errs hard towards keeping the page: it is left out only when nothing in the message points at it (no "this"/"it",
  // no page words like "the article", no page task like summarise or hint) AND none of the message's real words appear anywhere
  // on the page. A follow-up to a message that already left the page out ("and Germany?") stays off the page too.
  // Returns { about: boolean, why: string }.
  const PAGE_NOUN =
    /\b(?:the|this|that|these|those) (?:album|record|band|artist|tracks?|sheet|spreadsheet|columns?|rows?|cells?|pull request|pr|diff|changes?|files?|issue|bug|terms|policy|agreement|contract|clauses?|event|show|job|role|position|company|employer|restaurant|place|dish|menu|slides?|repo|repository|project|page|article|post|video|site|website|author|writer|story|piece|thread|comments?|tweet|game|puzzle|board|chart|graph|table|list|recipe|product|review|paper|study|report|doc(?:ument)?|email|section|paragraph|link|image|picture|photo|tab|text|transcript|episode|podcast|track|song|listing|item|deal|offer|thing)s?\b|\b(?:on|in|from) (?:here|the screen|screen)\b/i;
  const PAGE_TASK =
    /\b(?:summari[sz]e|summary|tl;?dr|translate|proofread|fact-?check|key (?:points|takeaways|moments)|main points|takeaways|hint|clue|solve|spoiler|what does (?:it|this|that) (?:mean|say))\b/i;
  // a message about the answer just given, rather than about the page
  const ABOUT_ANSWER =
    /\b(?:your (?:last |previous )?(?:answer|reply|summary|list|table|draft|point)|you (?:just )?(?:said|wrote|mentioned|listed)|(?:the|that|this) (?:answer|summary|list|draft|version)|(?:the|that|this|your) (?:first|second|third|fourth|fifth|last|next) (?:point|one|item|part|bit|step|paragraph|sentence)|(?:make|keep|put|turn|rewrite|rephrase|reword|translate|say|shorten|expand|simplify|format) (?:it|that|this|them|those)|shorter|longer|simpler|again|instead|more detail|in (?:bullets?|bullet points|a table|plain (?:english|words))|go on|carry on|continue|elaborate|tell me more|explain (?:that|this|it|more|further))\b|^(?:more|why|how so|really)\b.{0,20}$/i;
  // "which one is lightest?", "which is better?", "the cheaper one"
  const CHOOSING =
    /\bwhich (?:one|ones|two|of (?:them|these|those|the))\b|\bwhich (?:is|are|has|have|was|were) (?:the )?(?:better|best|worse|worst|more|most|less|least|\p{L}{3,}(?:er|est))\b|\bthe \p{L}+ ones?\b/iu;
  const PRONOUN = /\b(?:this|that|these|those|it|its|it's|here|they|them|their|theirs|he|she|his|her|him|hers)\b/i;
  const EVERYDAY = new Set(
    (
      "make made making good best better time times year years people person thing things work works working way ways know like want write tell give help using use used does done mean means more much many some other really very just also well even still back after before first last long great little own same right look looking need new old big high different small large next early young important few public bad able " +
      "today tomorrow yesterday week month day night morning evening world life lot please thanks thank question answer idea example sure kind sort type part place point case fact number group problem " +
      "another again else similar instead okay yes yeah yep nope cool nice awesome perfect maybe actually basically something anything everything nothing someone anyone go going try trying show say said see"
    ).split(" ")
  );
  // the way a general question starts: "what's the capital of Peru?", "how do you boil an egg?"
  const ASKS_ANYTHING =
    /^(?:(?:hey|hi|ok(?:ay)?|so|and|btw|by the way|quick question|also)[,:]?\s+)*(?:what(?:'s| is| are| was| were| does| do| did)\b|who(?:'s| is| was| were| invented| wrote| won| made| discovered| founded)\b|when (?:is|was|were|did|does|do)\b|where (?:is|are|was|were)\b|why (?:is|are|do|does|did)\b|how (?:many|much|old|tall|far|big|long|do you|do i|does|to)\b|define\b|write (?:me )?an?\b)/i;
  function aboutPage(msg, page, prevSkipped) {
    const t = String(msg || "").replace(/[’‘]/g, "'");
    if (!page || page.none || !page.text) {
      return { about: true, why: "no page" };
    }
    // pages that every message is about: a puzzle you're playing (its board), a video (a transcript is speech, so questions rarely use
    // its words: "what's his main argument?"), and the email you have open ("make it more formal")
    const kind = pageKind(page);
    if (kind === "puzzle") {
      return { about: true, why: "a puzzle you're playing: every message is about its board" };
    }
    if (kind === "video") {
      return { about: true, why: "a video: every message is about it" };
    }
    if (kind === "mail") {
      return { about: true, why: "the email you have open" };
    }
    if (tableAsk(t) && pageTables(page.text).length) {
      return { about: true, why: "asks about figures, and the page has a table" };
    }
    if (!prevSkipped && CHOOSING.test(t)) {
      return { about: true, why: "chooses between things already being talked about" };
    }
    if (PAGE_NOUN.test(t) || PAGE_TASK.test(t) || ABOUT_PAGE.test(t)) {
      return { about: true, why: "points at the page" };
    }
    if (ASKS_BACK.test(t) || ASKS_ONLY_WHERE.test(t) || /\b(?:i|we) (?:just )?(?:searched|was searching|googled|looked up)\b/i.test(t)) {
      return { about: true, why: "asks how you got here" };
    }
    if (linkIntent(t).wants) {
      return { about: true, why: "asks about links" };
    }
    const terms = [...new Set(ftokens(t))].filter((w) => !QGENERIC.has(w) && !EVERYDAY.has(w) && !/^\d{1,2}$/.test(w));
    const hay =
      " " +
      String(page.title || "").toLowerCase() +
      " " +
      String(page.text || "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ") +
      " ";
    const stem = (w) => w.replace(/(?:ing|ed|es|s)$/, "");
    const onIt = (w) => hay.includes(" " + w) || (stem(w).length >= 4 && hay.includes(" " + stem(w)));
    const hit = terms.find(onIt);
    // A long page has most ordinary words on it somewhere: "capital" is in Alan Turing's article, and that says nothing about "what's the
    // capital of Peru?". There the name in the question settles it, when the page never mentions it and the rest is only a stray word.
    const names = [...new Set((t.replace(/^\W*\S+/, "").match(/(?<![.!?]\s)\b\p{Lu}[\p{L}\p{N}]{2,}/gu) || []).map((w) => w.toLowerCase()))];
    const stray =
      hit &&
      hay.length > 6000 &&
      names.length &&
      !names.some(onIt) &&
      ASKS_ANYTHING.test(t.trim()) &&
      !PRONOUN.test(t) &&
      terms.filter(onIt).length <= terms.length / 2 &&
      !terms.some((w) => onIt(w) && String(page.title || "").toLowerCase().includes(w));
    if (stray) {
      return { about: false, why: `never mentions “${names[0]}”` };
    }
    if (hit) {
      return { about: true, why: `mentions “${hit}”, which is on the page` };
    } // a word from the page wins, whatever came before
    const words = (t.match(/[\p{L}\p{N}']+/gu) || []).length;
    const tooShort = !terms.length || (terms.length === 1 && words < 3);
    if (prevSkipped && (PRONOUN.test(t) || tooShort)) {
      return { about: false, why: "carries on from a message that wasn't about the page" };
    }
    if (PRONOUN.test(t)) {
      return { about: true, why: "says this/it" };
    }
    if (tooShort) {
      return { about: true, why: "too short to tell" };
    }
    return { about: false, why: "none of its words are on the page" };
  }

  // relevance of every link to a request, from its text, the words around it, its heading and its address
  function rankLinks(links, query) {
    const pointing = FINDS_LINK.test(query || "");
    const q = new Set(ltokens(query).map(wordStem)),
      near = new Set([...q].flatMap(alikeOf).filter((w) => !q.has(w)));
    const wantsRefs =
      /\b(?:sources?|references?|cite[sd]?|citations?|footnotes?|stud(?:y|ies)|papers?|research|original|evidence|proof)\b/i.test(
        query || ""
      );
    const ranked = (links || []).map((l, i) => {
      let s = 0;
      if (q.size) {
        const tt = ltokens(l.title).map(wordStem),
          ct = ltokens(l.ctx).map(wordStem),
          st = ltokens(l.section).map(wordStem);
        let path = "";
        try {
          path = decodeURIComponent(new URL(l.url).pathname);
        } catch {}
        const ut = ltokens(path.replace(/[-_/.]+/g, " ")).map(wordStem),
          host = hostOf(l.url).toLowerCase();
        for (const w of q) {
          if (tt.includes(w)) {
            s += 3;
          }
          if (ct.includes(w)) {
            s += 1.2;
          }
          if (st.includes(w)) {
            s += 1;
          }
          if (ut.includes(w)) {
            s += 1.5;
          }
          if (host.includes(w)) {
            s += 2.5;
          } // "the nature link", "check the arxiv paper"
        }
        if (pointing && (tt.some((w) => near.has(w)) || ut.some((w) => near.has(w)))) {
          s += 1.5;
        } // "how do I reach them?" and a link called Contact
        if (s && tt.length && tt.every((w) => q.has(w))) {
          s += 2;
        } // the whole title is in the request
      }
      if (l.kind === "nav") {
        s -= pointing ? 0 : 1.5; // the site's menu is just where "where do I find…" is answered
      } else if (l.kind === "ref" || l.kind === "out") {
        s += wantsRefs ? 1.5 : 0.3;
      }
      return { ...l, i, s };
    });
    return ranked.sort((a, b) => b.s - a.s || a.i - b.i);
  }

  // How many of a page's links get opened, by effort. High and Max read most of them, if not all: on Apple Intelligence each is
  // first boiled down to short notes (three at a time), so its small window can still hold them all.
  const linkBudget = () => (provider() === "apple" ? [3, 3, 10, 16] : [4, 5, 15, 25])[effort() - 1];
  // A page that is mostly links (a news front page, Hacker News, a link roundup): little text for each link it has.
  function isLinkHub(page) {
    const content = (page?.links || []).filter((l) => l.kind !== "nav").length;
    const pt = String(page?.text || ""),
      e = pageHeadEnd(pt);
    const body = (e >= 0 ? pt.slice(e + PAGE_TEXT_SEP.length) : pt).length;
    return content >= 8 && body / content < 150;
  }
  // the links to open for a request that's about the page's links in general: the most relevant first, taking from each site in
  // turn so one site doesn't crowd out the rest, then every other content link until the budget is used
  function widePicks(links, query, max) {
    const ranked = rankLinks(links, query).filter((l) => l.kind !== "nav" && /^https?:/.test(l.url));
    const byHost = new Map();
    for (const l of ranked) {
      const hn = hostOf(l.url);
      if (!byHost.has(hn)) {
        byHost.set(hn, []);
      }
      byHost.get(hn).push(l);
    }
    const queues = [...byHost.values()],
      out = [];
    while (out.length < max && queues.some((q) => q.length)) {
      for (const q of queues) {
        if (q.length && out.length < max) {
          out.push({ ...q.shift(), why: "wide" });
        }
      }
    }
    return out.sort((a, b) => a.i - b.i); // back in page order, so "the third story" still means what it looks like
  }
  // which links should be opened for this request? explicit URLs and "the third link" are certain; names and keywords are
  // ranked locally; anything still unclear comes back as a short candidate list for the model to choose from
  function pickLinks(links, query, intent, max = 3) {
    const picks = [];
    const add = (l, why) => {
      if (l && /^https?:/.test(l.url) && !picks.some((p) => p.url === l.url)) {
        picks.push({ ...l, why });
      }
    };
    for (const u of intent.urls) {
      add({ title: hostOf(u) || u, url: u, kind: "out", ctx: "" }, "url");
    }
    const content = links.filter((l) => l.kind !== "nav");
    const refs = links.filter((l) => l.kind === "ref");
    for (const o of intent.ord) {
      const pool = o.refs && refs.length ? refs : content.length ? content : links;
      add(o.n === -1 ? pool[pool.length - 1] : pool[o.n - 1], "ordinal");
    }
    if (picks.length) {
      return { picks: picks.slice(0, max), candidates: [], confident: true };
    }
    const ranked = rankLinks(links, query);
    let cands = ranked.filter((l) => l.s >= 2.5).slice(0, 12);
    if (!cands.length && intent.wants) {
      // "read the sources": no names to match, so go by structure and spread across sites
      cands = widePicks(
        [
          ...links.filter((l) => l.kind === "ref"),
          ...links.filter((l) => l.kind === "out"),
          ...links.filter((l) => l.kind === "in"),
        ],
        query,
        Math.max(10, max)
      );
      return { picks: cands.slice(0, max), candidates: cands, confident: cands.length <= max };
    }
    const [a, b] = cands;
    if (a && a.s >= 5 && (!b || a.s >= b.s * 1.5)) {
      return { picks: [a], candidates: cands, confident: true };
    }
    if (cands.length && cands.length <= max) {
      return { picks: cands, candidates: cands, confident: true };
    }
    return { picks: cands.slice(0, max), candidates: cands, confident: false };
  }

  // What a page's links are, in a line or two: how many, which other sites, and what's in the site's own menu. Cheap enough to go with every
  // question, so "does it link to its sources?" or "can I change my address here?" has something to go on.
  function linksOverview(links, room = 300) {
    const list = links || [];
    if (list.length < 3) {
      return "";
    }
    const hosts = new Map();
    for (const l of list) {
      if (l.kind === "out" || l.kind === "ref") {
        const hn = hostOf(l.url);
        hosts.set(hn, (hosts.get(hn) || 0) + 1);
      }
    }
    const fill = (names, n) => {
      let out = "";
      for (const x of names) {
        if (out.length + x.length + 2 > n) {
          return out + "…";
        }
        out += (out ? ", " : "") + x;
      }
      return out;
    };
    const others = [...hosts.values()].reduce((a, b) => a + b, 0);
    const menu = [...new Set(list.filter((l) => l.kind === "nav" && l.title.length < 28).map((l) => l.title))];
    return (
      `The page has ${list.length}${list.length >= 240 ? " or more" : ""} links` +
      (others ? `, ${others} of them to other sites (${fill([...hosts].sort((a, b) => b[1] - a[1]).map((x) => x[0]), room * 0.45)})` : ", all within this site") +
      (menu.length > 1 ? `. In its menus: ${fill(menu, room * 0.45)}` : "") +
      "."
    );
  }
  // the numbered link list that goes into a prompt: the links most relevant to the request first (kept in page order),
  // trimmed to a character budget. The model refers to a link by its label, e.g. [L3].
  // compact (the on-device model): only links that have to do with the request, unless it's links that were asked for. The ones that merely
  // came first on the page used to fill the list, and it would bring them up.
  function linksPrompt(links, query, budget, n, compact) {
    if (!links?.length || budget < 120) {
      return "";
    }
    const pointing = FINDS_LINK.test(query || "") || linkIntent(query).wants;
    let ranked = rankLinks(links, query);
    if (compact) {
      const hits = ranked.filter((l) => l.s >= (pointing ? 1 : 2.5));
      ranked = hits.length >= 3 || !pointing ? hits : [...hits, ...ranked.filter((l) => !hits.includes(l) && l.kind !== "nav")];
    }
    const here = hostOf(links.find((l) => l.kind === "in" || l.kind === "nav")?.url || "");
    const lines = [];
    let used = 0;
    for (const l of ranked.slice(0, n)) {
      let path = "";
      try {
        const u = new URL(l.url);
        path = decodeURIComponent(u.pathname + (compact ? "" : u.search)).replace(/\/$/, "");
      } catch {}
      const host = hostOf(l.url);
      const ctx = l.ctx && l.ctx !== l.title ? l.ctx : "";
      const line = compact
        ? `L${l.i + 1} ${l.title.slice(0, 80)} (${host === here ? path.slice(0, 40) || "home page" : host}${l.kind === "nav" ? ", in the menu" : l.section && !l.title.includes(l.section) ? ", under “" + l.section.slice(0, 36) + "”" : ""})` +
          (pointing && ctx && l.title.length < 24 && l.kind !== "nav" ? `: “${ctx.slice(0, 80)}”` : "")
        : `L${l.i + 1}${l.kind === "ref" ? " [reference]" : l.kind === "nav" ? " [site menu]" : ""} ${l.title} — ${host}${path.slice(0, 60)}` +
          (l.section && !l.title.includes(l.section) ? ` (under “${l.section}”)` : "") +
          (ctx ? `\n    around it: “${ctx.slice(0, 150)}”` : "");
      if (used + line.length + 1 > budget) {
        break;
      }
      lines.push({ i: l.i, line });
      used += line.length + 1;
    }
    const over = linksOverview(links, compact ? 260 : 600);
    if (!lines.length) {
      return over ? "\n\n" + over : "";
    }
    lines.sort((a, b) => a.i - b.i);
    return `\n\n=== LINKS ON THIS PAGE (to point the user to one, write its label in square brackets like [L3]; never type a URL yourself) ===\n${over}${compact ? " The ones that fit the request:" : ""}\n${lines.map((x) => x.line).join("\n")}`;
  }
  // [L3] in an answer becomes a real link to the page's third link
  const expandLinkRefs = (text, links) =>
    !links?.length || !text.includes("[L")
      ? text
      : text
        .replace(/\[L(\d{1,3})(?: [^\]\n]{1,90})?\](?:\([^)\s]*\))?/g, (m, n) => {
          // (also when the model wrote the title or an address in with it: "[L46 Issues](https://…)")
          const l = links[+n - 1];
          return l ? `[${l.title.replace(/[\[\]()]/g, "").slice(0, 70)}](${l.url.replace(/\)/g, "%29")})` : m;
        })
        .replace(/(\[([^\]\n]{2,70})\]\(\S+?\)) \2(?![\p{L}\p{N}])/gu, "$1"); // "[L3] Downloads": its name was written out again

  // a linked page, reduced to what a reader needs: title, description and body lines (PDFs are read too)
  function readableFromHtml(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const meta = (sel) => (doc.querySelector(sel)?.getAttribute("content") || "").trim();
    const title = meta('meta[property="og:title"]') || (doc.title || "").trim();
    const desc = meta('meta[name="description"]') || meta('meta[property="og:description"]');
    // when the page was published, so "latest" questions can tell a fresh source from a stale one
    const date = (() => {
      const found = [];
      for (const sc of doc.querySelectorAll('script[type="application/ld+json"]')) {
        const t = sc.textContent || "";
        const m = t.match(/"datePublished"\s*:\s*"([^"]+)"/) || t.match(/"dateCreated"\s*:\s*"([^"]+)"/);
        if (m) {
          found.push(m[1]);
        }
      }
      found.push(
        meta('meta[property="article:published_time"]'),
        meta('meta[itemprop="datePublished"]'),
        meta('meta[name="date"]'),
        meta('meta[name="dc.date"]'),
        meta('meta[name="DC.date.issued"]'),
        meta('meta[name="publish-date"]'),
        doc.querySelector("time[datetime]")?.getAttribute("datetime") || "",
        meta('meta[property="article:modified_time"]'),
        meta('meta[property="og:updated_time"]')
      );
      for (const raw of found) {
        const t = Date.parse(raw);
        if (raw && !isNaN(t) && t > Date.parse("1995-01-01") && t < Date.now() + 864e5) {
          return new Date(t).toISOString().slice(0, 10);
        }
      }
      return "";
    })();
    // a review's score sits in a badge, not in the text
    const score = (() => {
      for (const sc of doc.querySelectorAll("script")) {
        const s = sc.textContent || "",
          pf = s.match(
            /"musicRating":\{"isBestNewMusic":(true|false),"isBestNewReissue":(true|false),"score":([\d.]+)/
          );
        if (pf) {
          return `Pitchfork score: ${pf[3]} out of 10${pf[1] === "true" ? ", Best New Music" : pf[2] === "true" ? ", Best New Reissue" : ""}`;
        }
        const r = /ld\+json/.test(sc.type || "") && s.match(/"reviewRating"\s*:\s*\{[^}]*\}/);
        if (r) {
          const v = r[0].match(/"ratingValue"\s*:\s*"?([\d.]+)/),
            b = r[0].match(/"bestRating"\s*:\s*"?([\d.]+)/);
          if (v) {
            return `Review score: ${v[1]}${b ? " out of " + b[1] : ""}`;
          }
        }
      }
      return "";
    })();
    doc
      .querySelectorAll(
        "script,style,noscript,nav,header,footer,aside,form,svg,iframe,template,[aria-hidden=true],.sidebar,#comments,.comments,.cookie-banner"
      )
      .forEach((n) => n.remove());
    const root =
      doc.querySelector("article, main, [role=main], #mw-content-text, #content, .post-content, .entry-content") ||
      doc.body;
    const lines = [],
      seen = new Set();
    for (const el of root?.querySelectorAll("h1,h2,h3,p,li,blockquote,dd,pre") || []) {
      const t = (el.textContent || "")
        .replace(/\s+/g, " ")
        .replace(/\[\d+\]/g, "")
        .trim();
      if (
        (t.length < (/^H/.test(el.tagName) ? 2 : 25) && !/\d(?:\.\d+)?\s*(?:\/|out of)\s*(?:5|10|100)\b/.test(t)) ||
        seen.has(t)
      ) {
        continue;
      } // (a rating, "4 out of 5", is short too)
      seen.add(t);
      lines.push(t);
    }
    let text = lines.join("\n");
    if (text.length < 300) {
      text = (root?.textContent || "").replace(/\s+/g, " ").trim();
    }
    return { title, desc: [score, desc].filter(Boolean).join("\n"), text, date };
  }
  // Pages and searches are remembered for a while, so a follow-up that needs the same source (or the same search) doesn't fetch it
  // again. Only successful results are kept; a small cap keeps memory flat.
  const memo = (max, ttl) => {
    const m = new Map();
    return {
      get(k) {
        const e = m.get(k);
        if (!e) {
          return undefined;
        }
        if (Date.now() - e.t > ttl) {
          m.delete(k);
          return undefined;
        }
        m.delete(k);
        m.set(k, e);
        return e.v;
      },
      set(k, v) {
        m.set(k, { v, t: Date.now() });
        while (m.size > max) {
          m.delete(m.keys().next().value);
        }
      },
    };
  };
  const pageMemo = memo(60, 20 * 60000),
    searchMemo = memo(40, 10 * 60000);
