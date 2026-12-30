  // ----- finding the answer on the page -----
  // The on-device model answers well from the right few passages and badly from the wrong ones, so most of the work is choosing them.
  // All of it is done in code: no model call, a few milliseconds.

  // "installing", "installed" and "installs" are one word when matching a question to a passage; "prices" finds "price"
  const wordStem = (w) => {
    if (w.length < 4 || /\d/.test(w)) {
      return w;
    }
    let s = w.replace(/(?:'s|’s)$/, "");
    if (/ies$/.test(s) && s.length > 4) {
      s = s.slice(0, -3) + "y";
    } else if (/(?:sses|xes|ches|shes)$/.test(s)) {
      s = s.slice(0, -2);
    } else if (/[^s]s$/.test(s) && !/(?:us|is)$/.test(s)) {
      s = s.slice(0, -1);
    }
    for (const end of ["ations", "ation", "ingly", "ing", "edly", "ed", "er", "ly"]) {
      if (s.endsWith(end) && s.length - end.length >= 4) {
        s = s.slice(0, -end.length);
        break;
      }
    }
    return s.replace(/([^aeiouls])\1$/, "$1").replace(/e$/, "");
  };
  // People ask in their own words and pages answer in others: "how much is it?" is a price, "who made this?" an author. Each group is words
  // that stand in for one another when looking for a passage (they count for less than the word itself).
  const ALIKE = [
    "cost price pricing fee charge total amount paid expensive cheap",
    "salary pay wage compensation earn",
    "author writer written wrote byline creator created",
    "founder founded established created started cofounder",
    "date published updated posted released release launched",
    "population inhabitant resident",
    "born birth birthplace birthday",
    "died death dead passed killed",
    "parent father mother son daughter family",
    "married wife husband spouse partner",
    "install installation setup download requirement",
    "require requirement need needed must prerequisite minimum",
    "ship shipping delivery deliver dispatch arrive",
    "return refund exchange cancel cancellation",
    "contact email phone call address support",
    "open opening hours closed closes",
    "address location located where directions",
    "rating rated score stars reviews review",
    "size dimensions width height weight weighs measure",
    "battery charge charging hours",
    "advantage pro benefit strength good",
    "disadvantage con drawback weakness downside limitation problem bad",
    "fix solution solve workaround resolved answer",
    "bug error issue problem fail failure crash",
    "deprecated removed obsolete breaking",
    "license licence licensed mit gpl apache mpl",
    "job role position vacancy responsibilities",
    "qualification experience skills requirements degree",
    "team staff people member maintainer maintain contributor",
    "stock available availability sold",
    "vote upvote points score",
    "comment reply commenter response",
    "win won winner victory beat defeated",
    "lose lost defeat loser",
    "convict convicted conviction guilty sentence sentenced punishment prison",
    "rain precipitation shower wet umbrella forecast",
    "temperature hot cold warm degrees high low",
    "length long duration runtime minutes hours",
    "version release latest changelog",
    "example sample usage demo",
    "deadline due apply closing",
  ];
  const alikeOf = (() => {
    const m = new Map();
    for (const line of ALIKE) {
      const g = [...new Set(line.split(" ").map(wordStem))];
      for (const w of g) {
        m.set(w, [...new Set([...(m.get(w) || []), ...g.filter((x) => x !== w)])]);
      }
    }
    return (w) => m.get(w) || [];
  })();
  const IS_HEADING = /^#{1,3} /;
  const isCard = (l) => l.startsWith("- ") && l.includes(" · ");
  // How well each passage answers the question: its own words, the words that stand in for them, and the heading it sits under ("Returns"
  // over a paragraph that only says "within 30 days")
  function passageScores(units, query) {
    const q = [...new Set(ftokens(query).filter((w) => !QGENERIC.has(w)))];
    const own = bm25Scores(units, q, query);
    const near = [...new Set(q.map(wordStem).flatMap(alikeOf))].filter((w) => !q.some((x) => wordStem(x) === w));
    const wide = near.length ? bm25Scores(units, near, query) : own.map(() => 0);
    let head = 0;
    return units.map((u, i) => {
      if (IS_HEADING.test(u)) {
        head = own[i] + wide[i] * 0.3;
        return (own[i] + wide[i] * 0.3) * 0.6;
      } // a heading alone answers nothing: it lends its words to what's under it
      return own[i] + wide[i] * 0.3 + Math.min(head, 6) * 0.45;
    });
  }
  // Is the answer likely to be on the page? Most of what the question names turns up together in its best few passages. Then there's no need
  // to ask the model whether to open links, or to have it take notes on the whole page first: both are slow, and both are where wrong facts
  // crept in ("Parents: Alonzo Church", from a note on a part of the page that never mentioned them).
  function answerIsHere(ask, text) {
    const names = [...new Set(ftokens(ask))].filter((w) => !QGENERIC.has(w) && !EVERYDAY.has(w) && !/^\d{1,2}$/.test(w));
    if (!names.length) {
      return true;
    } // "what is this?": the page is all there is to go on
    const units = splitUnits(text);
    const sc = passageScores(units, ask);
    const top = sc
      .map((v, i) => ({ v, i }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v)
      .slice(0, 6);
    if (!top.length) {
      return false;
    }
    const words = new Set(top.flatMap((x) => ftokens(units[x.i] + " " + (units[x.i + 1] || "")).map(wordStem)));
    const got = names.map(wordStem).map((w) => (words.has(w) ? 1 : alikeOf(w).some((a) => words.has(a)) ? 0.8 : 0));
    return got.reduce((a, b) => a + b, 0) / names.length >= 0.6;
  }
  // A page that's a list: a shop, search results, a feed, a scoreboard. Its order means something (the top story, the first result), so when
  // it has to be shortened it's cut from the end, not thinned out by which words are common.
  const isListPage = (t) => {
    const lines = bodyText(t).split("\n").filter(Boolean),
      cards = lines.filter(isCard);
    return (
      cards.length >= 6 &&
      cards.reduce((a, l) => a + l.length, 0) > lines.reduce((a, l) => a + l.length, 0) * 0.4
    );
  };
  function fromTheTop(text, room) {
    const out = [];
    let left = room;
    const lines = text.split("\n").filter((l) => l.trim());
    const each = Math.max(110, Math.min(260, Math.round(room / 16)));
    for (const l of lines) {
      const s = l.length > each ? l.slice(0, each).replace(/\s+\S*$/, "") + "…" : l;
      if (s.length + 1 > left) {
        break;
      }
      out.push(s);
      left -= s.length + 1;
    }
    return out.join("\n");
  }
  // The headings of a page that didn't fit, so the model knows what else is there and can say where to look
  function outlineOf(text, room = 320) {
    const heads = [
      ...new Set(
        bodyText(text)
          .split("\n")
          .filter((l) => IS_HEADING.test(l) && !/^### /.test(l))
          .map((l) => l.replace(/^#+ /, "").slice(0, 60))
      ),
    ];
    if (heads.length < 3) {
      return "";
    }
    let out = "";
    for (const h of heads) {
      if (out.length + h.length + 3 > room) {
        out += " …";
        break;
      }
      out += (out ? " · " : "") + h;
    }
    return out;
  }

  // ----- lists, compared in code -----
  // "Which is cheapest?", "the best rated?", "which has the most viewers?" over a list of forty things: a small model picks one that looks
  // cheap. Each item is on one line with its parts, so code reads the figure off every one and puts them in order.
  const LIST_ASK =
    /\b(?:(cheap(?:est|er)|lowest[- ]pric\w+|least expensive|lowest price)|(most expensive|priciest|dearest|highest[- ]pric\w+)|((?:best|highest|top)[- ](?:rated|rating|reviewed|scor\w+))|((?:worst|lowest)[- ](?:rated|rating|reviewed|scor\w+))|(?:the )?(most|fewest|least|highest|lowest) (?:number of )?([\p{L}]{3,}))\b/iu;
  const bigNum = (n, unit) =>
    parseFloat(String(n).replace(/,/g, "")) * ({ k: 1e3, m: 1e6, b: 1e9 }[String(unit || "").toLowerCase()] || 1);
  const PRICE_SIGNS = /[$€£¥₹]\s?\d/g;
  function priceIn(card) {
    // what it cost before: "£460 · £147 total, originally £460"
    const digits = (x) => x.replace(/[^\d.]/g, "").replace(/\.$/, "");
    const old = new Set(
      [...card.matchAll(/\b(?:originally|original price|was|rrp|list price|before|instead of|down from|previously|regular price)[: ]{1,2}([$€£¥₹]?\s?\d[\d.,]*)/gi)].map((m) => digits(m[1]))
    );
    for (const whole of card.replace(/^- /, "").split(" · ")) {
      const part = whole.replace(/,?\s*\(?\b(?:originally|was|rrp|list price|before|instead of|down from|previously|regular price)[: ]{1,2}[$€£¥₹]?\s?\d[\d.,]*.*$/i, "");
      if (!part.trim()) {
        continue;
      }
      if (/^\s*[+-]\s*[$€£¥]|\b(?:was|rrp|list price|typical|save|saving|off|credit|coupon|shipping|postage|delivery|deposit|from the|per month|\/mo)\b/i.test(part)) {
        continue;
      } // a discount, an old price or the postage isn't what it costs
      const m =
        part.match(/([$€£¥₹])\s?(\d{1,3}(?:[, ]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/) ||
        part.match(/(\d{1,3}(?:[., ]\d{3})*(?:,\d{2})?|\d+(?:[.,]\d{2})?)\s?(€|kr|zł|USD|EUR|GBP|CHF|CAD|AUD)(?![\p{L}])/u);
      if (m && !old.has(digits(m[0]))) {
        const euro = !/[$€£¥₹]/.test(m[1]);
        const raw = euro ? m[1].replace(/[. ](?=\d{3})/g, "").replace(",", ".") : m[2].replace(/[, ](?=\d{3})/g, "");
        return { n: parseFloat(raw), sign: euro ? m[2] : m[1], shown: m[0].trim() };
      }
    }
    return null;
  }
  function ratingIn(card) {
    const m =
      card.match(/\b(\d(?:\.\d{1,2})?|\d{1,2}\.\d)\s*(?:out of|\/)\s*(5|10)\b/i) || card.match(/(?:^|· |★\s?)([1-5]\.\d{1,2})\s?\(([\d,.]+[kK]?)\)/);
    return m ? { n: parseFloat(m[1]) / (/^(?:5|10)$/.test(m[2]) && /out of|\//.test(m[0]) ? +m[2] : 5), shown: m[0].replace(/^· /, "").trim() } : null;
  }
  function listFacts(ask, text) {
    const m = String(ask || "").match(LIST_ASK);
    if (!m) {
      return "";
    }
    const cards = [...new Set(bodyText(text).split("\n").filter(isCard))];
    if (cards.length < 3) {
      return "";
    }
    const dir = m[1] || m[4] || /^(?:fewest|least|lowest)$/i.test(m[5] || "") ? 1 : -1;
    const noun = m[6] ? wordStem(m[6].toLowerCase()) : "";
    const money = m[1] || m[2] || /^(?:price|cost|expensiv)/.test(noun);
    let what = "",
      got = [];
    if (money) {
      // (a line with many prices is a map or a filter, not one thing for sale)
      got = cards
        .filter((c) => (c.match(PRICE_SIGNS) || []).length <= 5)
        .map((c) => ({ c, v: priceIn(c) }))
        .filter((x) => x.v);
      const signs = new Map();
      got.forEach((x) => signs.set(x.v.sign, (signs.get(x.v.sign) || 0) + 1));
      const main = [...signs].sort((a, b) => b[1] - a[1])[0]?.[0];
      got = got.filter((x) => x.v.sign === main); // dollars aren't compared with euros
      what = "price";
    } else if (m[3] || m[4] || /^(?:rat|scor|star)/.test(noun)) {
      got = cards.map((c) => ({ c, v: ratingIn(c) })).filter((x) => x.v);
      what = "rating";
    } else if (noun.length >= 3 && !EVERYDAY.has(noun) && !/^(?:import|interest|recent|popul|common|like)/.test(noun)) {
      const re = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s?([KMB])?\\s+(${noun}\\p{L}*)`, "iu");
      got = cards
        .map((c) => {
          const x = c.match(re);
          return { c, v: x && { n: bigNum(x[1], x[2]), shown: x[0] } };
        })
        .filter((x) => x.v);
      what = "number of " + m[6].toLowerCase();
    }
    got = got.filter((x) => isFinite(x.v.n) && x.v.n > 0);
    if (got.length < 3 || got.length < cards.length * 0.25) {
      return "";
    }
    got.sort((a, b) => (a.v.n - b.v.n) * dir);
    // what it's called: its first two lines of words, since one is often only its kind ("Room in Lisbon")
    const name = (c) =>
      c
        .replace(/^- /, "")
        .split(" · ")
        .filter(
          (p) =>
            /\p{L}{3}/u.test(p) &&
            !/^(?:sponsored|ad|featured|new|sale|deal|best ?seller|superhost|(?:top )?guest favou?rite|business host|featured hotel|\d+ new notifications?)$/i.test(p) &&
            !/^[+-]?\s?[$€£¥₹\d]|\bout of\b/.test(p)
        )
        .slice(0, 2)
        .join(", ")
        .slice(0, 110) || c.slice(2, 90);
    return (
      `Read off all ${got.length} items on the page that show a ${what}, in code, ${dir > 0 ? "lowest" : "highest"} first: ` +
      got
        .slice(0, 4)
        .map((x, i) => `${i + 1}. ${name(x.c)} (${x.v.shown})`)
        .join("; ") +
      `. All it says about the first: ${got[0].c.replace(/^- /, "").slice(0, 320)}`
    );
  }

