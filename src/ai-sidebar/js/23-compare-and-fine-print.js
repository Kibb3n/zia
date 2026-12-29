  // ----- several pages side by side -----
  // Products, albums, jobs, events or places open in several tabs: a table built from each site's own data, so nothing is mixed up.
  const COMPARE_ASK =
    /\b(?:compare|comparison|versus|vs\.?|side by side|differences? between|which (?:one|is|of|should|has)|better|best|cheaper|cheapest|lightest|heaviest|(?:highest|lowest|top|best|worst)[- ](?:rated|price|rating|score)|most expensive|longest battery)\b/i;
  const NAME_LABEL = {
    product: "Product",
    recipe: "Recipe",
    job: "Job",
    event: "Event",
    place: "Place",
    album: "Album",
  };
  // Returns null, or { table: markdown, best: who wins on each row a machine can judge ("Lightest: Bose… (8.8 oz)"), names }.
  const ROW_BEST = [
    [/^price/i, "Cheapest", -1],
    [/rating$|score$|^rating/i, null, 1],
    [/^weight/i, "Lightest", -1],
    [/battery/i, "Longest battery life", 1],
    [/^salary|^pay/i, "Best paid", 1],
  ];
  // "Which one is lightest?" has an exact answer on one of those rows. [the question, the row, 1 for the highest, how to put it]
  const ROW_ASK = [
    [
      /\b(?:cheap(?:er|est)|least expensive|lowest[- ]pric(?:e|ed)|costs? (?:the )?least)\b/i,
      /^price/i,
      -1,
      "The cheapest",
    ],
    [
      /\b(?:most expensive|priciest|dearest|highest[- ]pric(?:e|ed)|costs? (?:the )?most)\b/i,
      /^price/i,
      1,
      "The most expensive",
    ],
    [/\blight(?:er|est)\b|\bweighs? (?:the )?least\b/i, /^weight/i, -1, "The lightest"],
    [/\bheav(?:ier|iest)\b|\bweighs? (?:the )?most\b/i, /^weight/i, 1, "The heaviest"],
    [
      /\b(?:highest|best|top|better)[- ](?:rated|ratings?|scores?|scoring|reviewed|reviews)\b|\brated (?:the )?(?:highest|higher|best|better)\b/i,
      /rating$|score$|^rating/i,
      1,
      "The highest rated",
    ],
    [
      /\b(?:lowest|worst)[- ](?:rated|ratings?|scores?|reviewed|reviews)\b/i,
      /rating$|score$|^rating/i,
      -1,
      "The lowest rated",
    ],
    [
      /\b(?:longest|best|better|longer) battery\b|\blasts? (?:the )?long(?:er|est)\b/i,
      /battery/i,
      1,
      "The one with the longest battery life",
    ],
    [
      /\bpays? (?:the )?(?:most|more|best|better)\b|\b(?:best|highest|better)[- ]paid\b/i,
      /^salary|^pay/i,
      1,
      "The best paid",
    ],
  ];
  // The whole answer, or "" when the question asks for anything more than that one measure.
  function pickOne(ask, cmp) {
    const t = String(ask || "").trim();
    if (
      !cmp ||
      t.split(/\s+/).length > 10 ||
      /\b(?:why|and|but|with|for|if|under|over|than|how|should|or|without|while|except|not|table|compare)\b/i.test(t)
    ) {
      return "";
    }
    const asks = ROW_ASK.filter(([re]) => re.test(t));
    if (asks.length !== 1) {
      return "";
    }
    const [, row, dir, say] = asks[0],
      rows = cmp.ranks.filter((r) => row.test(r.label));
    if (rows.length !== 1) {
      return "";
    }
    const list = [...rows[0].list].sort((a, b) => (b.n - a.n) * dir),
      top = list.filter((x) => x.n === list[0].n),
      rest = list.slice(top.length);
    if (!rest.length) {
      return `They're the same: ${list[0].v}.`;
    }
    const tell = (x) => `${x.name} (${x.v})`;
    return `${say} ${top.length > 1 ? "are" : "is"} ${top.map((x) => `**${x.name}** (${x.v})`).join(" and ")}${rest.length === 1 ? `, against ${tell(rest[0])}` : `, then ${rest.slice(0, -1).map(tell).join(", ")} and ${tell(rest.at(-1))}`}.`;
  }
  function compareTable(pages) {
    const read = pages.map((p) => ({
      kinds: dataKinds(p.text),
      lines: dataBlock(p.text)
        .split("\n")
        .map((l) => l.match(/^([A-Z][\w' ]{1,24}): (.+)$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
      title: p.title,
    }));
    const kind = Object.keys(NAME_LABEL).find((k) => read.filter((r) => r.kinds.includes(k)).length >= 2);
    if (!kind) {
      return null;
    }
    const cols = read.filter((r) => r.kinds.includes(kind)).slice(0, 5);
    const skip = new Set([
      NAME_LABEL[kind],
      "Description",
      "Tracks",
      "Ingredients",
      "Steps",
      "Headline",
      "By",
      "Published",
      "Updated",
      "Site",
      "Summary",
      "Where it sits",
      "Kind of page",
    ]);
    const labels = [...new Set(cols.flatMap((c) => c.lines.map(([l]) => l)))]
      .filter((l) => !skip.has(l))
      .filter((l) => cols.filter((c) => c.lines.some((x) => x[0] === l)).length >= Math.min(2, cols.length));
    if (!labels.length) {
      return null;
    }
    const get = (c, l) => (c.lines.find((x) => x[0] === l) || [])[1] || "";
    const cell = (s) =>
      String(s || "not given")
        .replace(/\|/g, "/")
        .slice(0, 90);
    const names = cols.map((c) => cell(shortName(get(c, NAME_LABEL[kind]) || c.title, 40))),
      rows = labels.slice(0, 12),
      best = [],
      ranks = [];
    const bare = (s) => s.replace(/ \((?:in stock|[\d,]+ (?:reviews?|ratings?))\)$/, "");
    for (const l of rows) {
      const rule = ROW_BEST.find(([re]) => re.test(l));
      if (!rule) {
        continue;
      }
      const v = cols.map((c) => get(c, l)),
        n = v.map((x) => parseFloat((x.match(/\d[\d,]*(?:\.\d+)?/) || [""])[0].replace(/,/g, ""))),
        unit = v.map((x) => (x.replace(/[\d.,]+/, "").match(/[A-Za-z$€£"]+/) || [""])[0].toLowerCase());
      if (n.some((x) => isNaN(x)) || new Set(unit).size > 1) {
        continue;
      } // one has no figure, or they're in different units or currencies: not comparable
      const top = rule[2] > 0 ? Math.max(...n) : Math.min(...n),
        who = names.filter((_, i) => n[i] === top);
      ranks.push({ label: l, list: names.map((name, i) => ({ name, n: n[i], v: bare(v[i]) })) });
      if (who.length < names.length) {
        best.push(
          `${
            rule[1] ||
            "Highest " +
              l
                .toLowerCase()
                .replace(/^rym/, "RYM")
                .replace(/^pitchfork/, "Pitchfork")
          }: ${who.join(" and ")} (${bare(v[n.indexOf(top)])})`
        );
      }
    }
    return {
      names,
      best,
      kind,
      ranks,
      table:
        `| | ${names.join(" | ")} |\n|---|${cols.map(() => "---").join("|")}|\n` +
        rows.map((l) => `| **${l}** | ${cols.map((c) => cell(get(c, l))).join(" | ")} |`).join("\n"),
    };
  }
  // The verdict under the table on the on-device model. In the usual prompt it only read the table out again; asked for one line each, it judges.
  const VERDICT_SYSTEM =
    "You help someone choose between a few things they have open in their browser. They can already see a table of the facts. " +
    "Write one line for each thing, in exactly this form: - **Name**: pick it if … (the kind of person or need it suits, and the fact that decides it, in under 25 words). " +
    "Give each a different reason. Use only the facts given, copied exactly, and never say something the facts contradict. Then stop: no introduction and no closing words.";

  // ----- fine print -----
  // Terms, privacy policies and contracts run to tens of thousands of words. What matters in them is always the same handful of things, so
  // code finds the clauses about each one, in the whole document, and the model only has to say what they mean.
  const TERMS_TITLE =
    /\b(?:terms (?:of (?:use|service|sale)|and conditions|& conditions)|privacy (?:policy|notice|statement)|(?:user|customer|service|licen[cs]e|subscription|rental|membership) agreement|eula|cookie policy|conditions of (?:use|sale)|terms)\b/i;
  const FINE_ASK =
    /\b(?:agree(?:ing)?|catch(?:es)?|fine print|sign(?:ing)? up|should i (?:worry|accept|sign)|red flags?|gotchas?|cancel\w*|refund\w*|my (?:data|rights|information)|summari[sz]e|summary|key (?:points|takeaways)|what does (?:it|this) say)\b/i;
  const CLAUSES = [
    [
      "Renewing by itself",
      /\b(?:auto(?:matic(?:ally)?)?[- ]?renew\w*|renew\w* automatically|recurring (?:charge|billing|payment|subscription)\w*|until (?:you )?cancel\w*)\b/gi,
    ],
    ["Free trials", /\b(?:free trial|trial period|end of (?:the|your) trial)\b/gi],
    [
      "Fees and price changes",
      /\b(?:late fees?|additional (?:fees|charges)|(?:change|increase|adjust|raise)\w* (?:the |our |its |your )?(?:price|pricing|fee|rate)s?|penalt(?:y|ies)|surcharge|non-?payment)\b/gi,
    ],
    ["Cancelling and refunds", /\b(?:cancel\w*|refund\w*|non-?refundable|money[- ]back)\b/gi],
    [
      "Your data and who gets it",
      /\b(?:sell|share|disclose|transfer)\w* (?:your |the |any )?(?:personal|information|data)\b|\bthird[- ]part(?:y|ies)\b|\badvertis\w+ partners?\b|\btrain\w* (?:our )?(?:models?|ai)\b/gi,
    ],
    [
      "What you upload",
      /\b(?:royalty-free|irrevocable|perpetual|sublicens\w+|worldwide licen[cs]e|grant (?:us|\w+) a[\w, -]{0,60}licen[cs]e)\b/gi,
    ],
    [
      "Disputes and suing",
      /\b(?:binding arbitration|arbitrat\w+|class[- ]action|jury trial|waive\w*|governing law|exclusive jurisdiction)\b/gi,
    ],
    [
      "Changing the terms",
      /\b(?:modify|change|update|amend|revise)\w* (?:or \w+ )?(?:these|this|the|our) (?:terms|agreement|policy|notice|conditions)\b|\bcontinued use\b/gi,
    ],
    [
      "Closing your account",
      /\b(?:suspend|terminate|close|disable|deactivate)\w* (?:or \w+ )?(?:your|the|any) (?:account|access|service|use)\b/gi,
    ],
    [
      "What they aren't responsible for",
      /\b(?:limitation of liability|not (?:be )?(?:liable|responsible)|"?as is"?|disclaim\w*|indemnif\w+|maximum liability)\b/gi,
    ],
  ];
  function finePrint(text, room = 5200) {
    const units = splitUnits(bodyText(text), 420),
      found = [],
      none = [];
    const used = new Set();
    for (const [name, re] of CLAUSES) {
      const hits = units
        .map((u, i) => ({ i, n: new Set((u.match(re) || []).map((x) => x.toLowerCase())).size }))
        .filter((x) => x.n && !used.has(x.i) && units[x.i].length > 45);
      if (!hits.length) {
        none.push(name.toLowerCase());
        continue;
      }
      hits.sort((a, b) => b.n - a.n || a.i - b.i);
      hits.slice(0, 2).forEach((x) => used.add(x.i));
      found.push({ name, quotes: hits.slice(0, 2).map((x) => units[x.i]) });
    }
    if (found.length < 2) {
      return "";
    }
    const each = Math.max(140, Math.floor(room / found.reduce((a, f) => a + f.quotes.length, 0)) - 30);
    return (
      "The clauses that matter most, found in the whole document and copied word for word:\n" +
      found
        .map(
          (f) =>
            `${f.name}:\n` +
            f.quotes.map((q) => `- “${q.length > each ? q.slice(0, each).replace(/\s+\S*$/, "") + "…" : q}”`).join("\n")
        )
        .join("\n") +
      (none.length ? `\nNothing was found about: ${none.join(", ")}.` : "")
    );
  }

  // ----- an event, as a calendar file -----
  // "2026-12-20 19:30 UTC-05:00" / "2026-12-20" from the page's own data
  function eventOf(text) {
    const name = dataLine(text, "Event"),
      when = dataLine(text, "Starts");
    const parse = (s) => {
      const m = String(s || "").match(
        /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d):(\d\d))?(?:\s*UTC([+-]\d\d):?(\d\d)|\s*(UTC))?/
      );
      if (!m) {
        return null;
      }
      if (!m[4]) {
        return { day: m[1] + m[2] + m[3] };
      }
      if (m[6] || m[8]) {
        const d = new Date(
          Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) -
            (m[6] ? Math.sign(parseInt(m[6], 10) || 1) * (Math.abs(parseInt(m[6], 10)) * 60 + +m[7]) * 6e4 : 0)
        );
        return { at: d.toISOString().replace(/[-:]|\.\d+/g, ""), ms: +d };
      }
      return { at: `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}00` }; // no time zone given: the time as it's written
    };
    const start = parse(when);
    return name && start ? { name, start, end: parse(dataLine(text, "Ends")), where: dataLine(text, "Where") } : null;
  }
  function eventIcs(ev, url) {
    const esc = (s) =>
      String(s || "")
        .replace(/\\/g, "\\\\")
        .replace(/([;,])/g, "\\$1")
        .replace(/\r?\n/g, "\\n");
    const fold = (l) => l.replace(/(.{70})(?=.)/gu, "$1\r\n ");
    const next = (d) => {
      const x = new Date(Date.UTC(+d.slice(0, 4), d.slice(4, 6) - 1, +d.slice(6, 8) + 1));
      return x.toISOString().slice(0, 10).replace(/-/g, "");
    };
    const s = ev.start,
      e = ev.end && !!ev.end.day === !!s.day ? ev.end : null;
    return (
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Zen AI Sidebar//EN",
        "BEGIN:VEVENT",
        `UID:${Date.now().toString(36)}${Math.random().toString(36).slice(2)}@zen-ai-sidebar`,
        "DTSTAMP:" + new Date().toISOString().replace(/[-:]|\.\d+/g, ""),
        s.day ? `DTSTART;VALUE=DATE:${s.day}` : `DTSTART:${s.at}`,
        s.day ? `DTEND;VALUE=DATE:${next(e?.day || s.day)}` : e ? `DTEND:${e.at}` : "DURATION:PT2H",
        "SUMMARY:" + esc(ev.name),
        ev.where ? "LOCATION:" + esc(ev.where) : "",
        url ? "URL:" + url : "",
        "END:VEVENT",
        "END:VCALENDAR",
      ]
        .filter(Boolean)
        .map(fold)
        .join("\r\n") + "\r\n"
    );
  }

