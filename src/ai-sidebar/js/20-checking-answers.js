  // ----- checking an answer against its sources in plain code (no model involved) -----
  // Figures, dates and long quotes in the answer must really appear in the page or the sources. Citations like [2] are checked too:
  // a sentence whose figures are only in source 3 gets [3], and a citation to a source that doesn't exist is dropped.
  const MON =
    "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
  const MON_N = (w) =>
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(
      w.slice(0, 3).toLowerCase()
    ) + 1;
  const NUM_RE =
    /(?<![\w.,])([$€£¥]\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?(%|percent|per cent|thousand|million|billion|trillion|bn|mm|k|m|b)?(?:st|nd|rd|th)?(?![\w])/gi;
  const DATE_A = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON})\\b\\.?`, "gi");
  const DATE_B = new RegExp(`\\b(${MON})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "gi");
  const UNIT_X = {
    "%": 1,
    percent: 1,
    "per cent": 1,
    k: 1e3,
    thousand: 1e3,
    m: 1e6,
    mm: 1e6,
    million: 1e6,
    b: 1e9,
    bn: 1e9,
    billion: 1e9,
    trillion: 1e12,
  };
  const numKey = (m) =>
    String(
      Number(
        (parseFloat(m[2].replace(/,/g, "") + (m[3] || "")) * (UNIT_X[(m[4] || "").toLowerCase()] || 1)).toPrecision(9)
      )
    );
  const normText = (t) =>
    String(t)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  function indexSource(t) {
    const nums = new Set(),
      dates = new Set();
    for (const m of String(t).matchAll(NUM_RE)) {
      nums.add(numKey(m));
    }
    for (const m of String(t).matchAll(DATE_A)) {
      dates.add(MON_N(m[2]) + "-" + +m[1]);
    }
    for (const m of String(t).matchAll(DATE_B)) {
      dates.add(MON_N(m[1]) + "-" + +m[2]);
    }
    for (const m of String(t).matchAll(/\b(?:19|20)\d\d-(\d\d)-(\d\d)\b/g)) {
      dates.add(+m[1] + "-" + +m[2]);
    }
    return { nums, dates, norm: " " + normText(t) + " " };
  }
  const sourceHas = (ix, f) =>
    f.kind === "num"
      ? ix.nums.has(f.key)
      : f.kind === "date"
        ? ix.dates.has(f.key)
        : ix.norm.includes(" " + f.key + " ");
  function factsOf(sentence) {
    let t = sentence.replace(/\[\d{1,2}(?:\s*,\s*\d{1,2})*\]/g, " ").replace(/\[L\d+\]/g, " ");
    const facts = [];
    // A straight quote mark only opens a quote when a word starts right after it and none ends right before it. Paired in the order they
    // come, the words between two quotes were taken for a quote themselves.
    const QUOTE = /“([^”\n]{12,240})”|(?<![\p{L}\p{N}.,!?;:%)…])"(?=\S)([^"\n]{12,240}?)"/gu;
    for (const m of t.matchAll(QUOTE)) {
      // (words put in [brackets] were added by whoever is quoting)
      for (const piece of (m[1] || m[2]).split(/…|\.\.\.|\[[^\]]*\]/)) {
        const n = normText(piece);
        if (n.split(" ").length >= 3) {
          facts.push({ kind: "quote", key: n, shown: "“" + piece.trim().slice(0, 60).replace(/\*/g, "") + "”" });
        }
      }
    }
    t = t.replace(QUOTE, " "); // a quote is checked as a whole, not again figure by figure
    for (const re of [DATE_B, DATE_A].reverse()) {
      t = t.replace(re, (all, a, b) => {
        const mon = re === DATE_A ? b : a,
          day = re === DATE_A ? a : b;
        facts.push({ kind: "date", key: MON_N(mon) + "-" + +day, shown: all.trim() });
        return " ";
      });
    }
    for (const m of t.matchAll(NUM_RE)) {
      const plain = !m[1] && !m[3] && !m[4] && m[2].replace(/,/g, "").length < 2; // a lone digit ("3 reasons") is not a figure
      if (!plain) {
        facts.push({ kind: "num", key: numKey(m), shown: m[0].trim() });
      }
    }
    return facts;
  }
  function groundAnswer(text, ev) {
    if (!ev) {
      return { text, unsupported: [] };
    }
    // (this year is known without a source, except to a chat with nothing but its sources: "he died in 2026" went through)
    const base = indexSource(ev.base + (ev.noPage ? "" : "\n" + new Date().getFullYear()));
    const per = (ev.sources || []).map(indexSource);
    const anywhere = (f) => sourceHas(base, f) || per.some((p) => sourceHas(p, f));
    const unsupported = [];
    const parts = text.split(/(?<=[.!?])(\s+)/);
    for (let k = 0; k < parts.length; k += 2) {
      let sent = parts[k];
      if (!sent) {
        continue;
      }
      if (/\[\d{1,2}\]/.test(sent)) {
        // a citation to a source that doesn't exist is dropped
        const fixed = sent
          .replace(/\s?\[(\d{1,2})\]/g, (m, n) => (+n >= 1 && +n <= per.length ? m : ""))
          .replace(/\s+([.,;:!?])/g, "$1");
        if (fixed !== sent) {
          sent = fixed;
        }
      }
      const facts = factsOf(sent);
      if (facts.length) {
        const cited = [...new Set([...sent.matchAll(/\[(\d{1,2})\]/g)].map((m) => +m[1]))];
        const miss = cited.length
          ? facts.filter((f) => !cited.some((n) => sourceHas(per[n - 1], f)))
          : facts.filter((f) => !anywhere(f));
        if (cited.length && miss.length) {
          const alt = per.findIndex((p, i) => !cited.includes(i + 1) && miss.every((f) => sourceHas(p, f)));
          if (alt >= 0 && cited.length === 1) {
            sent = sent.replace(`[${cited[0]}]`, `[${alt + 1}]`);
          } // right fact, wrong source number
          else {
            unsupported.push(...miss.filter((f) => !anywhere(f)));
          }
        } else {
          unsupported.push(...miss);
        }
      }
      parts[k] = sent;
    }
    let out = parts.join("");
    const shown = [...new Set(unsupported.map((f) => f.shown))].slice(0, 3);
    if (shown.length && !/Heads-up: I couldn't find/.test(out)) {
      const list = shown.length > 1 ? shown.slice(0, -1).join(", ") + " or " + shown.at(-1) : shown[0];
      out += `\n\n*Heads-up: I couldn't find ${list} in ${ev.noPage ? "" : "the page or "}the sources I read, so treat ${shown.length > 1 ? "those" : "that"} as unverified.*`;
    }
    return { text: out, unsupported };
  }
  // An answer in a chat with no page, tidied. The small model tells of its search instead of answering ("One result from 2016 refers to…",
  // "The material doesn't clarify whether…"), and puts every other name in bold. Sentences about the material go, and the first two bold words are the only ones.
  const ABOUT_SOURCES = [
    // "The material doesn't clarify…", "Instead, the sources do mention…", but not "The results of the election were close"
    /^(?:\p{L}+, )?(?:the|this|these|those|none of the|neither|both|all) (?:(?:provided|given|available|search|web|other) )*(?:materials?|sources?|results?|passages?|excerpts?|pages?) (?:(?:do|does|did|only|also|all) )*(?:(?:do|does|did)n['’]t|not|mentions?|refers?|clarif\w+|specif\w+|provides?|covers?|lacks?)\b/iu,
    /^(?:the|a|my|your) (?:web )?search (?:for .{1,80}? )?(?:didn['’]t|did not|doesn['’]t|turned up|returned|found|shows?)\b/i,
    /^(?:one|another|a|the) (?:(?:second|third|first|other|web|search) )?(?:result|source|reference|page|article) (?:from|refers|mentions|says|shows|titled|talks|links|connects)\b/i,
    /\b(?:in|from|by) (?:the|these|those|any of the) (?:(?:provided|given|available|search|web|other) )*(?:materials?|sources?|search results?|passages?|excerpts?)\b/i,
    /\b(?:information|details|material) (?:provided|given|available|above)\b/i,
    /\b(?:to explore (?:this|it) further|you (?:might|may|could) want to (?:check|look|search|explore))\b/i,
  ];
  function fewerBolds(text) {
    let n = 0;
    // (the name that starts each line of a list isn't one of them)
    return String(text).replace(/(^[ \t]*(?:[-*•]|\d+[.)])[ \t]+)?\*\*([^*\n]+)\*\*/gm, (m, item, t) => (item || ++n <= 2 ? m : t));
  }
  function tidyAnswer(text) {
    if (/```|^\s*\|/m.test(text)) {
      return text;
    } // code and tables stay as they are
    // (line by line, so a list stays one)
    const out = text
      .split("\n")
      .map((l) =>
        l
          .split(/(?<=[.!?](?:\s?\[\d[\d, ]*\])*["”']?)[ \t]+(?=["“'*]*\p{Lu})/u)
          .filter((s) => !ABOUT_SOURCES.some((re) => re.test(s.replace(/[*"“”]/g, "").trim())))
          .join(" ")
      )
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return fewerBolds(out || "I couldn't find that.");
  }
  // The two structured replies the small model gives. Guided generation fills the fields, so nothing has to be fished out of prose.
  const tool = (name, description, properties, required) => ({
    type: "function",
    function: { name, description, parameters: { type: "object", properties, required } },
  });
  const QUERY_TOOL = tool(
    "submit_search_query",
    "Hand over the web search query you wrote.",
    {
      say: {
        type: "string",
        description:
          'One short, casual first-person sentence (max 25 words), spoken to the user as "you" (e.g. "The tweet doesn\'t say when it ships, so let me look that up."); never describe the user, or the page\'s author, in the third person, about what the page already tells them, if anything, and that you\'re looking further.',
      },
      query: {
        type: "string",
        description: "The web search query: 3 to 9 specific words, real names instead of it/this/that.",
      },
      alt: {
        type: "string",
        description: "Optional second query for another part of the question or another angle. Empty if not needed.",
      },
    },
    ["say", "query"]
  );
  // (with no page there's nothing to say first: see QUERY_WRITER_CHAT)
  const QUERY_TOOL_CHAT = tool(
    QUERY_TOOL.function.name,
    QUERY_TOOL.function.description,
    { query: QUERY_TOOL.function.parameters.properties.query, alt: QUERY_TOOL.function.parameters.properties.alt },
    ["query"]
  );
  const ROUTE_TOOL = tool(
    "choose_next_step",
    "Say what to do next to answer the user's latest message.",
    {
      action: {
        type: "string",
        description:
          "Exactly one of: none (the page is enough), search (search the web), links (open links from the numbered list).",
      },
      say: {
        type: "string",
        description:
          "One short, casual first-person sentence (max 25 words), spoken to the user as \"you\" (e.g. \"The tweet doesn't say when it ships, so let me look that up.\"); never describe the user, or the page's author, in the third person, about what the page does or doesn't tell them and that you're looking further. Empty when action is none.",
      },
      query: { type: "string", description: "The web search query when action is search, otherwise empty." },
      alt: { type: "string", description: "Optional second search query, otherwise empty." },
      links: {
        type: "string",
        description:
          "Comma-separated numbers from the link list when action is links (as many as allowed when the request is about the links in general), otherwise empty.",
      },
    },
    ["action"]
  );
  const TOOL_HINT = (name) =>
    provider() !== "apple" || activeModel().via === "fm"
      ? ""
      : ` If you can call tools, give your reply by calling ${name} with these fields instead of writing the lines.`;
  // the sentence said before looking something up. The small model sometimes narrates instead ("ldt is talking about macOS and
  // wants the release date"): a sentence that never says I/me/let me/you is dropped, and the plain default is used instead.
  const cleanSay = (t) => {
    const s = String(t || "")
      .trim()
      .replace(/^["“]+|["”]+$/g, "")
      .replace(/\s+(?:SEARCH|LINKS|ALT):.*$/i, "")
      .slice(0, 220);
    return /\b(?:i|i'm|i'll|i've|me|my|let me|let's|you|your|you're)\b/i.test(s.replace(/[’‘]/g, "'")) &&
      !/\b(?:the user|user wants|user is asking|wants to know)\b/i.test(s)
      ? s
      : "";
  };
  // a message that only makes sense after the ones before it
  const LEANS_BACK =
    /^\s*(?:and|or|but|so|then|also|what about|how about|why|which)\b|\b(?:it|its|this|that|these|those|they|them|their|he|she|him|his|her|there|ones?|others?|else|same|another|more|again|first|second|third|last one|instead|you)\b/i;
  // Writes the web search query from the whole conversation (earlier questions, the answers given, the page), not from the last
  // message alone. Returns { query, alt, say } or null when the model gave nothing usable. With the globe on this is the only
  // routing call (the old separate "should I search?" call was always answered yes there, so it only added a round trip).
  async function composeQuery(convo, page, signal) {
    const last = [...convo].reverse().find((m) => m.role === "user");
    const msg = (last?.label || last?.content || "").replace(/\s+/g, " ").slice(0, 500);
    const small = provider() === "apple";
    const noPage = !page || page.none || !(page.title || page.text);
    const attached = (last?.refs || []).filter((r) => !r.pageSource).map((r) => r.label || r.title || "").filter(Boolean);
    // a chat's first question, short and with no page behind it, says all there is to go on: its own words are the search.
    // So does a later one with enough in it that doesn't lean on what came before
    if (
      noPage &&
      !attached.length &&
      (convo.length === 1 || (qterms(msg).length >= 4 && !LEANS_BACK.test(msg))) &&
      msg.split(" ").length <= 14 &&
      !/[.?!]\s+\S/.test(msg)
    ) {
      const own = fallbackQuery(msg, null);
      if (qterms(own).length) {
        return { query: own, alt: "", say: "" };
      }
    }
    const line = (m) =>
      `${m.role === "assistant" ? "Assistant" : "User"}: ${(m.label || m.content || "").replace(/\s+/g, " ").slice(0, m.role === "assistant" ? (small ? 220 : 500) : small ? 160 : 320)}`;
    const history = convo
      .slice(small ? -5 : -9, -1)
      .map(line)
      .join("\n");
    const excerpt = page?.text ? focusText(page.text, msg, small ? 700 : 1800) : "";
    const game = whichGame(page);
    const ctx =
      `Today is ${todayLong()}.\n` +
      (page?.title ? `Page the user is on: ${page.title}${page.url ? " (" + hostOf(page.url) + ")" : ""}\n` : "") +
      (game
        ? `This is ${game.day.today ? "today's " : ""}${game.name}${game.day.today ? "" : ", " + game.day.long}, a daily puzzle.${game.about ? " " + game.about : ""} The query must name exactly this game and ${game.day.today ? "today's date" : "this puzzle's date"} (e.g. "${game.q} hint ${game.day.query}"), or it will find hints for another game or another day.\n`
        : "") +
      (excerpt ? `Page excerpt:\n${excerpt}\n` : "") +
      (history ? `Conversation so far:\n${history}\n` : "") +
      (noPage && attached.length ? `Attached to the message: ${attached.slice(0, 4).join(", ").slice(0, 200)}\n` : "") +
      `Latest user message: ${msg}`;
    let r;
    try {
      const asked = noPage ? QUERY_TOOL_CHAT : QUERY_TOOL;
      r = await askStructured(
        (noPage ? QUERY_WRITER_CHAT : QUERY_WRITER_SYSTEM) + TOOL_HINT(asked.function.name),
        ctx,
        asked,
        signal
      );
    } catch (e) {
      if (signal?.aborted) {
        throw e;
      }
      return null;
    }
    const out = r.text || "";
    let q = tidyQuery(r.args?.query || out.match(/SEARCH:\s*(.+)/i)?.[1], msg);
    if (!q) {
      return null;
    }
    const known = `${msg}\n${history}\n${page?.title || ""}\n${excerpt}`;
    q = datedGameQuery(anchorQuery(dropGuessedYear(q, msg, known, noPage), msg, page), page);
    // The small model sometimes answers with a query about something nobody mentioned. Then the last question and this one do, as they are
    if (noPage && small) {
      const lastAsked = convo.slice(0, -1).findLast((m) => m.role === "user"),
        before = lastAsked?.label || lastAsked?.content || "";
      const said = new Set(qterms(`${known}\n${attached.join(" ")}`)),
        terms = qterms(q),
        own = qterms(msg);
      // "and germany?" came back as "berlin capital", or "berlin capital of germany": its own answer, beside or in place of the word that
      // was asked about. What nobody said goes, and the word asked about is there
      if (/^\s*(?:and|or|but|what about|how about)\b/i.test(msg) && own.length && own.length <= 3) {
        const guessed = new Set(terms.filter((w) => !said.has(w)));
        const kept = q
          .split(" ")
          .filter((w) => !guessed.has(w.toLowerCase()))
          .join(" ");
        const missed = !own.some((w) => q.toLowerCase().includes(w));
        q = kept;
        // (nor a year out of the last answer: "as of 2026" there made it "lisbon 2026")
        q = dropGuessedYear(q, msg, `${msg}\n${before}`, true);
        // the new name isn't in it, or is all that's left: the last question over again, with that name at the end in place of the old one
        if (missed || qterms(q).every((w) => own.includes(w))) {
          const asked = tidyQuery(before).match(/^(.*\b(?:in|of|for|to|from|at|with|about)\s+)\S+(?:\s\S+){0,2}$/i);
          q = asked ? asked[1] + own.join(" ") : `${own.join(" ")} ${missed ? q : tidyQuery(before)}`.trim();
        }
      } else if (terms.filter((w) => said.has(w)).length < terms.length / 3) {
        return { query: tidyQuery(`${tidyQuery(before)} ${tidyQuery(msg)}`), alt: "", say: "" };
      }
    }
    let alt = tidyQuery(r.args?.alt || out.match(/ALT:\s*(.+)/i)?.[1], msg);
    if (alt) {
      alt = datedGameQuery(dropGuessedYear(alt, msg, known, noPage), page);
    }
    if (alt && sameQuery(alt, q)) {
      alt = "";
    }
    if (!alt && game) {
      alt = `${game.q} answer ${game.day.query}`;
    } // a second angle: hint pages usually also give the answer
    return { query: q, alt, say: noPage ? "" : cleanSay(r.args?.say || out.match(/SAY:\s*(.+)/i)?.[1]) };
  }
  // Asks the model whether to search the web or open some of the page's links; returns { query } or { links }.
  // Only a short, locally ranked candidate list is shown (never all of the page's links), which is what lets a 4,096-token
  // model choose well.
  async function planSearch(convo, page, forced, signal, candidates = [], allowSearch = true) {
    const last = [...convo].reverse().find((m) => m.role === "user");
    const msg = (last?.label || last?.content || "").slice(0, 400);
    const options = candidates.slice(0, Math.max(12, linkBudget()));
    // the globe is on and there are no links to choose between: it is going to search, so write the query straight away (one call)
    if (forced && allowSearch && !options.length) {
      const c = await composeQuery(convo, page, signal);
      return c
        ? { query: c.query, alt: c.alt, links: [], say: c.say }
        : { query: datedGameQuery(fallbackQuery(msg, page), page), alt: "", links: [], say: "" };
    }
    const small = provider() === "apple";
    const recent = convo
      .slice(small ? -4 : -7, -1)
      .map(
        (m) =>
          `${m.role}: ${(m.label || m.content || "").replace(/\s+/g, " ").slice(0, m.role === "assistant" ? (small ? 160 : 320) : small ? 140 : 240)}`
      )
      .join("\n");
    const linkList = options.length
      ? `Links embedded in the current page (choose by number):\n${options.map((x, i) => `${i + 1}. ${x.title.slice(0, 80)} (${hostOf(x.url)})${x.ctx && x.ctx !== x.title ? " — " + x.ctx.slice(0, 90) : ""}`).join("\n")}\n`
      : "";
    const excerpt = page?.text ? focusText(page.text, msg, small ? 900 : 2500) : "";
    const ctx =
      `Today is ${todayLong()}.\n` +
      (page?.title ? `Page: ${page.title}${page.url ? " (" + hostOf(page.url) + ")" : ""}\n` : "") +
      (excerpt ? `Page excerpt:\n${excerpt}\n` : "") +
      linkList +
      (options.length
        ? `You may choose up to ${Math.min(options.length, linkBudget())} links; when the request is about the links in general, choose that many.\n`
        : "") +
      (recent ? `Recent chat:\n${recent}\n` : "") +
      `User message: ${msg}`;
    let out = "",
      args = null;
    try {
      const r = await askStructured(
        (!allowSearch ? ROUTER_LINKS : forced ? ROUTER_FORCED : ROUTER_SYSTEM) + TOOL_HINT(ROUTE_TOOL.function.name),
        ctx,
        ROUTE_TOOL,
        signal
      );
      out = r.text || "";
      args = r.args;
    } catch (e) {
      if (signal?.aborted) {
        throw e;
      }
    }
    const action = String(args?.action || "").toLowerCase();
    const say = cleanSay(args?.say || out.match(/SAY:\s*(.+)/i)?.[1]);
    const linkNums = args
      ? action === "links"
        ? String(args.links || "")
        : ""
      : options.length
        ? out.match(/LINKS:\s*([\d,\s]+)/i)?.[1] || ""
        : "";
    const links = options.length
      ? [...new Set((linkNums.match(/\d+/g) || []).map(Number))]
          .filter((n) => n > 0 && n <= options.length)
          .slice(0, linkBudget())
          .map((n) => options[n - 1])
      : [];
    if (links.length) {
      return { query: "", links, say };
    }
    if (!allowSearch) {
      return { query: "", links: [], say: "" };
    } // no globe: never a web query
    const rawQ = args ? (action === "search" || forced ? args.query : "") : out.match(/SEARCH:\s*(.+)/i)?.[1];
    const q = rawQ ? datedGameQuery(anchorQuery(tidyQuery(rawQ, msg), msg, page), page) : "";
    let alt = tidyQuery(args ? args.alt : out.match(/ALT:\s*(.+)/i)?.[1], msg);
    if (alt && sameQuery(alt, q)) {
      alt = "";
    }
    if (q) {
      return { query: q, alt, links: [], say };
    } // the router already saw the recent chat, so its query stands (no second call)
    if (forced) {
      const composed = await composeQuery(convo, page, signal);
      if (composed) {
        return { query: composed.query, alt: composed.alt, links: [], say: say || composed.say };
      }
    }
    // no usable query from the model: build one from the message (and the page's subject) rather than sending the raw message
    return { query: forced ? fallbackQuery(msg, page) : "", alt: "", links: [], say: forced ? say : "" };
  }

  // ----- how much of the on-device window a text takes -----
  // Fitted against Apple's own tokenizer (within about 10% on prose, code, tables, web addresses, German, Japanese and Korean). It used
  // to be characters divided by 3.2, which counted prose 25% too high and a table of figures 40% too low: digits are a token each.
  function estTokens(str) {
    let n = 0;
    for (const m of String(str || "").matchAll(/([A-Z]{3,})|([A-Za-zÀ-ɏ]+)|( ?\d)|([぀-ヿ㐀-鿿가-힯])|\n|\S/g)) {
      n += m[1]
        ? m[1].length / 2.6
        : m[2]
          ? m[2].length <= 8
            ? 1
            : m[2].length / 6
          : m[3]
            ? m[3].length
            : m[4]
              ? 0.58
              : 1;
    }
    return Math.ceil(n);
  }
  // the text of a page without its data and on-screen blocks
  const bodyText = (t) => {
    t = String(t || "");
    const i = pageHeadEnd(t);
    return i >= 0 ? t.slice(i + PAGE_TEXT_SEP.length) : t;
  };
  const dataBlock = (t) =>
    (String(t || "").match(/^=== THE PAGE'S OWN DATA [^\n]*\n([\s\S]*?)(?:\n\n=== |$)/) || [])[1] || "";
  const dataLine = (t, label) => (dataBlock(t).match(new RegExp(`^${label}: (.+)$`, "m")) || [])[1] || "";

