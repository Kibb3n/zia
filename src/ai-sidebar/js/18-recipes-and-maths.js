  // ----- scaling a recipe, done exactly in code -----
  // "Double it", "half the recipe", "for 6 people": small models get fractions wrong (1 1/2 cups doubled is not 2 1/2 cups), so when the
  // page has a recipe (from the site's own data) and the question scales it, every amount is worked out here and handed over as a fact.
  const NUM_WORDS = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    fifteen: 15,
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
  };
  const VULGAR = {
    "½": 1 / 2,
    "⅓": 1 / 3,
    "⅔": 2 / 3,
    "¼": 1 / 4,
    "¾": 3 / 4,
    "⅛": 1 / 8,
    "⅜": 3 / 8,
    "⅝": 5 / 8,
    "⅞": 7 / 8,
    "⅕": 1 / 5,
  };
  const QTY = "\\d+\\s+\\d+\\/\\d+|\\d+\\s*[½⅓⅔¼¾⅛⅜⅝⅞⅕]|\\d+\\/\\d+|[½⅓⅔¼¾⅛⅜⅝⅞⅕]|\\d+(?:\\.\\d+)?";
  const QTY_RE = new RegExp(`^(${QTY})(?:\\s*(?:-|–|to)\\s*(${QTY}))?(?=\\s|[a-zA-Z(]|$)\\s*(.*)$`);
  const METRIC = /^(?:g|gr|grams?|kg|kilos?|kilograms?|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|cl|dl)\b/i;
  function parseQty(s) {
    s = String(s).trim();
    let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
    if (m) {
      return +m[1] + m[2] / m[3];
    }
    if ((m = s.match(/^(\d+)\s*([½⅓⅔¼¾⅛⅜⅝⅞⅕])$/))) {
      return +m[1] + VULGAR[m[2]];
    }
    if ((m = s.match(/^(\d+)\/(\d+)$/))) {
      return m[1] / m[2];
    }
    if (VULGAR[s] != null) {
      return VULGAR[s];
    }
    return /^\d+(?:\.\d+)?$/.test(s) ? +s : NaN;
  }
  // cups and spoons in kitchen fractions (1 1/2, 3/4, 2/3); grams and millilitres as plain numbers
  function fmtQty(n, metric) {
    if (metric) {
      return n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
    }
    const whole = Math.floor(n + 1e-9),
      f = n - whole;
    const FR = [
      [0, ""],
      [1 / 8, "1/8"],
      [1 / 4, "1/4"],
      [1 / 3, "1/3"],
      [3 / 8, "3/8"],
      [1 / 2, "1/2"],
      [5 / 8, "5/8"],
      [2 / 3, "2/3"],
      [3 / 4, "3/4"],
      [7 / 8, "7/8"],
      [1, ""],
    ];
    let best = FR[0];
    for (const x of FR) {
      if (Math.abs(f - x[0]) < Math.abs(f - best[0])) {
        best = x;
      }
    }
    const w = best[0] === 1 ? whole + 1 : whole;
    return w && best[1] ? `${w} ${best[1]}` : best[1] || String(w);
  }
  const recipeHints = (ask, text) => recipeWork(ask, text)?.fact || "";
  // the same as a finished answer, for when converting or scaling is all that was asked ("double it", "in grams", "for 6 people")
  const RECIPE_WORDS = new Set(
    "convert converted conversion double doubled twice triple tripled quadruple half halve halved scale scaled make makes made recipe batch ingredients ingredient amounts amount quantities everything serve serves serving servings feed people persons person guests adults kids portions units unit metric imperial american grams gram kilos millilitres milliliters litres liters celsius fahrenheit centigrade degrees cups cup ounces pounds use using instead change put turn change only just also now would times".split(
      " "
    )
  );
  function recipeDone(ask, text) {
    if (ftokens(ask).some((w) => !RECIPE_WORDS.has(w) && !/^\d+$/.test(w) && !(w in NUM_WORDS))) {
      return "";
    }
    const r = recipeWork(ask, text);
    if (!r) {
      return "";
    }
    const name = dataLine(text, "Recipe");
    return (
      `Here's ${name ? `**${name}**` : "the recipe"} ${r.how}:\n\n${r.items.map((x) => "- " + x).join("\n")}` +
      (r.heat.length
        ? `\n\n${r.heat
            .map((x) => x.replace(" = ", " is "))
            .join(", ")
            .replace(/^./, (c) => c.toUpperCase())}.`
        : "") +
      (r.scaled
        ? "\n\nA bigger or smaller batch can need a different pan and a few minutes more or less, so go by how it looks."
        : "")
    );
  }
  function recipeWork(ask, text) {
    const m = String(text || "").match(
      /^=== THE PAGE'S OWN DATA \(exact facts the site provides: [^)]*\brecipe\b[^)]*\) ===\n([\s\S]*?)(?:\n\n=== |$)/
    );
    if (!m) {
      return null;
    }
    const words = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(new RegExp(`\\b(${Object.keys(NUM_WORDS).join("|")})\\b`, "g"), (w) => NUM_WORDS[w]);
    const q = words(ask).replace(/double[- ]?check|half (?:an? )?(?:hour|minute|day|way)|halfway/g, " ");
    const makes = parseFloat((m[1].match(/^Makes: (\d+(?:\.\d+)?)/m) || [])[1]) || 0;
    const aboutAmounts =
      /\b(?:recipe|batch|it|this|amounts?|ingredients?|quantit(?:y|ies)|portions?|servings?|scale|make|cook|bake)\b/.test(
        q
      );
    let f = 0;
    if (/\b(?:double|doubled|twice)\b|\b2x\b|\bx2\b/.test(q) && aboutAmounts) {
      f = 2;
    } else if (/\b(?:triple|tripled)\b|\b3x\b|\bx3\b/.test(q) && aboutAmounts) {
      f = 3;
    } else if (/\b(?:quadruple|quadrupled)\b|\b4x\b|\bx4\b/.test(q) && aboutAmounts) {
      f = 4;
    } else if (/\b(?:half|halve|halved)\b/.test(q) && aboutAmounts) {
      f = 0.5;
    } else {
      const n = q.match(
        /\b(?:for|feed|feeds|serve|serves|serving)\s+(\d{1,3})\b|\b(\d{1,3})\s+(?:people|persons?|servings?|portions?|guests?|adults|kids|of us)\b/
      );
      const want = n ? +(n[1] || n[2]) : 0;
      if (want && makes) {
        f = want / makes;
      } else {
        const x = q.match(/\b(\d+(?:\.\d+)?)\s?x\b|\bx\s?(\d+(?:\.\d+)?)\b|\btimes\s+(\d+(?:\.\d+)?)\b/);
        if (x && aboutAmounts) {
          f = +(x[1] || x[2] || x[3]);
        }
      }
    }
    const to = unitTarget(ask); // "in grams", "use Celsius"
    if (f > 50) {
      f = 0;
    }
    if ((!f || f === 1) && !to) {
      return null;
    }
    const scaling = !!f && f !== 1;
    if (!scaling) {
      f = 1;
    }
    const items = m[1]
      .split("\n")
      .filter((l) => l.startsWith("- "))
      .map((l) => l.slice(2));
    if (!items.length) {
      return null;
    }
    const makesNow = scaling && makes ? `, making ${fmtQty(makes * f, true)} instead of ${makes}` : "";
    const how =
      f === 2 ? "doubled" : f === 3 ? "tripled" : f === 0.5 ? "halved" : `scaled by ${Math.round(f * 100) / 100}`;
    const out = items.map((l) => {
      if (!scaling) {
        return l;
      }
      const p = words(l).match(QTY_RE);
      if (!p) {
        return `${l} (no amount to scale)`;
      }
      const a = parseQty(p[1]),
        b = p[2] ? parseQty(p[2]) : NaN,
        rest = l.slice(l.length - p[3].length);
      if (!isFinite(a)) {
        return l;
      }
      const metric = METRIC.test(rest);
      return `${fmtQty(a * f, metric)}${isFinite(b) ? "–" + fmtQty(b * f, metric) : ""} ${rest}`.trim();
    });
    if (to) {
      const done = out.map((l) => convertText(words(l).length === l.length ? l : words(l), to, true));
      const temps = [];
      for (const l of m[1].split("\n")) {
        if (/^\d+\. /.test(l)) {
          convertText(l, to, true, temps);
        }
      }
      const heat = [...new Set(temps.filter((x) => /°/.test(x)))];
      if (done.some((l, i) => l !== out[i]) || heat.length) {
        return {
          items: done,
          heat,
          scaled: scaling,
          how: `${scaling ? how + " and " : ""}in ${to === "metric" ? "metric" : "US"} units${makesNow}`,
          fact:
            `The recipe in ${to === "metric" ? "metric" : "US"} units${scaling ? `, scaled by ${Math.round(f * 100) / 100}` : ""}, worked out in code, so use these amounts exactly (spoons are kept where a recipe would): ${done.join("; ")}.` +
            (heat.length ? ` Temperatures: ${heat.join("; ")}.` : ""),
        };
      }
      if (!scaling) {
        return null;
      }
    }
    return {
      items: out,
      heat: [],
      scaled: true,
      how: how + makesNow,
      fact: `The recipe ${how}${makes ? ` (makes ${fmtQty(makes * f, true)} instead of ${makes})` : ""}, worked out in code, so use these amounts exactly: ${out.join("; ")}.`,
    };
  }
  // ----- arithmetic and date maths, done exactly in code -----
  // Small models get sums, percentages and "how many days until" wrong with total confidence, so when the question contains one the
  // result is worked out here and handed over as a fact (it also counts as a source for the answer check).
  // numbers, + - * / and brackets only, evaluated by hand so that nothing a user types is ever run as code
  function evalArithmetic(src) {
    const t = src.match(/\d+(?:\.\d+)?|[()+\-*/]/g) || [];
    let i = 0;
    const peek = () => t[i],
      next = () => t[i++];
    const expr = () => {
      let v = term();
      while (peek() === "+" || peek() === "-") {
        v = next() === "+" ? v + term() : v - term();
      }
      return v;
    };
    const term = () => {
      let v = unary();
      while (peek() === "*" || peek() === "/") {
        v = next() === "*" ? v * unary() : v / unary();
      }
      return v;
    };
    const unary = () => {
      if (peek() === "-") {
        next();
        return -unary();
      }
      if (peek() === "+") {
        next();
        return unary();
      }
      return atom();
    };
    const atom = () => {
      const x = next();
      if (x === "(") {
        const v = expr();
        if (next() !== ")") {
          throw new Error("bracket");
        }
        return v;
      }
      if (x === undefined || !/^\d/.test(x)) {
        throw new Error("number");
      }
      return parseFloat(x);
    };
    const v = expr();
    if (i !== t.length) {
      throw new Error("trailing");
    }
    return v;
  }
  function calcHints(text) {
    const t = String(text || "");
    const num = (x) => parseFloat(String(x).replace(/,/g, ""));
    const fmt = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });
    const N = "\\d[\\d,]*(?:\\.\\d+)?",
      out = [];
    for (const m of t.matchAll(new RegExp(`(${N})\\s*%\\s*of\\s*[$€£]?\\s*(${N})`, "gi"))) {
      out.push(`${m[1]}% of ${m[2]} = ${fmt((num(m[1]) * num(m[2])) / 100)}`);
    }
    const pc = t.match(
      new RegExp(
        `(?:percent(?:age)?|%)\\s*(?:change|increase|decrease|difference|growth)\\s*(?:from|between)\\s*[$€£]?\\s*(${N})\\s*(?:to|and)\\s*[$€£]?\\s*(${N})`,
        "i"
      )
    );
    if (pc && num(pc[1])) {
      const a = num(pc[1]),
        b = num(pc[2]);
      out.push(
        `the change from ${pc[1]} to ${pc[2]} is ${fmt(((b - a) / a) * 100)}% (${b >= a ? "an increase" : "a decrease"} of ${fmt(Math.abs(b - a))})`
      );
    }
    const operand = `[$€£]?\\(?${N}\\)?`,
      op = "(?:\\s*[+×÷*]\\s*|\\s+[-x/]\\s+)";
    for (const m of t.matchAll(new RegExp(`(?<![\\w./-])${operand}(?:${op}${operand})+(?![\\w/-])`, "g"))) {
      const expr = m[0]
        .replace(/[$€£,]/g, "")
        .replace(/×|\sx\s/g, " * ")
        .replace(/÷/g, " / ");
      if (!/^[\d\s.+\-*/()]+$/.test(expr)) {
        continue;
      }
      if (
        /\b(?:pages?|pp?|sections?|chapters?|ch|figures?|fig|tables?|steps?|parts?|items?|lines?|vol|no)\.?\s*$/i.test(
          t.slice(Math.max(0, m.index - 12), m.index)
        )
      ) {
        continue;
      } // "page 3 - 4" is a range, not a sum
      try {
        const v = evalArithmetic(expr);
        if (
          Number.isFinite(v) &&
          !(v < 0 && !/\b(?:calculate|subtract|minus|what is|what's|how much|equals?)\b|=/i.test(t))
        ) {
          out.push(`${m[0].trim()} = ${fmt(v)}`);
        }
      } catch {}
    }
    if (/\b(?:how many|how long|number of)\s+(?:days|weeks)\b|\bdays?\s+(?:until|till|since|between|from)\b/i.test(t)) {
      const found = [];
      for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
        found.push({ at: m.index, y: +m[1], mo: +m[2] - 1, d: +m[3] });
      }
      for (const m of t.matchAll(
        new RegExp(`\\b(${MON})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, "gi")
      )) {
        found.push({ at: m.index, y: m[3] ? +m[3] : 0, mo: MON_N(m[1]) - 1, d: +m[2] });
      }
      for (const m of t.matchAll(
        new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON})\\.?(?:,?\\s+(\\d{4}))?\\b`, "gi")
      )) {
        found.push({ at: m.index, y: m[3] ? +m[3] : 0, mo: MON_N(m[2]) - 1, d: +m[1] });
      }
      const dates = found.sort((a, b) => a.at - b.at).slice(0, 2);
      const now = new Date(),
        today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const show = (d) =>
        d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
      const days = (a, b) => Math.round((b - a) / 864e5);
      const mk = (x, ref) => {
        let d = new Date(x.y || today.getFullYear(), x.mo, x.d);
        if (!x.y && /\b(?:until|till|to)\b/i.test(t) && d < today) {
          d = new Date(today.getFullYear() + 1, x.mo, x.d);
        }
        return d;
      };
      if (dates.length) {
        const a = dates.length === 2 ? mk(dates[0]) : today,
          b = dates.length === 2 ? mk(dates[1]) : mk(dates[0]);
        const n = days(a, b),
          wk = (Math.abs(n) / 7).toLocaleString("en-US", { maximumFractionDigits: 1 });
        out.push(
          dates.length === 2
            ? `from ${show(a)} to ${show(b)} is ${Math.abs(n)} days (${wk} weeks)`
            : `today is ${show(today)}; ${show(b)} ${n === 0 ? "is today" : n > 0 ? `is ${n} days away (${wk} weeks)` : `was ${-n} days ago (${wk} weeks)`}`
        );
      }
    }
    return out.slice(0, 3).join("; ");
  }
