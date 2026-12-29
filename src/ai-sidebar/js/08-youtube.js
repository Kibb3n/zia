  // ---------- YouTube transcript ----------
  // On a video page the DOM text is just chrome/comments, so we read the captions instead.
  const ytId = (url) => {
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^(www|m|music)\./, "");
      if (host === "youtu.be") {
        return (u.pathname.slice(1).match(/^[\w-]{11}/) || [])[0] || null;
      }
      if (host !== "youtube.com") {
        return null;
      }
      if (u.pathname === "/watch") {
        return u.searchParams.get("v");
      }
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
      return m ? m[1] : null;
    } catch {
      return null;
    }
  };

  const ytTime = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600),
      m = Math.floor((s % 3600) / 60);
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s % 60).padStart(2, "0");
  };

  // Runs INSIDE the YouTube tab. Caption files are now bot-gated (pot token) and the get_transcript
  // API returns 400, but YouTube's own "Show transcript" panel still works because the page mints a
  // valid token itself. So we open that panel and read the rendered segments straight from the DOM.
  function extractYouTubeTranscript() {
    const send = (d) => sendAsyncMessage("zia-ai:text", d);
    const win = content.wrappedJSObject; // the page's real window/DOM — bypasses the Xray
    const pdoc = win.document; //   wrapper that hides custom-element contents
    const sleep = (ms) => new Promise((r) => content.setTimeout(r, ms));
    const toArr = (nl) => {
      const a = [];
      if (nl) {
        for (let i = 0; i < nl.length; i++) {
          a.push(nl[i]);
        }
      }
      return a;
    };
    const toMs = (txt) => {
      const p = (txt || "").trim().split(":").map(Number);
      if (!p.length || p.some((n) => isNaN(n))) {
        return 0;
      }
      const s = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + (p[1] || 0);
      return s * 1000;
    };
    let hostCount = 0;
    let panelPeek = "";
    const readSegs = () => {
      let hosts = toArr(pdoc.querySelectorAll("ytd-transcript-segment-renderer, yt-transcript-segment-renderer"));
      if (!hosts.length) {
        hosts = toArr(pdoc.querySelectorAll("[class*='transcript-segment-renderer'], [class*='transcript-segment']"));
      }
      hostCount = hosts.length;
      // chapter headers render as separate elements between segments; map each to the segment after it
      const heads = toArr(
        pdoc.querySelectorAll("ytd-transcript-section-header-renderer, [class*='transcript-section-header']")
      );
      const headFor = new Map();
      for (const hd of heads) {
        const title = (hd.innerText || hd.textContent || "").replace(/\s+/g, " ").trim();
        if (!title) {
          continue;
        }
        const next = hosts.find((s) => hd.compareDocumentPosition(s) & 4); // first segment after the header
        if (next && !headFor.has(next)) {
          headFor.set(next, title.slice(0, 120));
        }
      }
      const out = [];
      for (const n of hosts) {
        const tsEl = n.querySelector(".segment-timestamp, [class*='timestamp']");
        const txEl = n.querySelector(".segment-text, [class*='segment-text']");
        let ts = ((tsEl && tsEl.textContent) || "").trim();
        let raw = ((txEl && txEl.textContent) || "").replace(/\s+/g, " ").trim();
        if (!raw) {
          // class names may have changed — fall back to the whole row and split off the timestamp
          raw = (n.innerText || n.textContent || "").replace(/\s+/g, " ").trim();
          const m = raw.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+([\s\S]+)$/);
          if (m) {
            ts = ts || m[1];
            raw = m[2];
          }
        }
        raw = raw.trim();
        if (raw) {
          out.push(headFor.has(n) ? [toMs(ts), raw, headFor.get(n)] : [toMs(ts), raw]);
        }
      }
      return out;
    };
    // DOM-tag-agnostic fallback: read the opened transcript panel's text and parse every line that
    // starts with an mm:ss timestamp. Survives YouTube renaming its segment elements.
    // Parse a transcript panel's visible text into [ms, text, chapter?] rows. Handles both layouts:
    // timestamp and text on one line ("0:04 hello"), AND timestamp on its own line with the text
    // following it. Chapter headings ("Intro", "Topic 2") also appear in the panel as lines with no
    // timestamp, sitting just BEFORE the chapter's first line. Each row takes exactly one text line;
    // any extra non-timestamp lines are held and given to the NEXT timestamp as its chapter. Gluing
    // them onto the previous row put every chapter under the previous chapter's timestamp.
    const DUR_RE = /^(\d+\s*(hours?|minutes?|seconds?|hodin[ay]?|minut[ay]?|sekund[ay]?)[,\s]*)+$/i; // a11y "4 seconds"
    const parsePanelText = (txt) => {
      const rows = [];
      let cur = null,
        pending = [];
      for (const raw of txt.split("\n")) {
        const line = raw.trim();
        if (!line || DUR_RE.test(line)) {
          continue;
        }
        const m = line.match(/^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*(.*)$/);
        if (m) {
          if (cur) {
            rows.push(cur);
          }
          cur = [toMs(m[1]), m[2].trim()];
          if (pending.length) {
            cur[2] = pending.join(" ").slice(0, 120);
            pending = [];
          }
        } else if (cur && !cur[1]) {
          cur[1] = line;
        } // the text line right after its timestamp
        else if (cur) {
          pending.push(line);
        } // extra line → heading of the next chapter
      }
      if (cur) {
        if (pending.length) {
          cur[1] = (cur[1] + " " + pending.join(" ")).trim();
        }
        rows.push(cur);
      }
      return rows.filter((r) => r[1]); // drop stray timestamps that never got any text
    };
    const readFromPanel = () => {
      const specific = pdoc.querySelector(
        'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]'
      );
      const list = specific ? [specific] : [];
      for (const el of toArr(
        pdoc.querySelectorAll(
          'ytd-engagement-panel-section-list-renderer,[class*="engagement-panel"],[class*="transcript"]'
        )
      )) {
        if (el !== specific) {
          list.push(el);
        }
      }
      let best = [];
      for (const p of list) {
        const txt = (p.innerText || p.textContent || "").trim();
        if (!txt || !/\d{1,2}:\d{2}/.test(txt)) {
          continue;
        }
        const rows = parsePanelText(txt);
        if (!panelPeek && rows.length) {
          panelPeek = txt.slice(0, 300);
        }
        if (p === specific && rows.length >= 3) {
          return rows;
        } // the real transcript panel wins outright
        if (rows.length > best.length) {
          best = rows;
        }
      }
      return best.length >= 3 ? best : [];
    };
    // find the "Show transcript" button WITHOUT relying on English text — prefer the structural
    // location (description's transcript section), then fall back to a language-independent scan
    // of button/link/menu labels (covers the ⋯ actions-menu item on newer layouts)
    const WORDS = [
      "transcript",
      "přepis",
      "prepis",
      "transkript",
      "stenogram",
      "transcripción",
      "transcription",
      "trascrizione",
      "transkription",
      "文字起こし",
      "トランスクリプト",
      "字幕",
      "자막",
      "트랜스크립트",
      "расшифровка",
      "стенограма",
    ];
    const hasWord = (el) => {
      const t = (
        ((el.getAttribute && el.getAttribute("aria-label")) || "") +
        " " +
        (el.textContent || "")
      ).toLowerCase();
      return WORDS.some((w) => t.includes(w));
    };
    const findBtn = () => {
      for (const s of [
        "ytd-video-description-transcript-section-renderer button",
        "ytd-video-description-transcript-section-renderer ytd-button-renderer",
        "[class*='transcript-section'] button",
        'button[aria-label*="transcript" i]',
        'button[aria-label*="přepis" i]',
      ]) {
        const b = pdoc.querySelector(s);
        if (b) {
          return b;
        }
      }
      for (const el of toArr(
        pdoc.querySelectorAll(
          "button, tp-yt-paper-button, yt-button-shape button, ytd-button-renderer, a, ytd-menu-service-item-renderer, tp-yt-paper-item, yt-list-item-view-model"
        )
      )) {
        if (hasWord(el)) {
          return el;
        }
      }
      return null;
    };
    // open the ⋯ "More actions" menu (next to Like/Share) so its "Show transcript" item renders
    const openMoreMenu = () => {
      for (const s of [
        'ytd-watch-metadata #actions ytd-menu-renderer button[aria-label*="More actions" i]',
        'button[aria-label*="More actions" i]',
        'button[aria-label*="Další akce" i]',
        'button[aria-label*="その他の操作" i]',
        'button[aria-label*="더보기" i]',
        "ytd-watch-metadata ytd-menu-renderer yt-icon-button",
        "#actions ytd-menu-renderer #button",
      ]) {
        const mb = pdoc.querySelector(s);
        if (mb) {
          try {
            (mb.tagName === "BUTTON" ? mb : (mb.querySelector && mb.querySelector("button")) || mb).click();
          } catch (e) {}
          return true;
        }
      }
      return false;
    };

    // The video's real chapter list as [[ms, title], …] — the authoritative start time of every topic.
    // Source 1: YouTube's chapter cards (ytd-macro-markers-list-item-renderer: title + time).
    // Source 2: "0:00 Intro" style lines in the description, which is where chapters come from.
    const readChapters = () => {
      const valid = (list) => {
        const seen = new Set(),
          out = [];
        for (const c of list) {
          if (c[1] && !seen.has(c[0])) {
            seen.add(c[0]);
            out.push(c);
          }
        }
        out.sort((a, b) => a[0] - b[0]);
        return out.length >= 2 ? out : [];
      };
      try {
        const cards = toArr(pdoc.querySelectorAll("ytd-macro-markers-list-item-renderer"))
          .map((n) => {
            const tEl = n.querySelector("#time"),
              hEl = n.querySelector("h4, #title, #details");
            const ts = ((tEl && (tEl.textContent || "")) || "").trim();
            const title = ((hEl && (hEl.textContent || "")) || "").replace(/\s+/g, " ").trim();
            return /^\d{1,2}:\d{2}(:\d{2})?$/.test(ts) ? [toMs(ts), title.slice(0, 120)] : null;
          })
          .filter(Boolean);
        const fromCards = valid(cards);
        if (fromCards.length) {
          return fromCards;
        }
      } catch (e) {}
      try {
        const d = pdoc.querySelector(
          "ytd-watch-metadata #description-inline-expander, #description-inline-expander, ytd-text-inline-expander, #description"
        );
        const txt = (d && d.textContent) || "";
        const lines = [];
        for (const raw of txt.split("\n")) {
          const m = raw.trim().match(/^[([]?(\d{1,2}:\d{2}(?::\d{2})?)[)\]]?\s*[-–—:|.]?\s*(.{2,})$/);
          if (m) {
            lines.push([toMs(m[1]), m[2].replace(/\s+/g, " ").trim().slice(0, 120)]);
          }
        }
        const fromDesc = valid(lines);
        if (fromDesc.length && fromDesc[0][0] === 0) {
          return fromDesc;
        } // real chapter lists start at 0:00
      } catch (e) {}
      return [];
    };

    (async () => {
      const info = {
        youtube: true,
        url: pdoc.location.href,
        title: (pdoc.title || "").replace(/\s*[-–—]\s*YouTube\s*$/, ""),
      };
      try {
        try {
          const vd = (win.ytInitialPlayerResponse || {}).videoDetails || {};
          if (vd.title) {
            info.title = vd.title;
          }
          info.author = vd.author || "";
          info.seconds = +vd.lengthSeconds || 0;
        } catch (e) {}

        let segs = readSegs();
        if (!segs.length) {
          segs = readFromPanel();
        }
        if (!segs.length) {
          // expand the description so its transcript section renders (scope to the description's own
          // "…more"/"…více" expander so we don't accidentally hit a comment's expander)
          for (const sel of [
            "ytd-watch-metadata #expand",
            "#description #expand",
            "#description-inline-expander #expand",
            "ytd-text-inline-expander #expand",
            "tp-yt-paper-button#expand",
          ]) {
            const ex = pdoc.querySelector(sel);
            if (ex) {
              try {
                ex.click();
              } catch (e) {}
              info.expanded = true;
              break;
            }
          }
          // wait for the transcript button to render, then click the actual <button> inside it
          let btn = null;
          for (let i = 0; i < 20 && !btn; i++) {
            btn = findBtn();
            if (!btn) {
              await sleep(250);
            }
          }
          // newer layouts hide "Show transcript" behind the ⋯ actions menu instead of the description
          if (!btn) {
            info.triedMenu = openMoreMenu();
            for (let i = 0; i < 16 && !btn; i++) {
              await sleep(200);
              btn = findBtn();
            }
          }
          info.foundButton = !!btn;
          if (btn) {
            const clickIt = () => {
              const c = btn.tagName === "BUTTON" ? btn : (btn.querySelector && btn.querySelector("button")) || btn;
              try {
                c.click();
              } catch (e) {}
            };
            clickIt();
            // read via the segment elements first, then the panel's raw text; keep polling until the
            // transcript stops growing, so we capture the whole thing (not a half-rendered first chunk)
            let stable = 0,
              reclicked = false;
            for (let i = 0; i < 52; i++) {
              await sleep(250);
              let r = readSegs();
              if (!r.length) {
                r = readFromPanel();
                if (r.length) {
                  info.viaPanel = true;
                }
              }
              if (r.length > segs.length) {
                segs = r;
                stable = 0;
              } else if (segs.length && ++stable >= 3) {
                break;
              } // held steady ~0.75s → fully loaded
              // if, after ~2s, nothing opened at all, the first click likely didn't register — retry
              // once (but only when no transcript panel has appeared, so we never toggle an open one shut)
              if (!segs.length && !reclicked && i === 8) {
                const op = pdoc.querySelector(
                  'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]'
                );
                const hasRows = op && /\d{1,2}:\d{2}/.test(op.innerText || op.textContent || "");
                if (!hasRows) {
                  reclicked = true;
                  btn = findBtn() || btn;
                  clickIt();
                }
              }
            }
            // tidy up: close the panel we opened
            try {
              const panel = pdoc.querySelector(
                'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]'
              );
              const close =
                panel &&
                panel.querySelector(
                  'button[aria-label*="Close" i], button[aria-label*="Zavřít" i], button[aria-label*="閉じる"]'
                );
              if (close) {
                try {
                  close.click();
                } catch (e) {}
              }
            } catch (e) {}
          }
        }
        info.hostCount = hostCount;
        info.panelPeek = panelPeek;
        info.segs = segs;
        try {
          info.chapters = readChapters();
        } catch (e) {
          info.chapters = [];
        }
        if (!segs.length) {
          info.noPanel = true;
        }
        send(info);
      } catch (e) {
        info.error = String((e && e.message) || e);
        send(info);
      }
    })();
  }

  async function getYouTubeTranscript(browser, pageUrl, forceStamps) {
    const mm = browser.messageManager;
    const data = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        mm.removeMessageListener(MSG, listener);
        reject(new Error("timeout"));
      }, 30000);
      const listener = (m) => {
        clearTimeout(timer);
        mm.removeMessageListener(MSG, listener);
        resolve(m.data);
      };
      mm.addMessageListener(MSG, listener);
      mm.loadFrameScript(
        "data:application/javascript;charset=utf-8," + encodeURIComponent(`(${extractYouTubeTranscript.toString()})()`),
        false
      );
    });
    console.log("[Zia] AI sidebar: yt transcript:", {
      segments: data?.segs?.length || 0,
      chapters: data?.chapters?.length || 0,
      segmentRows: data?.hostCount,
      foundButton: data?.foundButton,
      expanded: data?.expanded,
      triedMenu: data?.triedMenu,
      viaPanel: data?.viaPanel,
      noPanel: data?.noPanel,
      panelPeek: data?.panelPeek,
      error: data?.error,
    });
    if (data?.error) {
      throw new Error(data.error);
    }
    const segs = data?.segs || [];
    if (!segs.length) {
      const e = new Error("couldn't open a transcript for this video (it may not have captions)");
      e.noCaptions = true;
      throw e;
    }
    const stamps = forceStamps || bool("ytstamps", pref("yttimestamps", "true") !== "false");
    const title = data.title || "YouTube video";
    // merge the granular ~2s caption lines into larger blocks: far less text (faster for a local
    // model) and far fewer timestamps, so a plain summary stays clean and "key moments" groups
    // naturally instead of firing a bullet every few seconds. A chapter start always opens a new
    // block (labelled with the chapter name), so each chapter keeps its own exact timestamp.
    // Real chapters (from YouTube's chapter list) win over headings guessed from the panel text.
    const chapters = (data.chapters || []).filter((c) => Array.isArray(c) && c[1]);
    // the chapter that STARTS at segment i (its first line), as [startMs, title], or undefined
    const chapterAt = (t, i) => {
      if (!chapters.length) {
        return segs[i][2] ? [t, segs[i][2]] : undefined;
      }
      const prev = i ? segs[i - 1][0] : -1;
      return chapters.find((c) => c[0] > prev && c[0] <= t) || (i === 0 ? chapters[0] : undefined);
    };
    const blocks = [];
    let cur = null;
    segs.forEach(([t, text], i) => {
      const ch = chapterAt(t, i);
      // a chapter block uses the chapter's exact start time, so the stamp matches YouTube's own
      if (ch) {
        cur = { t: Math.min(t, ch[0]), text, chapter: ch[1] };
        blocks.push(cur);
      } else if (!cur || t - cur.t > 40000 || cur.text.length > 400) {
        cur = { t, text };
        blocks.push(cur);
      } else {
        cur.text += " " + text;
      }
    });
    const lines = blocks.map((b) => {
      const body = (b.chapter ? `(Chapter: ${b.chapter}) ` : "") + b.text;
      return stamps ? `[${ytTime(b.t)}] ${body}` : body;
    });
    // the video's real length — used to tell the model its upper bound and to drop any
    // timestamp it invents beyond the end of the video
    const seconds = data.seconds || (blocks.length ? Math.round(blocks[blocks.length - 1].t / 1000) : 0);
    const head =
      `Video title: ${title}` +
      (data.author ? `\nChannel: ${data.author}` : "") +
      (seconds
        ? `\nLength: ${ytTime(seconds * 1000)} (the video ends at ${ytTime(seconds * 1000)} — no timestamp can be later than this)`
        : "") +
      (chapters.length && stamps
        ? `\nChapters (exact start times — a topic's timestamp is the time of ITS OWN chapter, never the one before):\n` +
          chapters.map((c) => `[${ytTime(c[0])}] ${c[1]}`).join("\n")
        : "") +
      `\n\nThis is the spoken transcript of the video` +
      (stamps
        ? " (each line is prefixed with its real [mm:ss] timestamp — only ever cite timestamps copied exactly from these lines)"
        : "") +
      ":\n";
    return { title, url: pageUrl, text: head + lines.join("\n"), youtube: true, seconds, chapters };
  }

  // one line in the Browser Console per page read (search for "zia-ai-sidebar"), so a page that reads badly can be diagnosed
  function logPageRead(pg, why) {
    try {
      const t = String(pg?.text || ""),
        sc = screenOf(t),
        kinds = dataKinds(t);
      const screen = sc ? sc.split("\n").slice(1) : [];
      console.log(
        `[Zia] AI sidebar: read the page (${why}): ${t.length} characters, ${pg?.links?.length || 0} links, ${screen.length} on-screen items` +
          (kinds.length ? `, the page's own data (${kinds.join(", ")})` : "") +
          (pageKind(pg) ? `; treated as: ${pageKind(pg)}` : "") +
          (screen.length ? "\n  " + screen.slice(0, 12).join("\n  ") + (screen.length > 12 ? "\n  …" : "") : "") +
          (gameHints(t) ? "\n  worked out: " + gameHints(t) : "")
      );
    } catch {}
  }
  const isPdfTab = (browser, url) => {
    try {
      if (browser.documentContentType === "application/pdf") {
        return true;
      }
    } catch {}
    return /^(?:https?|file):[^?#]*\.pdf(?:$|[?#])/i.test(url);
  };
  async function readPdfTab(browser, url) {
    const ctrl = new AbortController(),
      timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await fetch(url, { credentials: "include", signal: ctrl.signal });
      if (!r.ok) {
        return null;
      }
      const buf = await r.arrayBuffer();
      if (buf.byteLength > 60e6) {
        return null;
      }
      const text = await pdfText(buf);
      if (!text || text.length < 40) {
        return null;
      } // a scanned PDF has no text layer: nothing better than the viewer
      const name = decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || "PDF");
      return { title: browser.contentTitle || name, url, text: text.slice(0, PAGE_MAX), links: [], pdf: true };
    } catch (e) {
      console.warn("[Zia] AI sidebar: couldn't read the PDF file, reading the viewer instead", e);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  async function getPageText(browser) {
    const url = browser.currentURI.spec;
    const vid = ytId(url);
    if (vid) {
      return getYouTubeTranscript(browser, url);
    } // throws on no transcript (handled by caller)
    // A PDF open in Firefox's viewer: the viewer only has the text of the few pages it has drawn so far, so the file itself is read
    // (up to 40 pages). If that fails (a sign-in, a very large file), what the viewer shows is read as before.
    if (isPdfTab(browser, url)) {
      const pdf = await readPdfTab(browser, url);
      if (pdf) {
        return pdf;
      }
    }
    // a Notion page: all of it from Notion (what's on screen may be only the part drawn so far), with its subpages and linked pages as
    // links, followed by the links on screen (the sidebar's page tree); what's on screen is the fallback
    const dom = await readDomPage(browser, url).catch(() => null);
    if (isNotionPage(url)) {
      const n = await readNotion(url).catch(() => null);
      if (n?.ok) {
        const have = new Set(n.links.map((l) => l.url));
        return {
          title: n.title,
          url,
          text: n.text,
          links: [...n.links, ...(dom?.links || []).filter((l) => !have.has(l.url))].slice(0, 160),
          notion: true,
        };
      }
    }
    if (GDOC.test(url)) {
      const g = await readGoogleDoc(url).catch(() => null);
      if (g?.ok) {
        return {
          title: tidyTitle(browser.contentTitle) || "Google document",
          url,
          text: g.text,
          links: [],
          gdoc: g.gdoc,
        };
      }
    }
    if (dom?.text && /\/pull\/\d+/.test(url) && GH.test(url)) {
      const d = await readPullDiff(url);
      if (d) {
        return { ...dom, text: dom.text.slice(0, PAGE_MAX - d.length) + d, diff: true };
      }
    }
    if (dom?.text) {
      return dom;
    }
    throw new Error(
      "Zen could not read this page's text. Try selecting the relevant text and attaching it to your message."
    );
  }
  async function readDomPage(browser, url) {
    try {
      const doc = browser.contentDocument;
      const text = doc?.body ? extractFromDocument(doc) : "";
      if (text) {
        return { title: doc.title || browser.contentTitle || "Page", url, text, links: extractPageLinks(doc) };
      }
    } catch (e) {
      console.warn("[Zia] AI sidebar: direct page read failed, trying messageManager", e);
    }
    try {
      const mm = browser.messageManager;
      const data = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          mm.removeMessageListener(MSG, listener);
          reject(new Error("timeout"));
        }, 4000);
        const listener = (m) => {
          clearTimeout(timer);
          mm.removeMessageListener(MSG, listener);
          resolve(m.data);
        };
        mm.addMessageListener(MSG, listener);
        mm.loadFrameScript(
          "data:application/javascript;charset=utf-8," +
            encodeURIComponent(
              `(${extractInContent.toString()})(${extractPageLinks.toString()}, ${readPageDom.toString()})`
            ),
          false
        );
      });
      if (data?.text) {
        return data;
      }
    } catch (e) {
      console.warn("[Zia] AI sidebar: frame script page read failed", e);
    }
    return null;
  }

