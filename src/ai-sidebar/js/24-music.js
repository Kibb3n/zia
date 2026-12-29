  // ----- music -----
  // Rate Your Music, Album of the Year, Pitchfork (and any page that says it's about an album). The album's own facts come from the page you
  // have open. RYM and AOTY turn away automated visits, and RYM blocks people's addresses for them, so the sidebar never fetches pages
  // from either on its own: they're read from your open tabs, or quoted from what the search engine shows.
  const OPEN_TAB_ONLY = /^https?:\/\/(?:[\w-]+\.)*(?:rateyourmusic\.com|sonemic\.com|albumoftheyear\.org)\//i;
  const ALBUM_URL =
    /^https?:\/\/(?:[\w-]+\.)*(?:rateyourmusic\.com\/release\/|albumoftheyear\.org\/album\/\d|pitchfork\.com\/reviews\/albums\/[\w-]+)/i;
  const albumOf = (page) => {
    const album = dataLine(page?.text, "Album"),
      artist = dataLine(page?.text, "Artist");
    return album
      ? { album, artist, year: (dataLine(page.text, "Released").match(/\b(?:19|20)\d\d\b/) || [])[0] || "" }
      : null;
  };
  const RESEARCH_ASK =
    /\b(?:research|dig (?:into|deeper)|look into|deep dive|find out more|background|story behind|reception|critics?|reviews?|reviewers|acclaim\w*|what (?:do|did) (?:people|critics|everyone)|consensus|interviews?|making of|influences?)\b/i;
  // Pitchfork prints readers' reviews under its critic's. Asked about one of them, the small model gets only that one: reading both, it
  // put a reader's words in the critic's mouth.
  function voiceOf(text, ask) {
    const i = text.indexOf("\nREADERS' REVIEWS (");
    if (i < 0) {
      return text;
    }
    const by = dataLine(text, "Pitchfork's critic").split(/\s+/).at(-1).toLowerCase(),
      q = String(ask || "").toLowerCase();
    const readers = /\b(?:readers?|users?|fans|listeners?|people|public|comment(?:er)?s|everyone)\b/.test(q),
      critic = /\b(?:critics?|reviewer|pitchfork|the review)\b/.test(q) || (by.length > 2 && q.includes(by));
    if (readers === critic) {
      return text;
    }
    const at = text.indexOf("=== PAGE TEXT ===");
    return critic ? text.slice(0, i) : (at > 0 ? text.slice(0, at) + "=== PAGE TEXT ===" : "") + text.slice(i);
  }
  const MUSIC_PRESS = [
    "pitchfork.com",
    "albumoftheyear.org",
    "rateyourmusic.com",
    "metacritic.com",
    "wikipedia.org",
    "theguardian.com",
    "nme.com",
    "rollingstone.com",
    "stereogum.com",
    "thelineofbestfit.com",
    "thequietus.com",
    "ra.co",
    "residentadvisor.net",
    "popmatters.com",
    "pastemagazine.com",
    "consequence.net",
    "sputnikmusic.com",
    "allmusic.com",
    "exclaim.ca",
    "clashmusic.com",
    "undertheradarmag.com",
    "npr.org",
    "nytimes.com",
    "theneedledrop.com",
    "slantmagazine.com",
    "diymag.com",
    "loudersound.com",
    "bandcamp.com",
    "complex.com",
    "thefader.com",
    "xxlmag.com",
    "hiphopdx.com",
    "beatsperminute.com",
  ];
  // Searches in several directions at once (the reviews, the scores, the background), then one page per publication, the press first.
  async function albumSearch(a, signal) {
    const who = `${a.artist} ${a.album}`.trim();
    const queries = [
      `${who} album review`,
      `${who} pitchfork review`,
      `${who} album of the year metacritic score`,
      `${who} album ${a.year} interview recording background`.replace(/\s+/g, " "),
    ];
    let failed = "";
    const sets = await pool(queries, 2, (q) =>
      failed
        ? []
        : webSearch(q, signal).catch((e) => {
            if (signal?.aborted) {
              throw e;
            }
            failed = e.message;
            return [];
          })
    ); // two at a time, so the search engine isn't hit all at once; none after one that failed
    const toks = ltokens(who),
      seen = new Set(),
      out = [];
    const rank = (r) => {
      const h2 = hostOf(r.url),
        k = MUSIC_PRESS.findIndex((x) => h2 === x || h2.endsWith("." + x));
      return k < 0 ? 50 : k;
    };
    const all = sets.flatMap((s, i) => (Array.isArray(s) ? s : s?.results || []).map((r, j) => ({ ...r, i, j })));
    for (const r of all.sort((x, y) => rank(x) - rank(y) || x.j - y.j)) {
      const host = hostOf(r.url).split(".").slice(-2).join("."),
        text =
          `${r.title} ${r.snippet || ""} ${decodeURIComponent(r.url.replace(/%(?![\da-f]{2})/gi, ""))}`.toLowerCase();
      if (seen.has(host) || (toks.length && toks.filter((w) => text.includes(w)).length < toks.length * 0.6)) {
        continue;
      }
      seen.add(host);
      out.push(r);
    }
    return { results: out.slice(0, 9), queries, failed: out.length ? "" : failed };
  }

  // The report on an album, on the on-device model. Given five reviews at once it mixed up who said what, so each source is asked about on
  // its own, and code puts the name, the score and the source number on each answer. Scores and quotes that aren't in the source are dropped.
  const REPORT_ASK =
    /\b(?:research|dig (?:in|into|deeper)|look into|deep dive|find out more|reception|consensus|acclaim\w*)\b|\bwhat (?:do|did) (?:people|critics|everyone|reviewers) (?:think|say|make)\b/i;
  const PRESS_NAME = {
    "theguardian.com": "The Guardian",
    "nme.com": "NME",
    "npr.org": "NPR",
    "nytimes.com": "The New York Times",
    "rollingstone.com": "Rolling Stone",
    "stereogum.com": "Stereogum",
    "thelineofbestfit.com": "The Line of Best Fit",
    "thequietus.com": "The Quietus",
    "ra.co": "Resident Advisor",
    "residentadvisor.net": "Resident Advisor",
    "popmatters.com": "PopMatters",
    "pastemagazine.com": "Paste",
    "consequence.net": "Consequence",
    "sputnikmusic.com": "Sputnikmusic",
    "allmusic.com": "AllMusic",
    "exclaim.ca": "Exclaim!",
    "clashmusic.com": "Clash",
    "undertheradarmag.com": "Under the Radar",
    "theneedledrop.com": "The Needle Drop",
    "slantmagazine.com": "Slant",
    "diymag.com": "DIY",
    "loudersound.com": "Louder",
    "bandcamp.com": "Bandcamp",
    "complex.com": "Complex",
    "thefader.com": "The Fader",
    "xxlmag.com": "XXL",
    "hiphopdx.com": "HipHopDX",
    "beatsperminute.com": "Beats Per Minute",
    "pitchfork.com": "Pitchfork",
    "wikipedia.org": "Wikipedia",
    "metacritic.com": "Metacritic",
    "albumoftheyear.org": "Album of the Year",
    "rateyourmusic.com": "RYM",
  };
  const pressName = (url) => {
    const h2 = hostOf(url),
      k = Object.keys(PRESS_NAME).find((x) => h2 === x || h2.endsWith("." + x));
    return k ? PRESS_NAME[k] : h2.replace(/^(?:www|en|m)\./, "");
  };
  async function albumReport(a, used, page, signal) {
    const ask = `You read one web page about the album “${a.album}” by ${a.artist} and report what it says. Write at most three lines, each starting with its label:\nScore: the score or star rating the page gives the album, copied exactly\nView: what the writer thinks of the album and why, in one or two plain sentences\nStory: how the album was made, what it's about or what influenced it, in one or two plain sentences\nLeave out a line if the page has nothing for it. Use only what the page says, and don't mention the page.`;
    const num = (s, re) => (String(s || "").match(re) || [])[1];
    const list = [
      {
        here: true,
        name: pressName(page.url),
        text: fitPage(voiceOf(page.text, "critic"), 5200, "review sound songs best weak production lyrics"),
      },
      ...used.map((r, i) => ({
        n: i + 1,
        name: pressName(r.url),
        url: r.url,
        text: r.evidence || r.text || r.snippet || "",
        whole: r.whole || r.evidence || "",
        brief: `${r.title} ${r.snippet || ""}`,
      })),
    ];
    // "Rating: 5 out of 5", "★★★★☆ 4/5", "8.6 / 10" near the top or the end of a review
    const scoreIn = (t) => {
      const m = (t.slice(0, 1500) + "\n" + t.slice(-600)).match(
        /(?:rating|score|verdict|stars?)\b\W{0,4}(?:is |of )?(\d{1,3}(?:\.\d{1,2})?)\s*(?:\/|out of)\s*(5|10|100)\b|\b(\d(?:\.\d)?)\s*(?:\/|out of)\s*(5|10)\s*stars?\b/i
      );
      return m ? `${m[1] || m[3]} out of ${m[2] || m[4]}` : "";
    };
    const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    await pool(list, MODEL_PARALLEL, async (s) => {
      if (/^(?:Album of the Year|RYM|Metacritic)$/.test(s.name) && !s.here) {
        return;
      } // averages: their numbers are read below, in code
      if (s.text.length < 120) {
        return;
      }
      const out = await askOnce(ask, s.text.slice(0, 6000), signal, true, 1100).catch((e) => {
        if (signal.aborted) {
          throw e;
        }
        return "";
      });
      for (const l of out.split("\n")) {
        const m = l.match(/^\W*(score|view|story)\W*:\W*(.{4,})$/i);
        if (
          !m ||
          /\b(?:not (?:mentioned|given|stated|provided|specified|available)|no (?:score|rating|information|mention)|doesn't (?:say|mention|give)|does not (?:say|mention|give)|none|n\/a)\b/i.test(
            m[2].slice(0, 90)
          )
        ) {
          continue;
        }
        const k = m[1].toLowerCase(),
          ok = m[2]
            .replace(/\*\*/g, "")
            .split(/(?<=[.!?][”"’)]?)\s+/)
            .filter((x) => !groundAnswer(x, { base: s.text, sources: [] }).unsupported.length)
            .join(" ")
            .trim();
        if (ok && !s[k]) {
          s[k] = cap1(ok);
        }
      }
      if (!s.here && s.name !== "Wikipedia") {
        s.score = scoreIn(s.whole) || s.score;
      }
    });
    const scores = dataBlock(page.text)
      .split("\n")
      .map((l) => l.match(/^((?:RYM|Pitchfork|Critic|User|Reader)[^:]*): (.+)$/))
      .filter((m) => m && /\d/.test(m[2]) && /rating|score/i.test(m[1]))
      .map(
        (m) =>
          `**${/^(?:critic|user)/i.test(m[1]) ? "Album of the Year " + (/^c/i.test(m[1]) ? "critics" : "users") : /^reader/i.test(m[1]) ? "Pitchfork readers" : m[1].replace(/ (?:rating|score)$/i, "")}** ${m[2]}`
      );
    for (const s of list.filter((x) => !x.here)) {
      const of = `${s.brief} ${s.name === "Metacritic" ? s.text.slice(0, 3000) : ""}`;
      if (s.name === "Album of the Year") {
        // (from the search result: this site is never opened in the background)
        const c = num(of, /critic score:?\s*(\d{1,3})\b/i),
          n = num(of, /critic score:?\s*\d{1,3}\D{0,20}?based on ([\d,]+)/i),
          u = num(of, /user score:?\s*(\d{1,3})\b/i);
        if (c) {
          scores.push(`**Album of the Year critics** ${c} out of 100${n ? ` (${n} reviews)` : ""} [${s.n}]`);
        }
        if (u) {
          scores.push(`**Album of the Year users** ${u} out of 100 [${s.n}]`);
        }
      } else if (s.name === "RYM") {
        const r = num(of, /\b([0-4]\.\d{1,2})\s*(?:out of|\/)\s*5/i);
        if (r) {
          scores.push(`**RYM** ${r} out of 5 [${s.n}]`);
        }
      } else if (s.name === "Metacritic") {
        const r = num(of, /metascore\D{0,24}(\d{2,3})\b/i);
        if (r) {
          scores.push(`**Metacritic** ${r} out of 100 [${s.n}]`);
        }
      } else if (s.score && s.name !== "Wikipedia" && /\d/.test(s.score) && s.score.length < 40) {
        scores.push(`**${s.name}** ${s.score.replace(/[.]$/, "")} [${s.n}]`);
      }
    }
    const tag = (s) => (s.n ? ` [${s.n}]` : ""),
      views = list.filter((s) => s.view && s.name !== "Wikipedia"),
      stories = list
        .filter(
          (s) =>
            s.story &&
            s.story !== s.view &&
            !(s.here && s.name !== "Pitchfork") &&
            !/\b\d+ (?:songs|tracks)\b/i.test(s.story) &&
            /\b(?:record(?:ed|ing)|wr(?:ote|itten|iting)|produc\w+|studio|inspir\w+|influenc\w+|concept|about|titled?|named|began|started|during|tour\w*|home|collaborat\w+|sampl\w+|listen\w+|draws?|drew|based)\b/i.test(
              s.story
            )
        )
        .sort((x, y) => (y.name === "Wikipedia") - (x.name === "Wikipedia"))
        .slice(0, 3);
    if (views.length + stories.length < 2) {
      return "";
    }
    return [
      `Here's what I found about **${a.album}**${a.artist ? ` by ${a.artist}` : ""}.`,
      scores.length && `**Scores**\n\n${scores.map((s) => "- " + s).join("\n")}`,
      views.length &&
        `**What ${views.some((s) => s.here && s.name === "RYM") ? "reviewers" : "critics"} say**\n\n${views.map((s) => `- **${s.name === "RYM" ? "RYM users" : s.name === "Album of the Year" ? "Critics on Album of the Year" : s.name}${s.here ? " (this page)" : ""}:** ${s.view}${tag(s)}`).join("\n")}`,
      stories.length &&
        `**The story behind it**\n\n${stories.map((s) => s.story + tag(s)).join(stories.length > 1 ? "\n\n" : " ")}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }

