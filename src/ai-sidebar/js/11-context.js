  // ---------- context building ----------
  // Reduce long text to its most informative lines/sentences with a cheap local TF ranking (no
  // LLM), so a long video/page is summarized in ONE model pass instead of many slow map-reduce
  // calls. Keeps original order (and any leading [mm:ss] timestamps) so "key moments" still work.
  // spread: give each stretch of the text its share first (a summary of a long video or article then covers all of it, instead of
  // whichever stretch uses the most frequent words)
  function condense(text, budget, spread = false) {
    if (text.length <= budget) {
      return text;
    }
    let units = text
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (units.length < 6) {
      units = (text.match(/[^.!?。！？]+[.!?。！？]+/g) || [text]).map((s) => s.trim()).filter(Boolean);
    }
    const stop = new Set(
      "the and for with that this from which who his her their has have had not but also than then into over after before are was were been its they you your".split(
        " "
      )
    );
    const words = (s) => (s.toLowerCase().match(/[\p{L}']{3,}/gu) || []).filter((w) => !stop.has(w));
    const freq = new Map();
    for (const u of units) {
      for (const w of words(u)) {
        freq.set(w, (freq.get(w) || 0) + 1);
      }
    }
    const scored = units
      .map((u, i) => {
        const ws = words(u);
        // chapter starts are always kept: they carry the exact timestamps "key moments" relies on
        if (/^\[[\d:]+\] \(Chapter: /.test(u)) {
          return { u, i, score: Infinity };
        }
        return { u, i, score: ws.reduce((a, w) => a + (freq.get(w) || 0), 0) / Math.sqrt(ws.length || 1) };
      })
      .sort((a, b) => b.score - a.score);
    const picked = [],
      taken = new Set();
    let used = 0;
    if (spread && units.length > 12) {
      const k = Math.max(4, Math.min(12, Math.round(budget / 400))),
        share = budget / k,
        per = new Array(k).fill(0);
      for (const s of scored) {
        const b = Math.min(k - 1, Math.floor((s.i * k) / units.length));
        if (per[b] + s.u.length + 1 > share) {
          continue;
        }
        picked.push(s);
        taken.add(s);
        per[b] += s.u.length + 1;
        used += s.u.length + 1;
      }
    }
    for (const s of scored) {
      if (taken.has(s) || used + s.u.length + 1 > budget) {
        continue;
      }
      picked.push(s);
      used += s.u.length + 1;
      if (used >= budget * 0.98) {
        break;
      }
    }
    picked.sort((a, b) => a.i - b.i);
    return picked.map((s) => s.u).join("\n");
  }

  // Shortens page text for a prompt without losing the "what's on screen" block at its head (the game board), which a
  // plain condense would drop because its lines share few words with the rest of the page. With a query, the passages that
  // matter for it are kept; otherwise the most informative lines.
  const PAGE_TEXT_SEP = "\n\n=== PAGE TEXT ===\n";
  // The page as the reader returns it: [the page's own data] [what's on screen] then "=== PAGE TEXT ===" and the text (the first two
  // only when there are any). A video is "Video title: …" (title, channel, length, chapters), a line saying the transcript follows, then it.
  const pageHeadEnd = (t) => (String(t || "").startsWith("=== ") ? String(t).indexOf(PAGE_TEXT_SEP) : -1);
  function screenOf(t) {
    t = String(t || "");
    const e = pageHeadEnd(t),
      s = t.indexOf("=== WHAT'S ON SCREEN");
    return s >= 0 && e > s ? t.slice(s, e) : "";
  }
  const dataKinds = (t) =>
    ((String(t || "").match(/^=== THE PAGE'S OWN DATA \(exact facts the site provides: ([^)]*)\) ===/) || [])[1] || "")
      .split(", ")
      .filter(Boolean);
  function fitPage(text, size, query) {
    text = String(text || "");
    if (text.length <= size) {
      return text;
    }
    // without a question to focus on (a summary, key moments), the text is shortened evenly, so it still covers the start, the middle and the end
    const shorten = (t, n) =>
      n < 200 ? t.slice(0, Math.max(0, n)) : query ? focusText(t, query, n) : isListPage(t) ? fromTheTop(t, n) : condense(t, n, true);
    // what comes before the text proper always stays: the page's data and what's on screen, or a video's title, length and chapters
    // (shortening a long transcript used to drop them like any other line)
    let i = pageHeadEnd(text),
      sep = PAGE_TEXT_SEP,
      tail = "";
    const video = text.startsWith("Video title:");
    if (video) {
      const m = text.indexOf("\n\nThis is the spoken transcript"),
        e = m > 0 ? text.indexOf(":\n", m) : -1;
      if (e > 0) {
        tail = text.slice(m, e + 2);
        i = m;
        sep = "";
      }
    }
    if (i < 0) {
      return shorten(text, size);
    }
    let head = text.slice(0, i);
    // on a game what's on screen is the page; anywhere else it's a few settings (a filter that's on, a box that's filled in), and the text
    // needs the room more
    const scr = video ? -1 : head.indexOf("=== WHAT'S ON SCREEN");
    if (scr >= 0 && head.length - scr > 500 && !boardish(head.slice(scr))) {
      const cut = head.lastIndexOf("\n", scr + 500);
      head = head.slice(0, cut > scr ? cut : scr + 500);
    }
    const room = Math.floor(size * (video ? 0.35 : 0.5)) - tail.length;
    if (head.length > room) {
      head = head.slice(0, head.lastIndexOf("\n", room) > 0 ? head.lastIndexOf("\n", room) : Math.max(0, room));
    }
    const rest = text.slice(i + (video ? tail.length : sep.length));
    return head + sep + tail + shorten(rest, size - head.length - sep.length - tail.length);
  }

  // ---------- helpers shared by the markdown renderer ----------
  const tsToSeconds = (ts) => {
    const p = ts.split(":").map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + (p[1] || 0);
  };
  const TS_RE = /\[?\b(\d{1,2}:\d{2}(?::\d{2})?)\b\]?/g;
  // open a URL from an answer in a new tab (model output is untrusted → web principal)
  function openLink(url) {
    if (!/^https?:\/\//i.test(String(url || ""))) {
      return;
    } // only normal web addresses, whatever an answer or source contains
    try {
      openWebLinkIn(url, "tab", { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
      return;
    } catch (e) {}
    try {
      gBrowser.selectedTab = gBrowser.addTab(url, {
        triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}),
      });
    } catch (e) {}
  }
  function seekVideo(browser, seconds) {
    if (!browser) {
      return;
    }
    try {
      const tab = gBrowser.getTabForBrowser(browser);
      if (tab) {
        gBrowser.selectedTab = tab;
      }
    } catch (e) {}
    const code = `(() => { try { const v = content.document.querySelector("video.html5-main-video, video"); if (v) { v.currentTime = ${Number(seconds) || 0}; if (v.paused) v.play(); } } catch (e) {} })()`;
    try {
      browser.messageManager.loadFrameScript(
        "data:application/javascript;charset=utf-8," + encodeURIComponent(code),
        false
      );
    } catch (e) {}
  }

  // The small model tends to give a topic the start time of the PREVIOUS chapter, because hosts
  // introduce the next topic at the end of the current one. When the video has real chapters, match
  // each bullet to the chapter it's about (by the chapter title's words) and swap in that
  // chapter's exact start time. Words shared by many titles ("hypothesis") count for less.
  function snapToChapters(text, chapters) {
    if (!chapters || chapters.length < 2) {
      return text;
    }
    const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [];
    const titleWords = chapters.map((c) => [...new Set(words(c[1]))]);
    const df = new Map();
    for (const ws of titleWords) {
      for (const w of ws) {
        df.set(w, (df.get(w) || 0) + 1);
      }
    }
    const LEAD = /^(\s*(?:[-*•]|\d+[.)])?\s*(?:\*\*)?\[?)(\d{1,2}:\d{2}(?::\d{2})?)(\]?)/;
    return text
      .split("\n")
      .map((ln) => {
        const m = ln.match(LEAD);
        if (!m) {
          return ln;
        }
        const body = ln.slice(m[0].length).toLowerCase();
        const orig = tsToSeconds(m[2]) * 1000;
        let best = -1,
          bestScore = 0;
        chapters.forEach((c, i) => {
          let s = 0;
          for (const w of titleWords[i]) {
            if (body.includes(w)) {
              s += 1 / df.get(w);
            }
          }
          if (
            s > bestScore ||
            (s === bestScore && s > 0 && Math.abs(c[0] - orig) < Math.abs(chapters[best][0] - orig))
          ) {
            best = i;
            bestScore = s;
          }
        });
        if (best < 0 || bestScore < 0.5) {
          return ln;
        } // no confident match — leave the model's stamp
        return m[1] + ytTime(chapters[best][0]) + m[3] + ln.slice(m[0].length);
      })
      .join("\n");
  }

  // The local model likes to invent [mm:ss] stamps past the end of the video. Scrub the answer
  // before it's shown: if the user wanted timestamps, drop any line that cites a time beyond the
  // video length (hallucinated); if they didn't, strip stamps out of the prose entirely.
  function scrubStamps(text, maxSeconds, wantTs) {
    const TOK = /\[?\b(\d{1,2}:\d{2}(?::\d{2})?)\b\]?/g;
    if (!wantTs) {
      return text
        .split("\n")
        .map((ln) =>
          ln
            .replace(TOK, "")
            .replace(/\s{2,}/g, " ")
            .replace(/\s+([.,;:])/g, "$1")
            .trim()
        )
        .join("\n");
    }
    if (!maxSeconds) {
      return text;
    }
    const limit = maxSeconds + 3; // small tolerance for rounding
    return text
      .split("\n")
      .filter((ln) => {
        TOK.lastIndex = 0;
        let m;
        while ((m = TOK.exec(ln))) {
          if (tsToSeconds(m[1]) > limit) {
            return false;
          }
        }
        return true;
      })
      .join("\n");
  }

