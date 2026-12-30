  // ---------- web search for models without a built-in tool (Apple, OpenAI-compatible, Ollama…) ----------
  // The model writes a query, we search from the browser, read the top pages, and hand the text back as
  // numbered sources the model cites as [1], [2]…
  async function fetchText(url, opts = {}, ms = 9000, signal) {
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), ms);
    const onAbort = () => c.abort();
    signal?.addEventListener("abort", onAbort);
    try {
      const res = await fetch(url, { credentials: "omit", redirect: "follow", ...opts, signal: c.signal });
      return {
        ok: res.ok,
        status: res.status,
        ctype: res.headers?.get?.("content-type") || "",
        text: await res.text(),
      };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  let googleSearchLastAt = 0;
  async function googleWebSearch(q, signal) {
    const gap = 3500 - (Date.now() - googleSearchLastAt);
    if (gap > 0) {
      await waitForRetry(gap, signal);
    }
    googleSearchLastAt = Date.now();
    // Google serves localized HTML here, so use the signed-in browser session when available.
    // Keep requests deliberately spaced; Google can still challenge automated requests with a CAPTCHA.
    const r = await fetchText(
      `https://www.google.com/search?q=${encodeURIComponent(q)}&num=8`,
      {
        credentials: "include",
        headers: { Accept: "text/html,application/xhtml+xml" },
      },
      10000,
      signal
    );
    if (!r.ok) {
      throw new Error("Google Search returned " + r.status);
    }
    const doc = new DOMParser().parseFromString(r.text, "text/html");
    const results = [];
    for (const a of doc.querySelectorAll("a")) {
      const h3 = a.querySelector("h3");
      if (!h3) {
        continue;
      }
      let href = a.getAttribute("href") || "";
      try {
        const u = new URL(href, "https://www.google.com");
        if (/google\.[^/]+$/i.test(u.hostname) && u.pathname === "/url") {
          href = u.searchParams.get("q") || u.searchParams.get("url") || "";
        } else {
          href = u.href;
        }
      } catch {
        continue;
      }
      if (!/^https?:\/\//i.test(href)) {
        continue;
      }
      let host = "";
      try {
        host = new URL(href).hostname;
      } catch {
        continue;
      }
      if (/(^|\.)google(?:\.[a-z0-9-]+)+$/i.test(host) || /(^|\.)googleusercontent\.com$/i.test(host)) {
        continue;
      }
      const box = a.closest("div.MjjYud, div.g, [data-sokoban-container]") || a.parentElement?.parentElement;
      const snippet = box?.querySelector(".VwiC3b, [data-sncf], .aCOpRe")?.textContent?.trim() || "";
      if (!results.some((x) => x.url === href)) {
        results.push({ title: h3.textContent.trim(), url: href, snippet });
      }
      if (results.length >= 8) {
        break;
      }
    }
    // Google's own answer, when it shows one (a featured snippet, a knowledge-panel fact, the weather, a calculation). Its class
    // names change now and then; when none of these match there is simply no answer box and nothing else is affected.
    const ANSWER_SEL = [
      ".hgKElc",
      ".IZ6rdc",
      ".Z0LcW",
      "[data-attrid='wa:/description'] span",
      ".kno-rdesc > span",
      "#cwos",
      ".LGOjhe",
      "[data-tts='answers'] span",
    ];
    for (const sel of ANSWER_SEL) {
      const el = doc.querySelector(sel);
      const t = (el?.textContent || "").replace(/\s+/g, " ").trim();
      if (t.length >= 2 && t.length <= 600) {
        const head = (
          doc.querySelector(".wob_loc, .PZPZlf[data-attrid='title'], [data-attrid='title']")?.textContent || ""
        )
          .replace(/\s+/g, " ")
          .trim();
        results.answer = (head && !t.includes(head) ? head + ": " : "") + t;
        break;
      }
    }
    if (!results.answer && doc.querySelector("#wob_tm")) {
      // the weather card
      const g = (sel) => (doc.querySelector(sel)?.textContent || "").trim();
      results.answer = `${g("#wob_loc")} ${g("#wob_dts")}: ${g("#wob_tm")}° ${g("#wob_dc")}`
        .replace(/\s+/g, " ")
        .trim();
    }
    return results;
  }
  const stripTags = (s) =>
    (s || "")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .trim();
  async function webSearch(q, signal) {
    const key = searchEngine() + "|" + String(q).toLowerCase().replace(/\s+/g, " ").trim();
    const hit = searchMemo.get(key);
    if (hit) {
      const c = hit.map((r) => ({ ...r }));
      if (hit.answer) {
        c.answer = hit.answer;
      }
      return c;
    } // copies: readSources marks results as it reads them
    const out = await webSearchRaw(q, signal);
    const copy = out.map((r) => ({ title: r.title, url: r.url, snippet: r.snippet }));
    if (out.answer) {
      copy.answer = out.answer;
    }
    searchMemo.set(key, copy);
    return out;
  }
  async function webSearchRaw(q, signal) {
    const enc = encodeURIComponent(q);
    const preferred = searchEngine();
    const ready = { duckduckgo: true, google: true, brave: !!searchSetup("brave"), searxng: !!searchSetup("searxng") };
    const order = [
      preferred,
      ...["duckduckgo", "google", "brave", "searxng"].filter((x) => x !== preferred && ready[x]),
    ];
    const label = (eng) =>
      ({ duckduckgo: "DuckDuckGo", google: "Google Search", brave: "Brave Search", searxng: "SearXNG" })[eng] || eng;
    const errors = [];
    for (const eng of order) {
      if (!ready[eng]) {
        if (eng === preferred) {
          errors.push("Add a Brave Search API key or SearXNG address in Zia's settings");
        }
        continue;
      }
      let answer = "";
      try {
        let results = [];
        if (eng === "brave") {
          const key = searchSetup("brave");
          const r = await fetchText(
            `https://api.search.brave.com/res/v1/web/search?q=${enc}&count=6`,
            { headers: { Accept: "application/json", "X-Subscription-Token": key } },
            9000,
            signal
          );
          if (!r.ok) {
            throw new Error("Brave Search returned " + r.status);
          }
          results = (JSON.parse(r.text).web?.results || []).map((x) => ({
            title: stripTags(x.title),
            url: x.url,
            snippet: stripTags(x.description),
          }));
        } else if (eng === "searxng") {
          const base = searchSetup("searxng").replace(/\/+$/, "");
          const r = await fetchText(`${base}/search?q=${enc}&format=json`, {}, 9000, signal);
          if (!r.ok) {
            throw new Error("SearXNG returned " + r.status + " (JSON output must be enabled on the instance)");
          }
          results = (JSON.parse(r.text).results || []).map((x) => ({
            title: x.title || "",
            url: x.url,
            snippet: x.content || "",
          }));
        } else if (eng === "google") {
          results = await googleWebSearch(q, signal);
          answer = results.answer || "";
        } else {
          const r = await fetchText(`https://html.duckduckgo.com/html/?q=${enc}`, {}, 9000, signal);
          if (!r.ok) {
            throw new Error("DuckDuckGo returned " + r.status);
          }
          const doc = new DOMParser().parseFromString(r.text, "text/html");
          for (const el of doc.querySelectorAll(".result")) {
            const a = el.querySelector("a.result__a");
            if (!a || el.classList.contains("result--ad")) {
              continue;
            }
            let href = a.getAttribute("href") || "";
            const m = href.match(/[?&]uddg=([^&]+)/);
            if (m) {
              href = decodeURIComponent(m[1]);
            }
            if (href.startsWith("//")) {
              href = "https:" + href;
            }
            if (!/^https?:\/\//.test(href)) {
              continue;
            }
            results.push({
              title: a.textContent.trim(),
              url: href,
              snippet: el.querySelector(".result__snippet")?.textContent.trim() || "",
            });
            if (results.length >= 6) {
              break;
            }
          }
        }
        results = results.filter((r) => /^https?:\/\//.test(r.url)).slice(0, 6);
        if (answer) {
          results.answer = answer;
        }
        if (results.length) {
          return results;
        }
        errors.push(`${label(eng)} returned no results (possibly rate-limited or challenged)`);
      } catch (e) {
        if (signal?.aborted) {
          throw e;
        } // only the user stopping ends the answer; a timeout just tries the next provider
        errors.push(`${label(eng)}: ${String(e.message || e).slice(0, 140)}`);
      }
    }
    throw new Error("Web search failed. " + errors.join("; ") + ". Check the search settings or try again.");
  }
  // ---------- writing and judging search queries ----------
  // Whatever the model writes is tidied (filler, stray labels and quotes removed, the year added for "latest"), and the results
  // are re-ranked by how well they match the question, so the pages that get read are the ones that actually answer it.
  const QFILLER = [
    /^(?:hey|hi|hello|ok(?:ay)?|so|well|please|pls|kindly|and|also)\b[,!.\s]*/i,
    /^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i,
    /^i(?:'|’)?\s*(?:d|would)?\s*(?:like|want|need|wanna)\s+(?:you\s+)?to\s+(?:know\s+)?/i,
    /^(?:i(?:'|’)d\s+like\s+to\s+know|let\s+me\s+know|tell\s+me|show\s+me|give\s+me)\b[,:\s]*/i,
    /^(?:search|google|research|browse|look)\s+(?:(?:the\s+)?(?:web|internet|online)\s+)?(?:for|about|up|into)\b[:,]?\s*/i,
    /^(?:search|google)\s+(?:the\s+)?(?:web|internet|online)\s+/i,
    /^(?:find\s+out|find|look\s+up|check)\s+(?:about\s+|online\s+|out\s+)?/i,
    /^explain\s+(?:to\s+me\s+)?(?=(?:how|what|why|the)\b)/i,
    /^(?:what|who|which)\s+(?:is|are|was|were)\s+(?:the\s+)?/i,
    /^(?:(?:what|who)['’]s|whats(?!\s+app\b))\s+(?:the\s+)?/i,
  ];
  const QGENERIC = new Set(
    "and the for with from what which who how why are was were has have had can does did you your com www http https org net".split(
      " "
    )
  );
  const qterms = (s) => [
    ...new Set(
      (
        String(s || "")
          .toLowerCase()
          .match(/[\p{L}\p{N}]+(?:[.+#'’-][\p{L}\p{N}]+)*/gu) || []
      ).filter((w) => (w.length >= 3 || /\d/.test(w)) && !/^20\d\d$/.test(w) && !LSTOP.has(w) && !QGENERIC.has(w))
    ),
  ];
  const sameQuery = (a, b) => qterms(a).sort().join(" ") === qterms(b).sort().join(" ");
  function tidyQuery(q, msg = "") {
    let s = String(q || "")
      .replace(/[“”]/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    s = s.replace(/^(?:SEARCH|QUERY|ALT)\s*:\s*/i, "").replace(/\s+(?:ALT|SAY|LINKS|SEARCH)\s*:.*$/i, "");
    s = s.replace(/^[\s*•>\-–—`'‘’]+/, "").replace(/[\s*`'‘’.,;:!?]+$/, "");
    const wrapped = s.match(/^"([^"]*)"$/);
    if (wrapped) {
      s = wrapped[1];
    }
    for (let i = 0; i < 4; i++) {
      const before = s;
      for (const re of QFILLER) {
        s = s.replace(re, "");
      }
      if (s === before) {
        break;
      }
    }
    s = s
      .replace(/[\s,]+(?:please|pls|thanks|thank you|online|on the (?:web|internet))$/i, "")
      .replace(/[\s.,;:!?]+$/, "")
      .trim();
    if ((s.match(/"/g) || []).length % 2) {
      s = s.replace(/"/g, "");
    } // an unbalanced quote makes search engines return nothing useful
    s = s.split(" ").slice(0, 16).join(" ").slice(0, 180);
    const recency = /\b(?:latest|newest|current(?:ly)?|most recent|up[- ]to[- ]date)\b/i;
    if (
      s &&
      (recency.test(s) || recency.test(msg)) &&
      !/\b20\d\d\b/.test(s) &&
      !/\b(?:today|tonight|yesterday|tomorrow|this (?:week|month)|right now|last night)\b/i.test(s)
    ) {
      s += " " + new Date().getFullYear();
    }
    return s;
  }
  // a year the model added by itself (it's told today's date): on a question time doesn't change, it only finds the wrong pages
  const TIMELY =
    /\b(?:latest|newest|new|current(?:ly)?|now|today|tonight|yesterday|tomorrow|recent(?:ly)?|upcoming|next|last|this (?:year|season|month|week)|news|price|prices|cost|costs|how much|cheap(?:est)?|deals?|release[ds]?|version|update[ds]?|scores?|standings|schedule|season|election|weather|best|top|when|still|yet)\b/i;
  // strict: a chat with no page, where the year has to be asked for. "When did he die" isn't about this year, and "frank herbert death date
  // 2026" had him die in it
  const NOWISH =
    /\b(?:latest|newest|current(?:ly)?|now|today|tonight|recent(?:ly)?|upcoming|next|this (?:year|season|month|week)|news|price|prices|weather|yet)\b/i;
  function dropGuessedYear(q, msg, known, strict) {
    if (strict ? NOWISH.test(msg) : TIMELY.test(msg) || TIMELY.test(q)) {
      return q;
    }
    const s = q
      .replace(/\b20\d\d\b/g, (y) => (known.includes(y) ? y : " "))
      .replace(/\s+/g, " ")
      .trim();
    return s || q;
  }
  // A slip in the question ("frace"), mended from the results the search engine found in spite of it: a word that's in none of them, when
  // two of them have one that's a single letter away. Otherwise every page seemed to say nothing about it, and more were read for nothing.
  function oneLetterOff(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) {
      return false;
    }
    let i = 0,
      j = 0;
    while (i < a.length && a[i] === b[i]) {
      i++;
    }
    while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) {
      j++;
    }
    const x = a.slice(i, a.length - j),
      y = b.slice(i, b.length - j);
    return (x.length <= 1 && y.length <= 1) || (x.length === 2 && x === y[1] + y[0]); // (or two letters swapped)
  }
  function mendQuery(q, results) {
    const seen = new Map();
    for (const r of results) {
      for (const w of new Set(qterms(`${r.title} ${r.snippet || ""}`))) {
        seen.set(w, (seen.get(w) || 0) + 1);
      }
    }
    for (const w of qterms(q)) {
      if (w.length < 4 || seen.has(w) || !/^\p{L}+$/u.test(w)) {
        continue;
      }
      const meant = [...seen].filter(([x, n]) => n >= 2 && oneLetterOff(w, x)).sort((a, b) => b[1] - a[1])[0];
      if (meant) {
        q = q.replace(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, "iu"), meant[0]);
      }
    }
    return q;
  }
  // when the model gives no query, build one from the message (with the page's subject when the message only says "it"/"this")
  function fallbackQuery(msg, page) {
    let s = tidyQuery(msg, msg);
    const vague =
      /\b(?:it|its|this|that|these|those|they|them|he|she|his|her|there)\b/i.test(s) || qterms(s).length < 2;
    if (vague && page?.title) {
      const title = page.title
        .replace(/\s*[:|]\s*r\/\w+\s*$/i, "")
        .replace(/\s+[|\-–—·•]\s+[^|\-–—·•]{2,40}$/, "")
        .trim();
      s = (title.split(/\s+/).slice(0, 10).join(" ") + " " + s).trim();
    }
    return (s || String(msg || "")).slice(0, 200);
  }
  // "what is this about?" means nothing to a search engine: when the query still says it/this/that (or has almost no words),
  // put the page's subject in front of it
  function anchorQuery(q, msg, page) {
    if (!page?.title) {
      return q;
    }
    const vague = /\b(?:it|its|this|that|these|those|they|them|he|she|there)\b/i.test(q) || qterms(q).length < 2;
    if (!vague) {
      return q;
    }
    const title = page.title
      .replace(/\s*[:|]\s*r\/\w+\s*$/i, "")
      .replace(/\s+[|\-–—·•]\s+[^|\-–—·•]{2,40}$/, "")
      .trim()
      .split(/\s+/)
      .slice(0, 12)
      .join(" ");
    const rest = q
      .replace(/\b(?:it|its|this|that|these|those|they|them|he|she|there|about|what|is|are|whats)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return tidyQuery(`${title} ${rest}`.trim(), msg);
  }
  const UNREADABLE =
    /(?:^|\.)(?:pinterest\.[a-z.]+|facebook\.com|instagram\.com|tiktok\.com|x\.com|twitter\.com|linkedin\.com)$/;
  const PRIMARY_HOST =
    /(?:^|\.)(?:wikipedia\.org|github\.com|developer\.mozilla\.org|arxiv\.org|nih\.gov|who\.int|apnews\.com|reuters\.com|nature\.com|[a-z0-9-]+\.gov(?:\.[a-z]{2})?|[a-z0-9-]+\.edu|docs\.[a-z0-9.-]+|support\.[a-z0-9.-]+)$/;
  const THIN_HOST = /(?:^|\.)(?:quora\.com|answers\.com|ehow\.com|slideshare\.net|scribd\.com)$/;
  const normUrl = (u) => {
    try {
      const x = new URL(u);
      for (const k of [...x.searchParams.keys()]) {
        if (/^(?:utm_|fbclid|gclid|ref$)/i.test(k)) {
          x.searchParams.delete(k);
        }
      }
      return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/$/, "") + x.search).toLowerCase();
    } catch {
      return u;
    }
  };
  // how well one result matches the question: terms in its title, snippet, address and site, weighted, plus how much of the question it covers
  function scoreResult(r, terms, rank) {
    const title = qterms(r.title),
      snip = qterms(r.snippet),
      host = hostOf(r.url).toLowerCase();
    let path = "";
    try {
      path = decodeURIComponent(new URL(r.url).pathname);
    } catch {}
    const urlT = qterms(path.replace(/[-_/.]+/g, " "));
    let s = 0,
      hit = 0;
    for (const w of terms) {
      let w1 = 0;
      if (title.includes(w)) {
        w1 += 3;
      }
      if (snip.includes(w)) {
        w1 += 1.5;
      }
      if (urlT.includes(w)) {
        w1 += 1.5;
      }
      if (host.includes(w)) {
        w1 += 2;
      }
      if (w1) {
        hit++;
      }
      s += w1;
    }
    const cover = terms.length ? hit / terms.length : 1;
    s += cover * 4 + Math.max(0, 6 - rank) * 0.4;
    if (UNREADABLE.test(host)) {
      s -= 3;
    } // login walls: the page can't be read anyway
    if (PRIMARY_HOST.test(host)) {
      s += 1.2;
    } // official, reference and primary-source sites are a safer bet than content farms
    if (THIN_HOST.test(host)) {
      s -= 1.5;
    }
    return { s, cover };
  }
  // Searches with the model's query; if the results don't match the question (or a second angle was asked for), tries another
  // wording, merges everything, drops duplicates, and ranks by relevance with at most two results per site.
  async function smartSearch(q, alt, signal, userMsg) {
    const queries = [q];
    const first = await webSearch(q, signal);
    const terms1 = qterms(q);
    const weak = (list) =>
      terms1.length >= 2 && !list.slice(0, 4).some((r, i) => scoreResult(r, terms1, i).cover >= 0.5);
    let second = alt && !sameQuery(alt, q) ? alt : "";
    if (!second && (first.length < 3 || weak(first))) {
      const fb = tidyQuery(userMsg, userMsg);
      second = fb && !sameQuery(fb, q) ? fb : terms1.length > 5 ? terms1.slice(0, 5).join(" ") : "";
    }
    let extra = [];
    if (second) {
      try {
        extra = await webSearch(second, signal);
        queries.push(second);
      } catch (e) {
        if (signal?.aborted) {
          throw e;
        }
      }
    }
    const seen = new Map();
    [first, extra].forEach((list) =>
      list.forEach((r, i) => {
        const k = normUrl(r.url),
          prev = seen.get(k);
        if (prev) {
          prev.rank = Math.min(prev.rank, i);
          prev.hits++;
        } else {
          seen.set(k, { r, rank: i, hits: 1 });
        }
      })
    );
    const terms = [...new Set([...terms1, ...(second ? qterms(second) : [])])];
    const ranked = [...seen.values()]
      .map((x) => ({ ...x, sc: scoreResult(x.r, terms, x.rank).s + (x.hits > 1 ? 2 : 0) }))
      .sort((a, b) => b.sc - a.sc);
    const perHost = new Map(),
      keep = [],
      rest = [];
    for (const x of ranked) {
      const hn = hostOf(x.r.url),
        n = perHost.get(hn) || 0;
      if (n < 2) {
        perHost.set(hn, n + 1);
        keep.push(x.r);
      } else {
        rest.push(x.r);
      }
    }
    return { results: [...keep, ...rest].slice(0, 6), queries, answer: first.answer || extra.answer || "" };
  }
  // Opens the top results. Each page keeps `evidence` (the passages that matter for the question, about 3,800 characters: this is
  // what the answer is checked against), `text` (a shorter version that goes to the model) and `date` (when it was published).
  async function readSources(results, signal, cap, query, chips, o = {}) {
    const one = async (r, chip) => {
      if (r.tried) {
        return !!r.evidence;
      }
      r.tried = true;
      try {
        const pg = await fetchReadable(r.url, signal, { ms: 7000 });
        if (pg.ok && pg.text) {
          const score = (String(pg.desc || "").match(/^(?:Pitchfork|Review) score: .+$/m) || [""])[0]; // from the site's own data
          if (score) {
            pg.text = score + "\n" + pg.text.replace(score + "\n", "");
          }
          r.evidence = focusText(pg.text, query || r.title, Math.max(cap, 3800));
          if (score && !r.evidence.includes(score)) {
            r.evidence = score + "\n" + r.evidence;
          }
          r.text = r.evidence.length <= cap ? r.evidence : focusText(pg.text, query || r.title, cap);
          r.date = pg.date || "";
          if (o.keep) {
            r.whole = pg.text.slice(0, o.keep);
          }
          chip?.done();
          return true;
        }
        chip?.fail();
      } catch (e) {
        if (signal?.aborted) {
          throw e;
        }
        chip?.fail();
      }
      // the page wouldn't open: the search engine's snippet still says something, so it stays usable as a (short) source
      if (r.snippet && r.snippet.length >= 40) {
        r.evidence = r.text = r.snippet;
        r.snippetOnly = true;
      }
      return false;
    };
    const first = o.first || 3;
    const wave = await Promise.all(results.slice(0, first).map((r, i) => one(r, chips?.[i])));
    const missing = wave.filter((ok) => !ok).length;
    if (missing) {
      await Promise.all(results.slice(first, first + missing).map((r) => one(r)));
    } // a page that wouldn't open is replaced by the next result
  }
  // Do the pages that were read actually talk about what was asked? Measured on the query's own words, in code, not by the model.
  function evidenceCoverage(results, query) {
    const terms = [...new Set(ftokens(query).filter((w) => !/^20\d\d$/.test(w)))];
    const read = results.filter((r) => r.evidence);
    if (!terms.length) {
      return { union: 1, best: 1 };
    }
    if (!read.length) {
      return { union: 0, best: 0 };
    }
    const all = new Set();
    let best = 0;
    for (const r of read) {
      const t = new Set(ftokens(r.evidence + " " + r.title));
      const hit = terms.filter((w) => t.has(w));
      hit.forEach((w) => all.add(w));
      best = Math.max(best, hit.length / terms.length);
    }
    return { union: all.size / terms.length, best };
  }
  // The sources that go to the model: the pages that best match the question (newer ones first when it is about something
  // current), at most k of them. The small model gets three; bigger models also keep a couple of unread results as snippets.
  const FRESH_Q =
    /\b(?:latest|newest|current(?:ly)?|now|today|tonight|this (?:week|month|year)|recent(?:ly)?|news|price|prices|cost|release|version|score|standings|20(?:2[4-9]|3\d))\b/i;
  function chooseSources(results, query, ask, k) {
    const terms = [...new Set(ftokens(query))];
    const fresh = FRESH_Q.test(query + " " + ask);
    const score = (r) => {
      if (!r.evidence) {
        return -1;
      }
      let v = terms.length
        ? terms.filter((w) => new Set(ftokens(r.evidence + " " + r.title)).has(w)).length / terms.length
        : 1;
      if (fresh && r.date) {
        const age = (Date.now() - Date.parse(r.date)) / 31557600000;
        v += age < 1 ? 0.15 : age > 3 ? -0.2 : 0;
      }
      return v;
    };
    const read = results
      .map((r, i) => ({ r, i, v: score(r) }))
      .filter((x) => x.v >= 0)
      .sort((a, b) => b.v - a.v || a.i - b.i)
      .slice(0, k)
      .map((x) => x.r);
    const rest = results.filter((r) => !read.includes(r));
    return k >= 5 ? [...read, ...rest.slice(0, Math.max(0, 5 - read.length))] : read.length ? read : rest.slice(0, k);
  }
  // Runs fn over items, at most n at a time, keeping the results in order. AFM Server handles three requests at once by default
  // (more queue up), so helper calls that don't depend on each other (notes on each source, the parts of a long page) go three
  // at a time instead of one after another.
  const MODEL_PARALLEL = 3;
  async function pool(items, n, fn) {
    const out = new Array(items.length);
    let next = 0;
    const worker = async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    };
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
    return out;
  }
  // The small model reads each page as short notes (exact figures and names) instead of a few cut-off hundred characters.
  async function noteSources(list, ask, signal, step) {
    const todo = list.filter((r) => r.evidence && r.evidence.length >= 900 && !r.snippetOnly);
    if (!todo.length) {
      return;
    }
    step?.set(todo.length === 1 ? `Taking notes on ${hostOf(todo[0].url)}` : `Taking notes on ${todo.length} sources`);
    await pool(todo, MODEL_PARALLEL, async (r) => {
      try {
        const out = (
          await askOnce(
            NOTES_SYSTEM,
            `Request: ${String(ask).slice(0, 300)}\n\nExcerpt from “${r.title}” (${hostOf(r.url)}):\n${r.evidence}`,
            signal,
            true,
            900
          )
        ).trim();
        if (out && !/^NONE\b/i.test(out)) {
          r.text = out.replace(/\s+/g, " ").slice(0, 600);
        }
      } catch (e) {
        if (signal?.aborted) {
          throw e;
        }
      }
    });
  }
  // What a chat with no page gives the small model from each result: how the page opens, which is where most pages say what their subject
  // is, then the passages about the question, without the empty headings and stubs in between. From loose passages alone it said the
  // prime minister was "Home Secretary Shabana", and gave the film industry's jobs as Madrid's population.
  function sharpen(r, query, cap) {
    if (!r.whole) {
      return;
    }
    const about = qterms(r.title);
    const lead =
      r.whole
        .slice(0, 6000)
        .split("\n")
        .find((l) => l.length >= 90 && !/^[#\-•↑|]/.test(l) && about.some((w) => l.toLowerCase().includes(w))) || "";
    const open = lead.length > 420 ? lead.slice(0, 420).replace(/\s+\S*$/, "") + "…" : lead;
    const lines = focusText(r.whole, query, cap * 2)
      .split("\n")
      .filter((l) => l.trim() && l !== "…" && l !== lead && !/^↑|^\d+ \d+ "/.test(l) && (l.length >= 40 || /\d/.test(l)));
    let rest = "";
    // (the ones with most of the question in them first: they're in the page's order, and what doesn't fit is left out)
    const sc = passageScores(lines, query);
    const keep = new Set();
    for (const i of lines.map((l, i) => i).sort((a, b) => sc[b] - sc[a])) {
      if (open.length + rest.length + lines[i].length + 1 <= cap) {
        rest += lines[i] + "\n";
        keep.add(i);
      }
    }
    const text = [open, ...lines.filter((l, i) => keep.has(i))].filter(Boolean).join("\n");
    if (text.length > 80) {
      r.text = text;
      r.evidence = `${open}\n${r.evidence || ""}`;
    }
    delete r.whole;
  }
  // the words a page uses for what was asked, where the question's own would find something else
  const pageWords = (q) => q.replace(/\bhow many people (?:live|are(?: there)?)\b(?: in\b)?/i, "population");
  const fmtDay = (iso) => {
    const d = new Date(iso + "T00:00:00");
    return isNaN(d) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  };
  // what each numbered source really says, for checking the answer against it afterwards
  const sourceTexts = (list) =>
    list.map((r) =>
      [
        r.date ? "Published " + r.date + " " + fmtDay(r.date) : "",
        r.title,
        r.evidence || r.text || r.snippet || "",
      ].join("\n")
    );
