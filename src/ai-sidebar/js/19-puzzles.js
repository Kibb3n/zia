  // ----- word games, worked out in code -----
  // Small models can't see the letters inside words (they read word pieces), so reasoning about a Wordle board goes wrong. From
  // the board the page reader saw, the facts are worked out here and handed over as given, like the arithmetic above; the model
  // only has to turn them into a hint. Returns "" when the page isn't a board this knows.
  function gameHints(text) {
    const t = String(text || "");
    const out = [];
    // which puzzle: "No. 1630" / "#1630" and a date, wherever the page shows them (the welcome screen, a header)
    const num = t.match(/\b(?:No\.|Puzzle|Game)\s?#?\s?(\d{3,5})\b|#(\d{3,5})\b/i);
    const day = t.match(
      /\b(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)?[a-z]*,?\s*(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2}),?\s+(20\d\d)\b/
    );
    const puzzle = [num ? `No. ${num[1] || num[2]}` : "", day ? `${day[1]} ${day[2]}, ${day[3]}` : ""]
      .filter(Boolean)
      .join(", ");
    const block = screenOf(t);
    if (!block) {
      return puzzle ? `The page shows puzzle ${puzzle}.` : "";
    }
    if (puzzle) {
      out.push(`The page shows puzzle ${puzzle}.`);
    }
    const ORD = ["1st", "2nd", "3rd", "4th", "5th", "6th"];
    // Wordle-style tiles: "1st letter, C, correct"
    const tiles = [...block.matchAll(/^(\d)(?:st|nd|rd|th) letter, ([a-z]), (correct|present|absent)\b/gim)]
      .map((m) => ({ pos: +m[1] - 1, l: m[2].toUpperCase(), st: m[3].toLowerCase() }))
      .concat(
        [...block.matchAll(/^Row (\d+), tile (\d): ([a-z]) \((correct|present|absent)\)$/gim)].map((m) => ({
          pos: +m[2] - 1,
          l: m[3].toUpperCase(),
          st: m[4].toLowerCase(),
          row: +m[1],
        }))
      );
    const keys = [...block.matchAll(/^(?:add )?([a-z])(?: \[[a-z]\])? \((correct|present|absent)\)$/gim)].map((m) => ({
      l: m[1].toUpperCase(),
      st: m[2].toLowerCase(),
    }));
    if (tiles.length || keys.length >= 3) {
      const len = tiles.length ? Math.max(5, ...tiles.map((x) => x.pos + 1)) : 5;
      const green = Array(len).fill(""),
        notAt = new Map(),
        inWord = new Set(),
        out1 = new Set();
      for (const x of tiles) {
        if (x.st === "correct") {
          green[x.pos] = x.l;
          inWord.add(x.l);
        } else if (x.st === "present") {
          inWord.add(x.l);
          if (!notAt.has(x.l)) {
            notAt.set(x.l, new Set());
          }
          notAt.get(x.l).add(x.pos);
        } else {
          out1.add(x.l);
        }
      }
      for (const k of keys) {
        if (k.st === "absent") {
          out1.add(k.l);
        } else {
          inWord.add(k.l);
        }
      }
      const absent = [...out1].filter((l) => !inWord.has(l)).sort();
      let rows = [...block.matchAll(/^Row \d+: ([A-Za-z]{4,8})$/gm)].map((m) => m[1].toUpperCase());
      if (!rows.length) {
        // unlabelled rows: rebuild the guesses from the positioned tiles
        const byRow = new Map();
        for (const x of tiles) {
          if (x.row) {
            const r = byRow.get(x.row) || [];
            r[x.pos] = x.l;
            byRow.set(x.row, r);
          }
        }
        rows = [...byRow.keys()]
          .sort((a, b) => a - b)
          .map((k) => byRow.get(k).join(""))
          .filter((w) => w.length >= 4 && !w.includes(","));
      }
      const solved = green.every(Boolean);
      out.push("Word game board (worked out in code from the tiles, so treat these as certain):");
      if (rows.length) {
        out.push(`Guesses so far: ${rows.join(", ")}${rows.length < 6 ? ` (${6 - rows.length} left)` : ""}.`);
      }
      if (solved) {
        out.push(`It's solved: the word is ${green.join("")}.`);
      } else {
        if (green.some(Boolean)) {
          out.push(`Letters in the right spot: ${green.map((l) => l || "_").join(" ")}.`);
        }
        const yel = [...notAt]
          .filter(([l]) => !green.includes(l) || notAt.get(l).size)
          .map(
            ([l, ps]) =>
              `${l} (not ${[...ps]
                .sort()
                .map((p) => ORD[p])
                .join(" or ")})`
          );
        if (yel.length) {
          out.push(`In the word but not in those spots: ${yel.join(", ")}.`);
        }
        if (absent.length) {
          out.push(`Not in the word: ${absent.join(", ")}.`);
        }
        const unused = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").filter((l) => !absent.includes(l) && !inWord.has(l));
        if (absent.length || inWord.size) {
          out.push(`Letters not tried yet: ${unused.join(" ")}.`);
        }
        out.push(
          "For a hint, give a clue that narrows it down (a letter, its position, or what the word means) without saying the word, unless they ask for the answer."
        );
      }
    }
    // Spelling Bee-style hive: seven letters, one in the centre
    const hive = block.match(/^Letters drawn on the board: (.+)$/m);
    if (hive) {
      const cells = hive[1]
        .trim()
        .split(/\s+(?=[A-Za-z](?:\s|$))/)
        .map((c) => c.trim());
      const letters = cells.map((c) => c[0].toUpperCase());
      const centre = cells.find((c) => /\(cent(?:re|er)\)/i.test(c));
      if (letters.length === 7 && centre && letters.every((l) => /[A-Z]/.test(l))) {
        out.push(
          `Letter hive (worked out in code): every word uses only ${letters.join(", ")}, must include the centre letter ${centre[0].toUpperCase()}, and is at least 4 letters long; letters can repeat. A word that uses all seven is a pangram.`
        );
      }
    }
    // anything selected on the board (Connections cards and the like)
    const picked = [...block.matchAll(/^(.{1,40}?) \((?:checked|selected|pressed)\)$/gm)].map((m) => m[1]);
    if (picked.length && picked.length <= 8) {
      out.push(`Selected on the board right now: ${picked.join(", ")}.`);
    }
    return out.join(" ");
  }
  // Once a Wordle-style board has been worked out in code, its raw tiles and keys (dozens of lines like "1st letter, C, absent" and
  // "add q (absent)") only repeat those facts at length: on the on-device model they took a good part of its window, and it read them
  // less reliably than the facts. They're left out of its prompt; the guesses and everything else on screen stay.
  const TILE_LINE =
    /^(?:\d(?:st|nd|rd|th) letter, [a-z], |Row \d+, tile \d: |(?:add )?[a-z](?: \[[a-z]\])? \((?:correct|present|absent)\)$)/i;
  function leanBoard(text) {
    const t = String(text || ""),
      i = pageHeadEnd(t);
    if (i < 0 || !screenOf(t) || !/\bWord game board\b/.test(gameHints(t))) {
      return t;
    }
    return (
      t
        .slice(0, i)
        .split("\n")
        .filter((l) => !TILE_LINE.test(l))
        .join("\n") + t.slice(i)
    );
  }
  // ----- the NYT's own puzzle data -----
  // Asked for an answer, the model guessed from the clues, or took it from whichever answer page a search turned up (another day's, or
  // garbled on the way), and was often plainly wrong. The puzzle the game loads comes with its solution, and it's read here the same way
  // the game loads it, with your own NYT sign-in (a puzzle your account can't open stays closed). Answers and checks are then written in
  // code, exactly. For a hint, one safe fact is worked out in code and the model is never told the answer, so it can't give it away.
  const nytCache = new Map();
  async function nytFetch(path, signal, html) {
    const c = new AbortController(),
      timer = setTimeout(() => c.abort(), 9000),
      onAbort = () => c.abort();
    signal?.addEventListener("abort", onAbort);
    try {
      const res = await fetch("https://www.nytimes.com" + path, {
        credentials: "include",
        headers: { Accept: html ? "text/html" : "application/json" },
        signal: c.signal,
      });
      if (!res.ok) {
        return null;
      }
      return html ? await res.text() : await res.json();
    } catch (e) {
      if (signal?.aborted) {
        throw e;
      }
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  // Spelling Bee and Letter Boxed keep theirs in the page: window.gameData = {…}
  const gameDataOf = (html) => {
    const m = String(html || "").match(/window\.gameData\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/);
    try {
      return m ? JSON.parse(m[1]) : null;
    } catch {
      return null;
    }
  };
  const upper = (x) =>
    String(x || "")
      .toUpperCase()
      .trim();
  function parseCrossword(j) {
    const b = Array.isArray(j?.body) ? j.body[0] : j?.body;
    if (!Array.isArray(b?.clues) || !Array.isArray(b?.cells)) {
      return null;
    }
    const clues = b.clues
      .map((c) => {
        const cells = (c?.cells || []).map((i) => upper(b.cells[i]?.answer));
        const text = []
          .concat(c?.text || [])
          .map((t) => (typeof t === "string" ? t : t?.plain || ""))
          .join(" ")
          .replace(/<[^>]+>/g, "")
          .replace(/\s+/g, " ")
          .trim();
        return {
          label: String(c?.label ?? ""),
          dir: /^d/i.test(c?.direction || "") ? "Down" : "Across",
          text,
          cells,
          answer: cells.join(""),
        };
      })
      .filter((c) => c.label && c.cells.length);
    if (clues.length < 4 || clues.filter((c) => c.cells.every(Boolean)).length < clues.length * 0.9) {
      return null;
    } // no solution in it
    return { kind: "crossword", clues, date: String(j?.publicationDate || "").slice(0, 10) };
  }
  // The crosswords change over at 10pm New York time, so late in the evening "today's" on the page can be tomorrow's: the page's own
  // date decides, when it shows one close to today.
  function shownDay(page) {
    const t = String(page?.text || ""),
      i = t.indexOf(PAGE_TEXT_SEP);
    const m = t
      .slice(i >= 0 ? i : 0)
      .slice(0, 2500)
      .match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d\d)\b/);
    if (!m) {
      return "";
    }
    const d = new Date(
      +m[3],
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(m[1]),
      +m[2]
    );
    return Math.abs(d - new Date()) < 2.5 * 86400000 ? isoDay(d) : "";
  }
  async function nytPuzzle(page, signal) {
    const g = whichGame(page);
    if (!g?.id) {
      return null;
    }
    const shown = g.day.today && /^(?:mini|midi|daily)$/.test(g.id) ? shownDay(page) : "";
    const iso = g.day.iso,
      key = g.id + "|" + iso + "|" + shown;
    if (nytCache.has(key)) {
      return nytCache.get(key);
    }
    let d = null;
    if (g.id === "wordle") {
      const j = await nytFetch(`/svc/wordle/v2/${iso}.json`, signal);
      if (/^[a-z]{5}$/i.test(j?.solution || "")) {
        d = { kind: "wordle", answer: upper(j.solution) };
      }
    } else if (g.id === "connections") {
      const j = await nytFetch(`/svc/connections/v2/${iso}.json`, signal);
      const groups = (j?.categories || [])
        .map((c) => ({
          title: String(c?.title || "").trim(),
          words: (c?.cards || []).map((x) => upper(x?.content || x?.image_alt_text)).filter(Boolean),
        }))
        .filter((c) => c.words.length === 4);
      if (groups.length === 4) {
        d = { kind: "connections", groups };
      }
    } else if (g.id === "strands") {
      const j = await nytFetch(`/svc/strands/v2/${iso}.json`, signal);
      const words = (j?.themeWords || j?.theme_words || []).map(upper).filter(Boolean);
      if (j?.spangram && words.length) {
        d = { kind: "strands", clue: String(j.clue || "").trim(), spangram: upper(j.spangram), words };
      }
    } else if (g.id === "spelling-bee" && g.day.today) {
      const t = gameDataOf(await nytFetch("/puzzles/spelling-bee", signal, true))?.today;
      if (t?.answers?.length && t?.pangrams?.length) {
        d = { kind: "bee", pangrams: t.pangrams.map(upper), answers: t.answers.map(upper) };
      }
    } else if (g.id === "letter-boxed" && g.day.today) {
      const t = gameDataOf(await nytFetch("/puzzles/letter-boxed", signal, true));
      const sol = (t?.ourSolution || []).map(upper).filter(Boolean);
      if (sol.length) {
        d = { kind: "boxed", solution: sol };
      }
    } else if (/^(?:mini|midi|daily)$/.test(g.id)) {
      const p = `/svc/crosswords/v6/puzzle/${g.id}`;
      for (const path of g.day.today
        ? [shown && `${p}/${shown}.json`, `${p}.json`, `${p}/${iso}.json`]
        : [`${p}/${iso}.json`]) {
        if (path && (d = parseCrossword(await nytFetch(path, signal)))) {
          break;
        }
      }
    }
    if (!d) {
      return null;
    } // (not remembered: you may be signed in next time)
    d.name = g.name;
    d.short = g.short;
    d.day = g.day;
    if (d.date && d.date !== iso && /^20\d\d-\d\d-\d\d$/.test(d.date)) {
      const [y, mo, dd] = d.date.split("-").map(Number);
      d.day = {
        ...g.day,
        today: false,
        iso: d.date,
        long: new Date(y, mo - 1, dd).toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        }),
      };
    }
    nytCache.set(key, d);
    return d;
  }
  // what a message about the puzzle wants: { mode: "answer" | "check" | "hint" | "", ref: { label, dir } | null, guess }
  const NO_SPOIL =
    /\b(?:hints?|nudge|clue me in|without (?:telling|giving|revealing|spoil\w*|showing)|(?:don'?t|do not) (?:tell|give|reveal|spoil|show)|no spoilers?)\b/i;
  const ANSWER_ASK =
    /\b(?:answers?|solutions?|solve[ds]?|reveal|give up|spoil it|just tell me|fill (?:it|this|the (?:grid|rest)) in|what(?:'?s| is| are| was) (?:the |today'?s )?(?:word|wordle|spangram|pangrams?|theme words|categories|groups))\b/i;
  const CLUE_REF = /\b(\d{1,3})\s*-?\s*(across|down)\b|\b(\d{1,3})-?([ad])\b|\b(across|down)\s+(\d{1,3})\b/i;
  const NOT_GUESS =
    /^(?:right|correct|wrong|means?|it|that|this|hints?|clues?|answers?|about|for|the|an?|long|letters?|across|down|solved|done|today|tomorrow|yesterday|please|now|here|puzzle|game|then|again|hard|easy|good|possible)$/i;
  const GROUPS = ["Yellow", "Green", "Blue", "Purple"];
  function gameAsk(text) {
    const t = String(text || "");
    const r = t.match(CLUE_REF);
    const ref = r ? { label: r[1] || r[3] || r[6], dir: /^d/i.test(r[2] || r[4] || r[5]) ? "Down" : "Across" } : null;
    if (/\bhow am i doing\b/i.test(t)) {
      return { mode: "", ref };
    }
    // a guess to check: "is it CRANE?", "what about CRANE?", "is CRANE right?", "is 4 down OREO?", "4 down is OREO", "OREO for 4 down?"
    const W = "[\"“'‘]?([a-z]{2,21})[\"”'’]?",
      END = "\\s*[?.!]*\\s*$";
    const said = /^\s*what(?:'?s| is| are| was| does)\b/i.test(t)
      ? null
      : t.match(
          new RegExp(
            "\\b(?:is|could|can) (?:it|the (?:word|answer)|today'?s (?:word|wordle|answer))(?: be)?\\s+" + W + END,
            "i"
          )
        ) ||
        t.match(new RegExp("\\b(?:what|how) about\\s+" + W + END, "i")) ||
        t.match(new RegExp("\\bis\\s+" + W + "\\s+(?:right|correct|it|the (?:word|answer))" + END, "i")) ||
        t.match(new RegExp("^\\s*(?:it'?s|i (?:think|guess|bet)(?: it'?s)?)\\s+" + W + END, "i")) ||
        (ref &&
          (t.match(
            new RegExp(
              "(?:^|\\s)(?:is\\b.*(?:across|down|\\d-?[ad])|(?:across|down|\\d-?[ad])\\s+(?:is|=|be))\\s+" + W + END,
              "i"
            )
          ) ||
            t.match(new RegExp("^\\s*" + W + "\\s+(?:for|at|in)\\s+(?:\\d|across|down)", "i"))));
    const guess = said && !NOT_GUESS.test(said[1]) ? said[1].toUpperCase() : "";
    if (guess && !NO_SPOIL.test(t)) {
      return { mode: "check", ref, guess };
    }
    if (
      !NO_SPOIL.test(t) &&
      /\b(?:are|is|do|does|could)\b.*\b(?:a group|together|belong|a category|connected)\b/i.test(t)
    ) {
      return { mode: "check", ref, guess: "" };
    } // Connections
    if (NO_SPOIL.test(t) || (ref && /\bmeans?\b/i.test(t))) {
      return { mode: "hint", ref };
    }
    if (ref && /\b(?:what(?:'?s| is)|answers?|solve|tell me|give me|reveal|solution)\b/i.test(t)) {
      return { mode: "answer", ref };
    }
    if (ANSWER_ASK.test(t)) {
      return { mode: "answer", ref };
    }
    if (/\b(?:help|stuck|next (?:word|step|move)|where (?:do|should) i|what (?:does|do) the clues?)\b/i.test(t)) {
      return { mode: "hint", ref };
    }
    return { mode: "", ref };
  }
  const clueText = (c) => (c.text || "").replace(/\*/g, "∗").replace(/\[/g, "(").replace(/\]/g, ")"); // nothing the markdown would take as bold or a citation
  const dayNote = (d) => (d.day.today ? "today's" : "the") + (d.day.today ? "" : " " + d.day.long);
  // An answer written in code: the whole solution, one clue, one Connections group.
  function gameAnswer(d, ask, text) {
    const day = d.day.today ? "Today's" : `The ${d.day.long}`;
    if (d.kind === "wordle") {
      return `${d.day.today ? "Today's Wordle" : `The Wordle for ${d.day.long}`} is **${d.answer}**.`;
    }
    if (d.kind === "connections") {
      const i = GROUPS.findIndex((c) => new RegExp("\\b" + c + "\\b", "i").test(text || ""));
      if (i >= 0 && d.groups[i]) {
        return `${GROUPS[i]} is **${d.groups[i].title}**: ${d.groups[i].words.join(", ")}.`;
      }
      return (
        `${day} Connections groups:\n\n` +
        d.groups.map((g, k) => `- **${GROUPS[k]}: ${g.title}**: ${g.words.join(", ")}`).join("\n")
      );
    }
    if (d.kind === "strands") {
      return `The spangram is **${d.spangram}**${d.clue ? ` (the theme is “${d.clue}”)` : ""}. The theme words are ${d.words.join(", ")}.`;
    }
    if (d.kind === "bee") {
      return `${day} pangram${d.pangrams.length > 1 ? "s are" : " is"} **${d.pangrams.join(", ")}**.\n\nAll ${d.answers.length} words: ${d.answers.map((w) => (d.pangrams.includes(w) ? `**${w}**` : w)).join(", ")}.`;
    }
    if (d.kind === "boxed") {
      return `The NYT's own solution is **${d.solution.join(" – ")}**. There are often other ways to solve it.`;
    }
    if (d.kind === "crossword") {
      if (ask?.ref) {
        const c = d.clues.find((x) => x.label === ask.ref.label && x.dir === ask.ref.dir);
        return c
          ? `**${c.label} ${c.dir}** (${clueText(c)}) is **${c.answer}**.`
          : `There's no ${ask.ref.label} ${ask.ref.dir} in this puzzle.`;
      }
      const part = (dir) =>
        `**${dir}**\n\n` +
        d.clues
          .filter((c) => c.dir === dir)
          .map((c) => `- **${c.label}** ${clueText(c)}: **${c.answer}**`)
          .join("\n");
      return `Here are the answers to ${dayNote(d)} ${d.short === "the crossword" ? "crossword" : d.short.replace(/^the /, "")}, from the NYT's own puzzle:\n\n${part("Across")}\n\n${part("Down")}`;
    }
    return "";
  }
  // "is it CRANE?", "is 4 down OREO?", "are APPLE, PEAR, … a group?": answered yes or no, without giving anything else away
  function gameCheck(d, ask, text) {
    if (d.kind === "wordle" && ask.guess.length === 5) {
      return ask.guess === d.answer ? `Yes, it's **${d.answer}**!` : `No, it isn't ${ask.guess}. Want a hint?`;
    }
    if (d.kind === "crossword" && ask.ref && ask.guess) {
      const c = d.clues.find((x) => x.label === ask.ref.label && x.dir === ask.ref.dir);
      if (c) {
        return ask.guess === c.answer
          ? `Yes, ${c.label} ${c.dir} is **${c.answer}**.`
          : `No, ${c.label} ${c.dir} isn't ${ask.guess}${ask.guess.length !== c.answer.length ? ` (it needs ${c.answer.length} letters, not ${ask.guess.length})` : ""}. Want a hint?`;
      }
    }
    if (d.kind === "connections") {
      const up = " " + upper(text).replace(/[^A-Z0-9]+/g, " ") + " ";
      const picked = d.groups.flatMap((g, i) =>
        g.words.filter((w) => up.includes(" " + w.replace(/[^A-Z0-9]+/g, " ") + " ")).map((w) => ({ w, i }))
      );
      if (picked.length === 4) {
        const n = Math.max(...GROUPS.map((_, i) => picked.filter((p) => p.i === i).length));
        return n === 4
          ? "Yes, those four are a group!"
          : n === 3
            ? "Close: three of those belong together, but one doesn't."
            : n === 2
              ? "Not quite: only two of those belong together."
              : "No, those are all from different groups.";
      }
    }
    return "";
  }
  // One safe fact for a hint; each further hint in the chat gives a little more. The model puts it into words.
  function gameHint(d, ask, n, page) {
    const letters = (w) => `${w.length} letter${w.length === 1 ? "" : "s"}`;
    let fact = "";
    if (d.kind === "wordle") {
      const vowels = [...d.answer].filter((c) => "AEIOU".includes(c)).length,
        twice = new Set(d.answer).size < 5;
      const green =
        (gameHints(page?.text || "").match(/Letters in the right spot: ([A-Z_](?: [A-Z_]){4})/) || [])[1]?.split(" ") ||
        [];
      const open = [0, 1, 2, 3, 4].filter((i) => green[i] !== d.answer[i]);
      const ORD = ["first", "second", "third", "fourth", "fifth"];
      fact =
        n === 0
          ? `the word has ${vowels} vowel${vowels === 1 ? "" : "s"} and ${twice ? "a letter that appears twice" : "no repeated letters"}`
          : open.length
            ? `the ${ORD[open[(n - 1) % open.length]]} letter is ${d.answer[open[(n - 1) % open.length]]}`
            : "every letter they have is already in the right place";
    } else if (d.kind === "connections") {
      const g = d.groups;
      fact =
        n === 0
          ? `${g[0].words[0]} and ${g[0].words[2]} belong together`
          : n <= 4
            ? `the ${GROUPS[n - 1].toLowerCase()} group is "${g[n - 1].title}"`
            : `${g[3].words[(n - 5) % 4]} is in the purple group`;
    } else if (d.kind === "strands") {
      const w = d.words[Math.max(0, n - 2) % d.words.length];
      fact =
        n === 0
          ? `the spangram has ${letters(d.spangram)} and starts with ${d.spangram[0]}`
          : n === 1
            ? `the spangram starts with ${d.spangram.slice(0, Math.ceil(d.spangram.length / 2))}`
            : `a theme word has ${letters(w)} and starts with ${w.slice(0, 2)}`;
    } else if (d.kind === "bee") {
      const w = d.answers[(n * 7) % d.answers.length],
        p = d.pangrams[0];
      fact =
        n === 0
          ? `there are ${d.answers.length} words in all and ${d.pangrams.length} pangram${d.pangrams.length === 1 ? "" : "s"}; a pangram starts with ${p.slice(0, 2)} and has ${letters(p)}`
          : `a word starting with ${w.slice(0, Math.min(3, w.length - 1))} has ${letters(w)}`;
    } else if (d.kind === "boxed") {
      const w = d.solution[Math.max(0, n - 1) % d.solution.length];
      fact =
        n === 0
          ? `the NYT's own solution takes ${d.solution.length} word${d.solution.length === 1 ? "" : "s"}`
          : `word ${1 + (Math.max(0, n - 1) % d.solution.length)} of the NYT's solution starts with ${w[0]} and has ${letters(w)}`;
    } else if (d.kind === "crossword") {
      const c = ask?.ref
        ? d.clues.find((x) => x.label === ask.ref.label && x.dir === ask.ref.dir)
        : d.clues[n % d.clues.length];
      if (!c) {
        return "";
      }
      const k = ask?.ref ? n : Math.floor(n / d.clues.length),
        L = c.cells.length;
      const show = new Set(
        k === 0
          ? [0]
          : k === 1
            ? [0, L - 1]
            : k === 2
              ? [0, L - 1, Math.floor(L / 2)]
              : c.cells.map((_, i) => i).filter((i) => i !== 1)
      );
      fact = `${c.label} ${c.dir} ("${clueText(c)}") is ${letters(c.answer)} and fits ${c.cells.map((x, i) => (show.has(i) ? x : "_")).join(" ")}`;
    }
    return fact
      ? `The hint to give now, worked out from the NYT's own solution: ${fact}. Say it in a friendly sentence; you can add what the clue is getting at. You haven't been told the answer, so don't guess it or say you know it.`
      : "";
  }
