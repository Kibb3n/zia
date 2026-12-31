  // ----- where you came from -----
  // What led to this page: the search you made, the page you were on, the tab this one was opened from. "Is this the one from the review I
  // was reading?" and "does this answer what I searched for?" need it. It's read from the tab's own back history on this computer. Only
  // names, sites and search words are used, never whole addresses (they can carry keys), and by default only for a model that runs on this
  // computer: a cloud model gets it only if the setting says so.
  const SEARCH_SITE = [
    [/^(?:www\.)?google\.[a-z.]{2,6}$/, "Google", "q"],
    [/^(?:www\.|cn\.)?bing\.com$/, "Bing", "q"],
    [/^(?:html\.|lite\.)?duckduckgo\.com$/, "DuckDuckGo", "q"],
    [/^search\.brave\.com$/, "Brave Search", "q"],
    [/^(?:www\.)?ecosia\.org$/, "Ecosia", "q"],
    [/^(?:www\.)?startpage\.com$/, "Startpage", "query"],
    [/^(?:www\.)?qwant\.com$/, "Qwant", "q"],
    [/^kagi\.com$/, "Kagi", "q"],
    [/^(?:[a-z]+\.)?search\.yahoo\.com$/, "Yahoo", "p"],
    [/^(?:www\.)?yandex\.[a-z.]{2,6}$/, "Yandex", "text"],
    [/^(?:www\.)?youtube\.com$/, "YouTube", "search_query"],
    [/^(?:www\.)?amazon\.[a-z.]{2,6}$/, "Amazon", "k"],
    [/^(?:www\.)?ebay\.[a-z.]{2,6}$/, "eBay", "_nkw"],
    [/^(?:www\.|old\.)?reddit\.com$/, "Reddit", "q"],
    [/^github\.com$/, "GitHub", "q"],
    [/^[a-z-]+\.wikipedia\.org$/, "Wikipedia", "search"],
  ];
  // { site, q } when an address is a search, else null
  function searchIn(url) {
    try {
      const u = new URL(url),
        s = SEARCH_SITE.find(([re]) => re.test(u.hostname));
      const q = s ? (u.searchParams.get(s[2]) || "").replace(/\s+/g, " ").trim() : "";
      return q ? { site: s[1], q: q.slice(0, 120) } : null;
    } catch {
      return null;
    }
  }
  const openedFrom = new WeakMap(); // tab -> { title, url } of the page whose link opened it, as it was then
  const onTabOpen = (e) => {
    try {
      const from = e.target.openerTab,
        url = from?.linkedBrowser?.currentURI?.spec || "";
      if (/^https?:/.test(url)) {
        openedFrom.set(e.target, { title: from.label || "", url });
      }
    } catch {}
  };
  // the pages before this one, oldest first: [{ title, url }]
  function pagesBefore(tab) {
    const out = [],
      br = tab?.linkedBrowser;
    if (!br) {
      return out;
    }
    const plain = (u) => String(u).split("#")[0];
    const add = (title, url) => {
      if (/^https?:/.test(url || "") && plain(url) !== plain(br.currentURI?.spec) && !out.some((p) => plain(p.url) === plain(url))) {
        out.push({ title: String(title || "").trim(), url });
      }
    };
    try {
      const sh = br.browsingContext?.sessionHistory || br.webNavigation?.sessionHistory?.legacySHistory;
      for (let i = (sh?.index ?? 0) - 1; sh && i >= 0 && out.length < 4; i--) {
        const e = sh.getEntryAtIndex(i);
        add(e.title, e.URI?.spec);
      }
    } catch {}
    const o = openedFrom.get(tab);
    if (o && out.length < 4) {
      add(o.title, o.url);
    }
    return out.reverse();
  }
  const sharesTrail = () => {
    const p = pref("camefrom", "local");
    return p === "all" || (p !== "false" && p !== "off" && staysHere());
  };
  // "searched Google for “boots”, then went to the page “The 10 best hiking boots” at outdoorgearlab.com, then opened this page", or ""
  // (in words: with arrows, the small model took a page's title for something that had been searched for)
  function cameFrom(tab, room = 320) {
    if (!sharesTrail()) {
      return "";
    }
    const steps = [];
    for (const p of pagesBefore(tab)) {
      const s = searchIn(p.url),
        host = hostOf(p.url);
      const said = s
        ? `searched ${s.site} for “${s.q}”`
        : `went to ${p.title && p.title !== p.url ? `the page “${tidyTitle(p.title).slice(0, 80)}” at ` : ""}${host}`;
      if (host && steps[steps.length - 1] !== said) {
        steps.push(said);
      }
    }
    while (steps.length > 3 || (steps.length > 1 && steps.join(", then ").length > room)) {
      steps.shift();
    } // the nearest steps matter most
    return steps.length ? steps.join(", then ").slice(0, room + 80) + ", then opened this page" : "";
  }
  // "what did the page I came from say?": that page is the one to read
  const ASKS_BACK =
    /\b(?:page|site|article|post|tab|result|review|thread|one)\s+(?:that\s+)?(?:i|we)\s+(?:just\s+)?(?:came from|was (?:just )?(?:on|reading|at)|were (?:just )?on|read (?:just )?before|had (?:open )?before)\b|\b(?:the )?(?:previous|last) (?:page|site|article)\b|\bwhere (?:did )?i (?:just )?(?:c[ao]me from|was)\b/i;
  const ASKS_ONLY_WHERE = /\b(?:how did i (?:get|end up)|where did i come from|what (?:did i|was i) search\w*|what page (?:did i|was i))\b/i;

