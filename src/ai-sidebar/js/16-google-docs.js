  // ----- Google Docs, Sheets and Slides -----
  // They draw their text as a picture, so there's nothing to read on the page. The document itself is fetched the way File > Download
  // does it, with your signed-in session: a Doc as text with its headings, a Sheet as its open tab's rows, Slides as their text.
  async function readGoogleDoc(url, signal) {
    const m = String(url).match(GDOC);
    if (!m) {
      return { ok: false, status: 0 };
    }
    const base = m[0],
      kind = m[1].toLowerCase(),
      gid = (String(url).match(/[#&?]gid=(\d+)/) || [])[1] || "0";
    const tries =
      kind === "document"
        ? ["/export?format=md", "/export?format=txt"]
        : kind === "spreadsheets"
          ? [`/export?format=csv&gid=${gid}`]
          : ["/export/txt"];
    const c = new AbortController(),
      timer = setTimeout(() => c.abort(), 15000),
      onAbort = () => c.abort();
    signal?.addEventListener("abort", onAbort);
    try {
      for (const t of tries) {
        const res = await fetch(base + t, { credentials: "include", redirect: "follow", signal: c.signal });
        const type = res.headers.get("content-type") || "";
        if (!res.ok || /text\/html/i.test(type)) {
          continue;
        } // no access, downloads turned off, or a sign-in page
        let text = (await res.text()).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
        if (kind === "spreadsheets") {
          text = csvRows(text)
            .map((r) => r.join(" | "))
            .join("\n");
        } else {
          text = text
            .replace(/^\[image\d+\]: <data:[^>]*>$/gm, "")
            .replace(/!\[\]\[image\d+\]/g, "")
            .replace(/\\([-.#*_()[\]!+>~])/g, "$1")
            .replace(/\n{3,}/g, "\n\n");
        }
        if (text.trim()) {
          return { ok: true, title: "", desc: "", text: text.trim().slice(0, PAGE_MAX), gdoc: kind };
        }
      }
      return { ok: false, status: 0 };
    } catch (e) {
      if (signal?.aborted) {
        throw e;
      }
      return { ok: false, status: 0 };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  function csvRows(s) {
    const rows = [];
    let row = [],
      cell = "",
      q = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (q) {
        if (ch === '"') {
          if (s[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            q = false;
          }
        } else {
          cell += ch === "\n" ? " " : ch;
        }
      } else if (ch === '"') {
        q = true;
      } else if (ch === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\n") {
        row.push(cell.trim());
        if (row.some(Boolean)) {
          rows.push(row);
        }
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
    row.push(cell.trim());
    if (row.some(Boolean)) {
      rows.push(row);
    }
    // empty columns at the end of a sheet say nothing
    const w = Math.max(0, ...rows.map((r) => r.reduce((a, c, i) => (c ? i + 1 : a), 0)));
    return rows.map((r) => Array.from({ length: w }, (_, i) => r[i] || ""));
  }
  // A pull request's changes aren't on its main page: they're added from its .diff, without lock files and other generated text.
  async function readPullDiff(url) {
    const m = String(url).match(GH);
    if (!m || m[3] !== "pull" || !/^\d+$/.test(m[4] || "")) {
      return "";
    }
    try {
      const res = await fetch(`https://github.com/${m[1]}/${m[2]}/pull/${m[4]}.diff`, {
        credentials: "include",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok || /text\/html/i.test(res.headers.get("content-type") || "")) {
        return "";
      }
      const files = (await res.text()).split(/^(?=diff --git )/m).filter((f) => f.startsWith("diff --git "));
      const name = (f) => (f.match(/^diff --git a\/(\S+)/) || [])[1] || "file";
      const dull =
        /(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock|composer\.lock|Gemfile\.lock|go\.sum)$|\.(?:min\.(?:js|css)|map|snap|svg|png|lock)$|(?:^|\/)(?:dist|vendor|node_modules)\//;
      const n = (f, c) => (f.match(new RegExp("^\\" + c + "(?!\\" + c + "\\" + c + ")", "gm")) || []).length;
      const list = files.map(
        (f) => `${name(f)} (+${n(f, "+")} −${n(f, "-")})${dull.test(name(f)) ? " [generated, left out below]" : ""}`
      );
      const body = files
        .filter((f) => !dull.test(name(f)))
        .map(
          (f) =>
            `File: ${name(f)}\n` +
            f.replace(
              /^(?:diff --git|index|---|\+\+\+|new file mode|deleted file mode|similarity index|rename (?:from|to)).*\n?/gm,
              ""
            )
        )
        .join("\n");
      return files.length
        ? `\n\n## Files changed (${files.length})\n${list.slice(0, 60).join("\n")}\n\n## The changes (lines starting + were added, - removed)\n${body.slice(0, 90000)}`
        : "";
    } catch {
      return "";
    }
  }
  async function fetchReadable(url, signal, opts = {}) {
    const key = normUrl(url) + "|" + (opts.credentials || "omit");
    const hit = pageMemo.get(key);
    if (hit) {
      return hit;
    }
    const res = await fetchReadableRaw(url, signal, opts);
    if (res?.ok && res.text) {
      pageMemo.set(key, res);
    }
    return res;
  }
  async function fetchReadableRaw(url, signal, { ms = 8500, credentials = "omit" } = {}) {
    if (OPEN_TAB_ONLY.test(url)) {
      return { ok: false, status: 0, blocked: true };
    }
    if (isNotionPage(url)) {
      const n = await readNotion(url, signal);
      if (n.ok) {
        return n;
      }
    } // otherwise its empty shell, as before
    if (GDOC.test(url)) {
      const g = await readGoogleDoc(url, signal);
      if (g.ok) {
        return g;
      }
    }
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), ms);
    const onAbort = () => c.abort();
    signal?.addEventListener("abort", onAbort);
    try {
      const res = await fetch(url, {
        credentials,
        redirect: "follow",
        signal: c.signal,
        headers: { Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,text/plain;q=0.8,*/*;q=0.5" },
      });
      if (!res.ok) {
        return { ok: false, status: res.status };
      }
      const ctype = res.headers?.get?.("content-type") || "";
      if (/pdf/i.test(ctype) || /\.pdf(?:$|[?#])/i.test(url)) {
        const text = await pdfText(await res.arrayBuffer());
        return text ? { ok: true, title: "", desc: "", text } : { ok: false, status: 0 };
      }
      if (ctype && !/html|xml|text\/plain|json/i.test(ctype)) {
        return { ok: false, status: 0 };
      }
      const body = await res.text();
      if (/json|text\/plain/i.test(ctype)) {
        return { ok: true, title: "", desc: "", text: body.slice(0, 60000) };
      }
      noteIconLink(url, res.url, body);
      return { ok: true, ...readableFromHtml(body) };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  // the passages of a long text that matter for a request (plus its opening), in their original order
  // Words used for matching a question to passages: like ltokens, but short numbers count too (\"Laptop 13\", \"iPhone 16\")
  const ftokens = (s) =>
    (
      String(s || "")
        .toLowerCase()
        .match(/[\p{L}\p{N}]{3,}|\b\d{1,2}\b/gu) || []
    ).filter((w) => !LSTOP.has(w));
  const MONTH_WORD =
    /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
  // lines of the page, with very long paragraphs cut into sentence groups so the answer in the middle of one is not lost
  function splitUnits(text, maxLen = 450) {
    const out = [];
    for (const raw of String(text).split("\n")) {
      const line = raw.trim();
      if (!line) {
        continue;
      }
      if (line.length <= maxLen + 100) {
        out.push(line);
        continue;
      }
      let cur = "";
      for (const sent of line.split(/(?<=[.!?。！？])\s+/)) {
        if (cur && cur.length + sent.length + 1 > maxLen) {
          out.push(cur);
          cur = "";
        }
        if (sent.length > maxLen) {
          for (let i = 0; i < sent.length; i += maxLen) {
            out.push(sent.slice(i, i + maxLen));
          }
          continue;
        }
        cur += (cur ? " " : "") + sent;
      }
      if (cur) {
        out.push(cur);
      }
    }
    return out;
  }
  // BM25 relevance of each passage to the question: rare words count for more than common ones, words that sit together as in the
  // question count extra, and when the question asks "how much" or "when" a passage that holds a figure or a date ranks higher.
  function bm25Scores(docs, qtokens, query) {
    const N = docs.length;
    if (!N || !qtokens.length) {
      return docs.map(() => 0);
    }
    const said = qtokens; // as asked, for words that sit together
    qtokens = [...new Set(qtokens.map(wordStem))];
    const toks = docs.map((d) => ftokens(d).map(wordStem));
    const df = new Map(qtokens.map((w) => [w, 0]));
    for (const t of toks) {
      const set = new Set(t);
      for (const w of qtokens) {
        if (set.has(w)) {
          df.set(w, df.get(w) + 1);
        }
      }
    }
    const avg = toks.reduce((a, t) => a + t.length, 0) / N || 1;
    const wantsNum =
      /\b(?:how (?:much|many)|price|prices|cost|costs|worth|fee|fees|rate|percent|percentage|number of|population|size|salary|revenue|score)\b|[$€£]/i.test(
        query
      );
    const wantsDate =
      /\b(?:when|what (?:year|day|date)|release[sd]?|launch(?:ed)?|date|deadline|founded|born|died|announced|schedule)\b/i.test(
        query
      );
    return toks.map((t, i) => {
      const tf = new Map();
      for (const w of t) {
        tf.set(w, (tf.get(w) || 0) + 1);
      }
      let sc = 0;
      for (const w of qtokens) {
        const f = tf.get(w);
        if (!f) {
          continue;
        }
        const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
        sc += (idf * f * 2.2) / (f + 1.2 * (0.4 + (0.6 * t.length) / avg));
      }
      if (sc > 0) {
        const low = docs[i].toLowerCase();
        for (let k = 0; k < said.length - 1; k++) {
          if (low.includes(said[k] + " " + said[k + 1])) {
            sc += 1.2;
          }
        }
        if (wantsNum && /[$€£]\s?\d|\d[\d,.]*\s?(?:%|percent|million|billion|usd|eur|gbp)|\b\d{2,}\b/i.test(docs[i])) {
          sc *= 1.35;
        }
        if (wantsDate && (MONTH_WORD.test(docs[i]) || /\b(?:19|20)\d\d\b/.test(docs[i]))) {
          sc *= 1.35;
        }
      }
      return sc;
    });
  }
  function focusText(text, query, cap) {
    if (text.length <= cap) {
      return text;
    }
    const q = [...new Set(ftokens(query))];
    if (!q.length) {
      return isListPage(text) ? fromTheTop(text, cap) : condense(text, cap);
    }
    const units = splitUnits(text);
    const sc = passageScores(units, query);
    if (!sc.some((v, i) => v > 0 && i !== 0)) {
      return isListPage(text) ? fromTheTop(text, cap) : condense(text, cap);
    }
    // the heading each passage sits under
    const under = [];
    let h = -1;
    units.forEach((u, i) => {
      if (IS_HEADING.test(u)) {
        h = i;
      }
      under[i] = h;
    });
    const best = Math.max(...sc);
    const order = sc
      .map((v, i) => ({ i, v: i === 0 ? v + 0.5 : v }))
      .filter((x) => x.v > 0 && !IS_HEADING.test(units[x.i]))
      .sort((a, b) => b.v - a.v);
    const chosen = new Set();
    let used = 0;
    const take = (i) => {
      if (i < 0 || i >= units.length || chosen.has(i)) {
        return true;
      }
      const top = under[i] >= 0 && !chosen.has(under[i]) ? under[i] : -1,
        len = units[i].length + 1 + (top >= 0 && top !== i ? units[top].length + 1 : 0);
      if (used + len > cap) {
        return false;
      }
      if (top >= 0) {
        chosen.add(top);
      } // with its heading, so it's clear what it's about
      chosen.add(i);
      used += len;
      return true;
    };
    // the passages that really match first; then what's around the best of them; and only then, if there's still room, the weak matches
    // (a page's scattered one-word matches used to crowd out the paragraph after the answer)
    const strong = order.filter((x) => x.v >= best * 0.3),
      weak = order.filter((x) => x.v < best * 0.3);
    for (const x of strong) {
      if (x.i > 0 && units[x.i - 1].length < 90 && !IS_HEADING.test(units[x.i - 1]) && !isCard(units[x.i])) {
        take(x.i - 1);
      } // a short line just before is often its heading
      take(x.i);
    }
    for (const x of strong.slice(0, 6)) {
      take(x.i + 1);
      take(x.i - 1);
    }
    for (const x of strong.slice(0, 3)) {
      take(x.i + 2);
    }
    for (const x of weak) {
      if (units[x.i].length > 40) {
        take(x.i);
      }
    }
    const out = [];
    let prev = -2;
    for (const i of [...chosen].sort((a, b) => a - b)) {
      if (prev >= 0 && i > prev + 1 && !IS_HEADING.test(units[i])) {
        out.push("…");
      }
      out.push(units[i]);
      prev = i;
    }
    return out.join("\n");
  }
  // Opens the chosen links in parallel and keeps what matters for the request. A page that is slow or refuses is marked
  // as failed instead of ending the whole answer. On the small on-device model each page is first distilled into notes
  // (its window cannot hold a page), rather than being cut off after a few hundred characters.
  async function readLinkPages(picks, signal, o) {
    const results = picks.map((l) => ({ title: l.title, url: l.url, snippet: l.ctx || "" }));
    await Promise.all(
      results.map(async (r, i) => {
        const chip = o.chips?.[i];
        try {
          const pg = await fetchReadable(r.url, signal);
          if (!pg.ok || !pg.text) {
            throw new Error("unreadable");
          }
          if (pg.title && (!r.title || r.title === hostOf(r.url) || r.title.length < 12)) {
            r.title = pg.title.slice(0, 120);
          }
          r.full = pg.text;
          r.desc = pg.desc;
          r.date = pg.date || "";
          if (pg.links?.length) {
            r.links = pg.links;
          } // a Notion page's subpages and linked pages, to go on from
          chip?.done();
        } catch (e) {
          if (signal?.aborted) {
            throw e;
          } // only the user stopping ends the answer, never one slow page
          r.failed = true;
          chip?.fail();
        }
      })
    );
    const noting = results.filter((r) => r.full && o.notes && r.full.length > o.cap);
    if (noting.length) {
      o.step?.set(
        noting.length === 1 ? `Taking notes on ${hostOf(noting[0].url)}` : `Taking notes on ${noting.length} pages`
      );
    }
    await pool(results, MODEL_PARALLEL, async (r) => {
      if (!r.full) {
        return;
      }
      if (o.notes && r.full.length > o.cap) {
        try {
          const words = o.many ? Math.max(30, Math.min(80, Math.round(o.cap / 6.5))) : 80;
          const out = (
            await askOnce(
              NOTES_SYSTEM,
              `Request: ${String(o.query).slice(0, 300)}\n(Keep these notes under ${words} words.)\n\nExcerpt from “${r.title}” (${hostOf(r.url)}):\n${focusText(r.full, o.query, 3800)}`,
              signal,
              true
            )
          ).trim();
          if (out && !/^NONE\b/i.test(out)) {
            r.text = out.replace(/\s+/g, " ").slice(0, o.many ? o.cap : Math.max(o.cap, 560));
          }
        } catch (e) {
          if (signal?.aborted) {
            throw e;
          }
        }
      }
      if (!r.text) {
        r.text = ((r.desc ? r.desc + "\n" : "") + focusText(r.full, o.query, o.cap)).slice(
          0,
          o.cap + (r.desc || "").length
        );
      }
      r.evidence = focusText(r.full, o.query, 3800);
      delete r.full;
    });
    return results;
  }
  const webBlock = (q, results, cap, linked, noPage) =>
    (linked
      ? `=== PAGES OPENED FROM LINKS (${q}) ===\n`
      : `=== WEB SEARCH RESULTS for "${q}" (today is ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}) ===\n`) +
    results
      .map(
        (r, i) =>
          `[${i + 1}] ${r.title}\n${r.url}\n` +
          (r.date && fmtDay(r.date) ? `Published: ${fmtDay(r.date)}\n` : "") +
          (r.snippetOnly ? "(Only the search result's summary: the page itself couldn't be opened.)\n" : "") +
          (r.failed
            ? `(This page could not be opened. All that is known is the text around the link on the source page: ${(r.snippet || "none").slice(0, 200)})`
            : (r.text || r.snippet || "").slice(0, cap))
      )
      .join("\n\n") +
    (noPage
      ? "\n\nCite these results inline as [1], [2] right after what they support. Copy numbers, names and dates exactly as written. " +
        "If they disagree, go with the most recent and say when it's from. If they only give a related date (a beta, a rumour), say so. " +
        "If they don't answer the question but the answer is common knowledge you're certain of, give it without a citation; otherwise say in a sentence what you couldn't find."
      : "\n\nUse these results for facts beyond the page. Cite sources inline as [1], [2] right after the claims they support, and never cite a source that isn't listed. Copy numbers, names and dates exactly as written. " +
    "If the sources disagree, say so and say which source says what; for anything latest or current, go with the most recent date and mention when it was published. " +
    "When asked when something will happen (a release, a launch, an update shipping) and the sources only give a related date (a beta, an announcement, a rumour), say what that date is and say plainly that the actual date isn't given. " +
    "If a page could not be opened, say so instead of guessing what it contains. " +
        "If these results don't actually answer the question, say what is missing and suggest a more specific follow-up instead of guessing.");
