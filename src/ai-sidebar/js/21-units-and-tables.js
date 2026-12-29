  // ----- units, converted in code -----
  // "How much is that in grams?", "use Celsius", "how far is that in km": the on-device model is told never to convert anything (it gets
  // it wrong), so it's done here, for the amounts in the question, a recipe's ingredients and temperatures, or the figures on the page.
  const UNIT_DEFS = [
    // [pattern, kind, size in g / ml / m / km/h / m², "us" or "metric"]
    ["°\\s?F|degrees? F(?:ahrenheit)?|F(?:ahrenheit)?(?![\\w'])", "temp", 1, "us"],
    ["°\\s?C|degrees? C(?:elsius)?|C(?:elsius)?(?![\\w'])", "temp", 1, "metric"],
    ["fl\\.? ?oz\\.?|fluid ounces?", "ml", 29.5735, "us"],
    ["oz\\.?|ounces?", "g", 28.3495, "us"],
    ["lbs?\\.?|pounds?", "g", 453.592, "us"],
    ["cups?", "ml", 236.588, "us"],
    ["pints?", "ml", 473.176, "us"],
    ["quarts?", "ml", 946.353, "us"],
    ["gallons?", "ml", 3785.41, "us"],
    ["sticks?", "g", 113.4, "us"],
    ["sq\\.? ?ft\\.?|square (?:feet|foot)", "m2", 0.092903, "us"],
    ["acres?", "m2", 4046.86, "us"],
    ["mph|miles per hour", "kmh", 1.609344, "us"],
    ["miles?|mi", "m", 1609.344, "us"],
    ["yards?|yds?", "m", 0.9144, "us"],
    ["feet|foot|ft\\.?", "m", 0.3048, "us"],
    ["inch(?:es)?|in\\.(?!\\w)|″", "m", 0.0254, "us"],
    ["km\\/h|kph|kilomet(?:er|re)s per hour", "kmh", 1, "metric"],
    ["m²|sq\\.? ?m|sqm|square met(?:er|re)s?", "m2", 1, "metric"],
    ["hectares?|ha", "m2", 10000, "metric"],
    ["kg|kilos?|kilograms?", "g", 1000, "metric"],
    ["mg|milligrams?", "g", 0.001, "metric"],
    ["g|gr|grams?", "g", 1, "metric"],
    ["ml|millilit(?:er|re)s?", "ml", 1, "metric"],
    ["cl", "ml", 10, "metric"],
    ["dl", "ml", 100, "metric"],
    ["l|lit(?:er|re)s?", "ml", 1000, "metric"],
    ["km|kilomet(?:er|re)s?", "m", 1000, "metric"],
    ["cm|centimet(?:er|re)s?", "m", 0.01, "metric"],
    ["mm|millimet(?:er|re)s?", "m", 0.001, "metric"],
    ["m|met(?:er|re)s?", "m", 1, "metric"],
  ].map(([p, kind, k, sys]) => ({ re: new RegExp(`^(?:${p})$`, "i"), p, kind, k, sys }));
  const AMOUNT =
    "\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+\\s+\\d+\\/\\d+|\\d+\\s?[½⅓⅔¼¾⅛⅜⅝⅞⅕]|\\d+\\/\\d+|[½⅓⅔¼¾⅛⅜⅝⅞⅕]|\\d+(?:\\.\\d+)?";
  const MEASURE_RE = new RegExp(
    `(?<![\\w.,$€£/])(-?(?:${AMOUNT}))(?:\\s?(?:-|–|to)\\s?(${AMOUNT}))?(\\s?-?\\s?)(${UNIT_DEFS.map((u) => u.p).join("|")})(?![\\w²/])`,
    "gi"
  );
  const unitOf = (s) => UNIT_DEFS.find((u) => u.re.test(String(s).trim()));
  const sig = (n, d = 3) => {
    if (!n) {
      return "0";
    }
    const p = Math.max(0, d - 1 - Math.floor(Math.log10(Math.abs(n))));
    return Number(n.toFixed(Math.min(p, 4))).toLocaleString("en-US", { maximumFractionDigits: 4 });
  };
  // grams in a cup, for what is weighed rather than poured
  const CUP_G = [
    [/almond (?:flour|meal)/, 96],
    [/(?:powdered|icing|confectioners'?) sugar/, 120],
    [/brown sugar/, 213],
    [/corn ?starch|cornflour/, 120],
    [/flour/, 120],
    [/sugar/, 200],
    [/peanut butter/, 260],
    [/butter(?!milk)/, 227],
    [/cocoa/, 85],
    [/\brice\b/, 185],
    [/\boats?\b|oatmeal/, 90],
    [/honey|syrup|molasses/, 340],
    [/parmesan|pecorino/, 100],
    [/cheddar|mozzarella|gruy|cheese/, 113],
    [/chocolate chips?/, 170],
    [/walnut|pecan|almond|cashew|hazelnut|\bnuts\b/, 120],
    [/yog(?:h)?urt|sour cream|cr[eè]me fra/, 240],
    [/panko/, 60],
    [/bread ?crumbs/, 110],
    [/raisins/, 150],
  ];
  function convertMeasure(v, u, to, what, cooking) {
    if (u.kind === "temp") {
      const c = to === "metric" ? ((v - 32) * 5) / 9 : (v * 9) / 5 + 32;
      return { n: cooking ? Math.round(c / 5) * 5 : Math.round(c * 10) / 10, unit: to === "metric" ? "°C" : "°F" };
    }
    let x = v * u.k;
    const kind = u.kind;
    if (to === "metric") {
      if (cooking && kind === "ml" && u.re.test("cups")) {
        const d = CUP_G.find(([re]) => re.test(String(what).toLowerCase()));
        if (d) {
          const g = v * d[1];
          return { n: g >= 50 ? Math.round(g / 5) * 5 : Math.round(g), unit: "g" };
        }
      }
      if (cooking && (kind === "ml" || kind === "g") && x < 1000) {
        return { n: x >= 50 ? Math.round(x / 5) * 5 : Math.round(x), unit: kind };
      }
      if (kind === "g") {
        return x >= 1000 ? { n: x / 1000, unit: "kg" } : { n: x, unit: "g" };
      }
      if (kind === "ml") {
        return x >= 1000 ? { n: x / 1000, unit: "litres" } : { n: x, unit: "ml" };
      }
      if (kind === "m") {
        return x >= 1000 ? { n: x / 1000, unit: "km" } : x >= 1 ? { n: x, unit: "m" } : { n: x * 100, unit: "cm" };
      }
      if (kind === "kmh") {
        return { n: x, unit: "km/h" };
      }
      return x >= 10000 ? { n: x / 10000, unit: "hectares" } : { n: x, unit: "m²" };
    }
    if (kind === "g") {
      return x >= 453.592 ? { n: x / 453.592, unit: "lb" } : { n: x / 28.3495, unit: "oz" };
    }
    if (kind === "ml") {
      return x < 14
        ? { n: x / 4.92892, unit: "tsp" }
        : x < 59
          ? { n: x / 14.7868, unit: "tbsp" }
          : x >= 3785
            ? { n: x / 3785.41, unit: "gallons" }
            : { n: x / 236.588, unit: "cups" };
    }
    if (kind === "m") {
      return x >= 800
        ? { n: x / 1609.344, unit: "miles" }
        : x >= 0.9
          ? { n: x / 0.3048, unit: "ft" }
          : { n: x / 0.0254, unit: "inches" };
    }
    if (kind === "kmh") {
      return { n: x / 1.609344, unit: "mph" };
    }
    return x >= 4046 ? { n: x / 4046.86, unit: "acres" } : { n: x / 0.092903, unit: "sq ft" };
  }
  // the text with every amount that isn't in the wanted system converted; found: "350°F = 175°C" pairs
  function convertText(text, to, cooking, found) {
    return String(text).replace(MEASURE_RE, (all, a, b, gap, unit, at, str) => {
      const u = unitOf(unit);
      if (!u || u.sys === to) {
        return all;
      }
      if (/^(?:F|C|m|l|g|mi|ha)$/.test(unit) && gap === "" && !/^\d/.test(all)) {
        return all;
      }
      const num = (s) =>
        /,\d{3}/.test(s)
          ? parseFloat(s.replace(/,/g, ""))
          : String(s).startsWith("-")
            ? -parseQty(s.slice(1))
            : parseQty(s);
      const v = num(a),
        w = b ? num(b) : NaN;
      if (!isFinite(v)) {
        return all;
      }
      const what = str.slice(at + all.length, at + all.length + 40),
        r = convertMeasure(v, u, to, what, cooking);
      // a range keeps the unit of its larger end: 1–2 lb is 0.454–0.907 kg, not "454 g–907 g"
      const r2 = isFinite(w) ? convertMeasure(w, u, to, what, cooking) : null;
      const out =
        (r2 && r2.unit === r.unit ? `${sig(r.n)}–${sig(r2.n)}` : r2 ? `${sig(r.n)} ${r.unit}–${sig(r2.n)}` : sig(r.n)) +
        (/^°/.test((r2 || r).unit) ? "" : " ") +
        (r2 || r).unit;
      if (found && !found.some((x) => x.startsWith(all.trim() + " = "))) {
        found.push(`${all.trim()} = ${out}`);
      }
      return out;
    });
  }
  const METRIC_WORD =
    /^(?:metric|si|grams?|g|kg|kilos?|kilograms?|mg|celsius|centigrade|c|°c|ml|millilit\w+|lit(?:er|re)s?|l|cm|centimet\w+|mm|millimet\w+|met(?:er|re)s?|m|km|kilomet\w+|kph|km\/h|hectares?)$/i;
  const US_WORD =
    /^(?:imperial|us|american|fahrenheit|f|°f|cups?|ounces?|oz|pounds?|lbs?|miles?|mph|feet|foot|ft|inch(?:es)?|yards?|gallons?|acres?)$/i;
  // which system the question wants, or "" when it isn't asking for a conversion
  function unitTarget(ask) {
    const q = String(ask || "").replace(/[’‘]/g, "'");
    const sysOf = (w) => (METRIC_WORD.test(w) ? "metric" : US_WORD.test(w) ? "us" : "");
    const many = q.match(/\bhow many\s+([\w/°]+)/i); // "how many grams is 2 cups"
    if (many && sysOf(many[1]) && /\b(?:is|are|in|does|equals?)\b/i.test(q.slice(many.index + many[0].length))) {
      return sysOf(many[1]);
    }
    for (const m of [
      ...q.matchAll(
        /\b(?:in|into|to|as|use|using|convert(?: (?:it|this|that|them|everything|the \w+))?(?: to)?)\s+(?:degrees\s+|the\s+)?(°?[a-z][\w/]*)/gi
      ),
    ].reverse()) {
      if (sysOf(m[1])) {
        return sysOf(m[1]);
      }
    }
    return /\bconvert\b|\bunits\b/i.test(q)
      ? /\b(?:metric|celsius|grams)\b/i.test(q)
        ? "metric"
        : /\b(?:imperial|fahrenheit|cups)\b/i.test(q)
          ? "us"
          : ""
      : "";
  }
  function unitHints(ask, pageText) {
    const to = unitTarget(ask);
    if (!to) {
      return "";
    }
    let found = [];
    convertText(ask, to, false, found);
    if (!found.length && pageText && !/\brecipe\b/.test(dataKinds(pageText).join(" "))) {
      const body = bodyText(pageText);
      convertText(focusText(body, ask, 3000), to, false, found);
      if (!found.length) {
        convertText(body.slice(0, 40000), to, false, found);
      }
    }
    found = found.slice(0, 12);
    return found.length ? `Converted exactly in code: ${found.join("; ")}` : "";
  }

  // ----- tables on the page, added up in code -----
  // "What did I spend on food?" on a bank statement, "which is the cheapest?", "what's the average?". A small model can't add a column up,
  // and the big ones slip too. Code finds the table, the column and the rows (the model only says which rows are "food") and does the sum.
  const cellNum = (c) => {
    let s = String(c || "")
      .trim()
      .replace(/[−–]/g, "-");
    const neg = /^\(.*\)$/.test(s) || /^[$€£¥]?\s?-|^-|-$|\bDR$/i.test(s);
    if (
      !/^[-+(]?\s?(?:[$€£¥]|[A-Z]{3})?\s?-?\d[\d.,\s]*\)?\s?(?:%|[$€£¥]|[A-Z]{2,3})?-?$/.test(s) ||
      /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(s)
    ) {
      return NaN;
    }
    s = s.replace(/[^\d.,]/g, "");
    if (/,\d{1,2}$/.test(s) && !/\.\d+$/.test(s)) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    } // 1.234,56 and 1,234.56
    const n = parseFloat(s);
    return isFinite(n) ? (neg ? -n : n) : NaN;
  };
  function pageTables(text) {
    const out = [];
    let cur = [];
    const close = () => {
      if (cur.length >= 3) {
        const first = cur[0],
          hasHead =
            first.every((c) => isNaN(cellNum(c)) || /^(?:19|20)\d\d$/.test(c)) &&
            cur.slice(1).some((r) => r.some((c) => !isNaN(cellNum(c)))); // a header may be years: 2023 | 2024 | 2025
        const head = hasHead ? first : [],
          rows = (hasHead ? cur.slice(1) : cur).filter(
            (r) => !/^(?:sub-?\s?)?totals?\b|^(?:opening|closing|running) balance\b/i.test(r[0] || "")
          );
        const w = Math.max(...rows.map((r) => r.length), 0);
        const nums = Array.from({ length: w }, (_, i) => i).filter(
          (i) => rows.filter((r) => !isNaN(cellNum(r[i]))).length >= rows.length * 0.6
        );
        // the same table carried on (a long one is often split up, with its header repeated)
        const last = out[out.length - 1],
          same =
            last &&
            last.nums.join() === nums.join() &&
            (hasHead ? last.head.join("|") === head.join("|") : !last.head.length);
        if (nums.length && rows.length >= 2) {
          if (same) {
            last.rows.push(...rows);
          } else {
            out.push({ head, rows, nums });
          }
        }
      }
      cur = [];
    };
    for (const line of bodyText(text).split("\n")) {
      const cells = line.includes(" | ")
        ? line.split(" | ").map((c) => c.trim())
        : /\S\t/.test(line)
          ? line.split("\t").map((c) => c.trim())
          : null;
      if (cells && (!cur.length || Math.abs(cells.length - cur[0].length) <= 1)) {
        cur.push(cells);
      } else {
        close();
        if (cells) {
          cur.push(cells);
        }
      }
    }
    close();
    return out;
  }
  const MONEY_HEAD = /\b(?:amount|price|total|cost|spent|spend|charges?|debit|paid|value|sum|fee|salary|revenue)\b/i,
    NOT_FIGURE = /^(?:#|no\.?|id|rank|year|date|day|month|zip|phone|ref\w*|order)$/i;
  function tableAsk(ask) {
    const q = String(ask || "")
      .toLowerCase()
      .replace(/[’‘]/g, "'");
    const op = /\b(?:average|mean)\b/.test(q)
      ? "average"
      : /\b(?:highest|most expensive|priciest|largest|biggest|maximum)\b/.test(q)
        ? "highest"
        : /\b(?:lowest|cheapest|least expensive|smallest|minimum)\b/.test(q)
          ? "lowest"
          : /\b(?:total|sum|add(?:ed)? (?:it |them |these |this |all )?up|altogether|in all)\b|\bhow much\b.{0,60}\b(?:spend|spent|paid|earn|earned|made|charged)\b|\bspen[dt]\b/.test(
                q
              )
            ? "total"
            : /\bhow many\b/.test(q)
              ? "count"
              : "";
    return op ? { op, spend: /\b(?:spen[dt]|pay|paid|charged|expenses?|purchases?|payments?)\b/.test(q), q } : null;
  }
  const TABLE_STOP = new Set(
    "about altogether expense expenses purchase purchases payment payments what what's whats how much many did does was were are the and for with all any this that these those them there here page table list column row rows total sum add added average mean highest lowest cheapest expensive most least largest biggest smallest priciest maximum minimum spend spent pay paid cost costs owe charged altogether have has had from out your you give tell show which who when where can could please just each every month week year last one ones thing things statement account price amount value worked work money figure figures number numbers item items".split(
      " "
    )
  );
  // Which entries are "food"? Asked for a list of numbers, the on-device model missed Chipotle and added Netflix. Made to say what each one
  // is first, it gets them right, a few at a time.
  const ROWS_SYSTEM =
    "For every numbered line of a table, say in two or three words what it is, then whether it fits what the user asks about. One line each, in this form: number. name: what it is: yes or no.";
  async function matchEntries(names, topic, signal) {
    const groups = [];
    for (let i = 0; i < names.length; i += 14) {
      groups.push(names.slice(i, i + 14));
    }
    const picked = new Set();
    await pool(groups, MODEL_PARALLEL, async (g) => {
      const out = await askOnce(
        ROWS_SYSTEM,
        `The user asks about: ${topic}\n\n${g.map((n, i) => `${i + 1}. ${n}`).join("\n")}`,
        signal,
        true
      );
      for (const l of out.split("\n")) {
        const m = l.match(/^\s*\**(\d+)[.):].*\b(yes|no)\b\W*$/i);
        if (m && /yes/i.test(m[2]) && g[m[1] - 1]) {
          picked.add(g[m[1] - 1]);
        }
      }
    });
    return picked.size > names.length * 0.8 && names.length > 4 ? null : picked; // yes to nearly everything: it didn't understand, so it isn't used
  }
  // before: the question before this one, for "and on transport?" and "what was the biggest one?"
  // Returns { fact: for the model, say: the same as an answer, for showing as it is } or null.
  async function tableFacts(ask, text, signal, before = "") {
    const prev = tableAsk(before),
      want =
        tableAsk(ask) ||
        (prev && /^\s*(?:and|what about|how about)\b/i.test(ask) && ask.length < 60
          ? { ...prev, q: String(ask).toLowerCase() }
          : null);
    if (!want) {
      return null;
    }
    const tables = pageTables(text);
    if (!tables.length) {
      return null;
    }
    const words = [...new Set(want.q.match(/[\p{L}\p{N}']{3,}/gu) || [])].filter((w) => !TABLE_STOP.has(w));
    // the table and column the question means: one it names, else the one that holds money, else the only figures there are
    let best = null;
    for (const t of tables) {
      for (const c of t.nums) {
        const hd = t.head[c] || "";
        if (NOT_FIGURE.test(hd.trim())) {
          continue;
        }
        const named =
          hd && want.q.includes(hd.toLowerCase()) ? 6 : words.some((w) => hd.toLowerCase().includes(w)) ? 4 : 0;
        const money =
          (t.rows.some((r) => /[$€£¥]/.test(r[c] || "")) ? 3 : 0) +
          (MONEY_HEAD.test(hd) ? 2 : 0) -
          (/balance/i.test(hd) ? 3 : 0);
        const s =
          named +
          money +
          Math.min(2, t.rows.length / 10) +
          (t.rows.some((r) => words.some((w) => r.join(" ").toLowerCase().includes(w))) ? 2 : 0);
        if (!best || s > best.s) {
          best = { s, t, c };
        }
      }
    }
    if (!best) {
      return null;
    }
    const { t, c } = best,
      hd = (t.head[c] || "").toLowerCase();
    const textCols = Array.from({ length: Math.max(...t.rows.map((r) => r.length)) }, (_, i) => i).filter(
      (i) => !t.nums.includes(i)
    );
    const label = (r) =>
      textCols
        .map((i) => r[i])
        .filter((x) => x && !/^\d{1,4}[-/.]\d{1,2}([-/.]\d{1,4})?$/.test(x))
        .join(", ")
        .slice(0, 70) || r[0];
    const named = words.some((w) => hd.includes(w)); // "the average gas bill", with a column called Gas: "bill" isn't something to look for in the rows
    const topic = words.filter(
      (w) =>
        !hd.includes(w) && !(named && /^(?:bills?|readings?|usage|levels?|rates?|scores?|results?|column)$/.test(w))
    );
    let rows = t.rows.filter((r) => !isNaN(cellNum(r[c]))),
      about = "",
      judged = false;
    if (!topic.length && prev?.spend) {
      want.spend = true;
    }
    if (topic.length) {
      const stem = (w) => w.replace(/(?:ies|es|s)$/, "");
      const lit = rows.filter((r) => topic.some((w) => label(r).toLowerCase().includes(stem(w))));
      const exact =
        lit.length && topic.some((w) => lit.every((r) => r.some((x) => stem(String(x).toLowerCase()) === stem(w)))); // a category column says so itself
      let picked = lit;
      if (!exact) {
        // which merchants are "food": the one thing here that needs a model
        const names = [...new Set(rows.map(label))].slice(0, 126);
        let ok = null;
        try {
          ok = await matchEntries(names, topic.join(" "), signal);
        } catch (e) {
          if (signal?.aborted) {
            throw e;
          }
        }
        if (!ok && !lit.length) {
          return null;
        } // can't tell which rows are meant: left to the answer itself
        if (ok) {
          picked = rows.filter((x) => lit.includes(x) || ok.has(label(x)));
          judged = true;
        }
      }
      if (!picked.length) {
        return null;
      }
      rows = picked;
      about = ` about “${topic.join(" ")}”`;
    }
    let vals = rows.map((r) => cellNum(r[c]));
    if (want.spend && vals.some((v) => v < 0) && vals.some((v) => v > 0)) {
      // money out and money in share a column: keep the side that is spending
      const out = t.rows.filter((r) => cellNum(r[c]) < 0).length >= t.rows.length / 2 ? -1 : 1;
      rows = rows.filter((_, i) => Math.sign(vals[i]) === out);
      vals = rows.map((r) => cellNum(r[c]));
    }
    if (!rows.length) {
      return null;
    }
    const sample = String(rows[0][c]),
      cur = (sample.match(/[$€£¥]/) || [""])[0],
      pct = /%/.test(sample);
    // as many decimals as the column has; money always has two or none (Excel keeps 88.40 as 88.4)
    const places = Math.max(
      ...t.rows.map((r) => {
        const n = cellNum(r[c]);
        return isNaN(n) ? 0 : (String(n).split(".")[1] || "").length;
      })
    );
    const dec = !places ? 0 : cur || MONEY_HEAD.test(hd) ? 2 : Math.min(4, places);
    const show = (n) => {
      const a = want.spend ? Math.abs(n) : n;
      return (
        (a < 0 ? "-" : "") +
        cur +
        Math.abs(a).toLocaleString("en-US", {
          minimumFractionDigits: dec,
          maximumFractionDigits: Math.max(dec, want.op === "average" ? 2 : dec),
        }) +
        (pct ? "%" : "")
      );
    };
    const sum = Math.round(vals.reduce((a, b) => a + b, 0) * 1e4) / 1e4;
    const list =
      rows
        .slice(0, 14)
        .map((r) => `${label(r)} ${show(cellNum(r[c]))}`)
        .join("; ") + (rows.length > 14 ? `; and ${rows.length - 14} more` : "");
    const col = t.head[c] ? `, “${t.head[c]}” column` : "";
    const size = (r) => (want.spend ? Math.abs(cellNum(r[c])) : cellNum(r[c])),
      by = [...rows].sort((a, b) => size(a) - size(b)); // the biggest expense is the most negative figure
    if (want.op === "highest") {
      by.reverse();
    }
    const res =
      want.op === "total"
        ? `the total${about} is ${show(sum)} (${rows.length} rows: ${list})`
        : want.op === "average"
          ? `the average${about} is ${show(sum / rows.length)} over ${rows.length} rows`
          : want.op === "count"
            ? `${rows.length} rows${about}: ${list}`
            : `the ${want.op}${about} is ${show(cellNum(by[0][c]))}: ${label(by[0])}`;
    const which = named ? ` ${hd}` : "";
    const on = topic.length ? (want.spend ? ` on ${topic.join(" ")}` : ` for ${topic.join(" ")}`) : "",
      n = rows.length,
      items =
        rows
          .slice(0, 20)
          .map((r) => `- ${label(r)}: ${show(cellNum(r[c]))}`)
          .join("\n") + (n > 20 ? `\n- and ${n - 20} more` : "");
    const say =
      (want.op === "total"
        ? (want.spend ? `You spent **${show(sum)}**${on}` : `The total${which}${on} is **${show(sum)}**`) +
          `, added up from ${n} row${n === 1 ? "" : "s"}:\n\n${items}`
        : want.op === "average"
          ? `The average${which}${on} is **${show(sum / n)}**, over ${n} rows that add up to ${show(sum)}.`
          : want.op === "count"
            ? `**${n}**${on}:\n\n${items}`
            : `The ${want.op}${which}${on} is **${label(by[0])}**, at **${show(cellNum(by[0][c]))}**.` +
              (by.length > 2
                ? ` After that come ${label(by[1])} (${show(cellNum(by[1][c]))}) and ${label(by[2])} (${show(cellNum(by[2][c]))}).`
                : "")) +
      (judged
        ? `\n\nI went by the names to decide which rows are ${topic.join(" ")}, so give ${want.op === "total" || want.op === "count" ? "the list" : "that"} a quick look.`
        : "");
    // a plain question about the figures is answered with exactly this on the on-device model; anything more goes to the model with the fact
    const plain =
      want.q.length < 110 &&
      !/\b(?:why|explain|compare|should|advice|trends?|how (?:can|do|could)|tips?|save|chart|graph|percent\w*|per (?:day|week|month))\b|%/.test(
        want.q
      );
    return { fact: `Worked out exactly in code from the table${col}: ${res}`, say: plain ? say : "" };
  }

