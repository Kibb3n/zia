  // ---------- Usage: what the sidebar has sent each cloud model today (shown in the model menu) ----------
  // An API key can't ask how much of its quota is left: Gemini sends no rate-limit headers and Google has no API for it. So the sidebar
  // counts the requests it sends and the tokens each reply reports, per model and key (only a fingerprint of the key is kept). A Gemini
  // day ends at midnight Pacific time, when Google's daily limits reset; other providers use your own midnight. A limit is shown only
  // once the provider has stated it: Google's quota errors say "limit: N" for the quota that ran out, and "limit: 0" for a model the
  // key's plan doesn't include. Apple Intelligence and servers on your own computer or network aren't counted. In dia-sidebar-usage.json.
  const USAGE_FILE = "dia-sidebar-usage.json",
    PACIFIC = "America/Los_Angeles";
  const GEMINI_USAGE_URL = "https://aistudio.google.com/rate-limit?timeRange=last-28-days"; // Google's own figures, other apps included
  const dayOf = (type) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: type === "gemini" ? PACIFIC : undefined,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  // how long until Google's daily limits reset (midnight Pacific time)
  const untilPacificMidnight = () => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: PACIFIC,
        hourCycle: "h23",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      })
        .formatToParts(new Date())
        .map((x) => [x.type, x.value])
    );
    return 864e5 - ((Number(p.hour) * 60 + Number(p.minute)) * 60 + Number(p.second)) * 1000;
  };
  const fnv = (s) => {
    let x = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      x = Math.imul(x ^ s.charCodeAt(i), 0x01000193);
    }
    return (x >>> 0).toString(16);
  };
  // the quota a request counts against: the provider, the key (for an OpenAI-compatible server, its address and key), and the model
  const usageScope = (m) =>
    `${m.type || "openai"}:${fnv(m.type === "gemini" || m.type === "anthropic" ? String(m.key || "").trim() : `${normBase(m.base)} ${String(m.key || "").trim()}`)}`;
  const usageCounted = (m) => !!m && !m.builtin && !m.noModel && !LOCAL_RE.test(m.base || "");
  const exactModel = (m) =>
    String(m.model || "")
      .trim()
      .replace(/^models\//, "");
  const usage = (() => {
    const file = () => PathUtils.join(PathUtils.profileDir, USAGE_FILE);
    const tidy = (o) => {
      o = o && typeof o === "object" ? o : {};
      const models = {},
        limits = {};
      // only today's counts are kept; "no quota for this model" is forgotten after a week, or as soon as the model answers
      for (const [k, u] of Object.entries(o.models || {})) {
        if (u && u.day === dayOf(k.split(":")[0])) {
          models[k] = u;
        }
      }
      for (const [k, l] of Object.entries(o.limits || {})) {
        if (!l || typeof l !== "object") {
          continue;
        }
        const keep = { ...l };
        if (!(keep.zero > Date.now() - 7 * 864e5)) {
          delete keep.zero;
        }
        if (keep.zero || keep.rpd > 0) {
          limits[k] = keep;
        }
      }
      return { v: 1, models, limits };
    };
    let cache = tidy(null),
      chain = Promise.resolve();
    const read = async () => {
      try {
        cache = tidy(await IOUtils.readJSON(file()));
      } catch {
        cache = tidy(cache);
      }
      return cache;
    };
    // every change reads the file again first, so two windows counting at once don't undo each other
    const change = (fn) => {
      chain = chain
        .then(async () => {
          const d = await read();
          fn(d);
          cache = tidy(d);
          await IOUtils.writeJSON(file(), cache, { tmpPath: file() + ".tmp" });
        })
        .catch((e) => console.warn("[Zia] AI sidebar: save usage", e));
    };
    const today = (d, k, type) => (d.models[k] ||= { day: dayOf(type), req: 0, in: 0, out: 0, via: [] });
    return {
      now: () => tidy(cache), // without reading the file again: other windows' requests show up after read()
      read,
      // one request the provider accepted, with the tokens its reply reported
      add(m, modelId, tok) {
        if (!usageCounted(m) || !modelId) {
          return;
        }
        const k = `${usageScope(m)}:${modelId}`;
        change((d) => {
          const u = today(d, k, m.type);
          u.req++;
          u.in += tok.in || 0;
          u.out += tok.out || 0;
          if (!u.via.includes(m.id)) {
            u.via.push(m.id);
          }
          if (d.limits[k]) {
            delete d.limits[k].zero;
          } // it answered, so the key has quota for it after all (billing turned on, say)
        });
      },
      // a quota error from Google: the limits it states. Today's requests reached the daily limit, whatever else used this key.
      limit(m, modelId, q) {
        if (!usageCounted(m) || !modelId || !q) {
          return;
        }
        const k = `${usageScope(m)}:${modelId}`;
        change((d) => {
          const l = (d.limits[k] ||= {});
          if (q.zero) {
            l.zero = Date.now();
            l.free = !!q.free;
          }
          if (q.rpd > 0) {
            l.rpd = q.rpd;
            const u = today(d, k, m.type);
            u.req = Math.max(u.req, q.rpd);
          }
        });
      },
    };
  })();
  usage.read();
  const memNorm = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[^\p{L}\p{N}' ]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const memSame = (a, b) => {
    const x = new Set(memNorm(a).split(" ")),
      y = new Set(memNorm(b).split(" "));
    let n = 0;
    for (const w of x) {
      if (y.has(w)) {
        n++;
      }
    }
    return n / Math.max(x.size, y.size, 1) >= 0.8;
  };
  const memAlike = (a, b) => {
    const x = new Set(ftokens(a).map(wordStem));
    return ftokens(b).some((w) => x.has(wordStem(w)));
  };
  // never kept, even when asked: passwords, PINs, card and account numbers
  const MEM_SECRET =
    /\b(?:passwords?|passcodes?|pin(?: code| number)?|ssn|social security|card number|cvv|cvc|iban|sort code|account number|routing number)\b|\b(?:\d[ -]?){12,}\b/i;
  const memCap = (t) => (/^i\b/.test(t) ? "I" + t.slice(1) : t.charAt(0).toUpperCase() + t.slice(1));
  // adds facts that aren't there yet; one that updates an earlier fact replaces it. Returns what changed (for Undo).
  function memAdd(d, list, from) {
    const saved = [];
    for (const x of list) {
      const text = memCap(
        String(x.text || "")
          .replace(/\s+/g, " ")
          .trim()
          .replace(/[.;,]+$/, "")
      );
      if (text.length < 3) {
        continue;
      }
      // (it has to be about the same thing: a small model numbers its list 1, 2, 3, and "[1] I have a cat" would wipe out where you live)
      const old = x.replaces ? d.facts.find((f) => f.id === x.replaces && memAlike(f.text, text)) : null;
      if (old) {
        if (memSame(old.text, text)) {
          continue;
        }
        saved.push({ id: old.id, text, before: old.text });
        old.text = text;
        old.ts = Date.now();
        continue;
      }
      if (d.facts.some((f) => memSame(f.text, text))) {
        continue;
      }
      const f = {
        id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        text,
        ts: Date.now(),
        from,
      };
      d.facts.push(f);
      saved.push({ id: f.id, text });
    }
    return saved;
  }
  // the facts a "forget …" means: the best matches, sharing a word with what was said
  function memMatch(facts, q) {
    const terms = [...new Set(ftokens(q))];
    if (!terms.length || !facts.length) {
      return [];
    }
    const sc = bm25Scores(
        facts.map((f) => f.text),
        terms,
        q
      ),
      best = Math.max(0, ...sc);
    return best > 0 ? facts.filter((f, i) => sc[i] >= best * 0.6) : [];
  }
  // how you like to be answered ("keep it short", "call me Sam"): true of every question, so it's never the part left out
  const MEM_STYLE =
    /\b(?:answers?|repl(?:y|ies)|respon(?:d|ses?)|explain|explanations?|bullet points?|emojis?|jargon|metric|imperial|celsius|fahrenheit|call me|my name|pronouns)\b/i;
  // Questions whose answer depends on who's asking: advice ("what can I cook with eggs?" wants to know you're vegetarian, though no word
  // of it matches), and questions about yourself. For those, every fact may matter.
  const MEM_ADVICE =
    /\b(?:recommend\w*|suggest\w*|for me|about me|who am i|am i|(?:should|shall|can|could|do|would) i (?!use\b)(?:get|buy|cook|make|eat|drink|wear|watch|read|play|go|visit|do|try|need|like|choose|pick|learn|take|book|order|have)|help me (?:choose|pick|decide|plan|find)|(?:gift|present|meal|dinner|lunch|breakfast|recipe|holiday|trip|weekend) (?:ideas?|plans?)|ideas? for|plan (?:me|my|a|an|our)|what(?:'s|’s|s| is) my|do you know (?:my|where i|what i|who i))\b/i;
  // a question about yourself: the answer is in Memory, or in what was said in the chat
  const MEM_MINE =
    /^\s*(?:(?:hey|hi|so|ok(?:ay)?|and)[\s,]+)?(?:(?:what|who|when|where|which|how old)(?:'s|’s|s| is| are| was)? my\b|who am i\b|how old am i\b|am i (?:an? )?\p{L}+[\s?]*$|(?:what|where|who|how many|which) .{0,30}\b(?:do|did|am|have) i\b|do i (?:like|eat|drink|have|own|live|work|play)\b|(?:do you )?(?:know|remember) (?:my|me|where i|what i|who i|if i)\b)/iu;
  // and one that nothing on the web could answer, whether Memory has it or not ("what is my name" found a Korean drama, and called you
  // Ji-woo after someone in it)
  const MEM_ONLY_YOU =
    /^\s*(?:(?:hey|hi|so|ok(?:ay)?|and)[\s,]+)?(?:(?:(?:what|who|when|how old)(?:'s|’s|s| is| are| was)?|(?:do you )?(?:know|remember)) my (?:\p{L}+['’]?s? )?(?:(?:full|first|last|middle|favou?rite) )?(?:name|surname|nickname|age|birthday|job|pronouns|diet|allerg\p{L}+|dogs?|cats?|pets?|kids?|child(?:ren)?|sons?|daughters?|wife|husband|partner|girlfriend|boyfriend|brothers?|sisters?|mum|mom|dad|hobb\p{L}+|colou?r|food|band|music|film|movie|home ?town)(?: (?:name|called|named))?|who am i|how old am i|where (?:do i (?:live|work)|am i from)|what do i (?:like|do for (?:work|a living))|do i (?:like|eat|drink) \p{L}+(?: \p{L}+)?|how many \p{L}+ do i have|(?:do you )?(?:know|remember) (?:me|who i am|where i (?:live|work)))[\s?.!]*(?:again|called|named)?[\s?.!]*$/iu;
  // and where you live matters to these
  const MEM_PLACE_ASK = /\b(?:weather|forecast|near(?:by| me| here)|around here|local(?:ly)?|open now|in my (?:area|city|town|country))\b/i;
  // as what you eat does to anything about food
  const MEM_FOOD_ASK =
    /\b(?:rec[ie]p(?:e|ie|ey)s?|cook(?:ing)?|bak(?:e|ing)|eat|food|dish(?:es)?|dinner|lunch|breakfast|brunch|supper|meals?|snacks?|restaurants?|takeaway|takeout|menu|starters?|desserts?)\b/i;
  const MEM_FOOD =
    /\b(?:vegetarian|vegan|pescatarian|veggie|halal|kosher|keto|coeliac|celiac|diabetic|diet|allerg\w+|intoleran\w+|(?:gluten|dairy|lactose|nut)s?|(?:don['’]?t|do not|can['’]?t|cannot|never) eat)\b/i;
  const MEM_PLACE = /\b(?:live|living|based|moved|home ?town|my (?:city|town|country|home))\b/i;
  // The facts for the model: how you like answers, always; the rest only when the question gives a reason to. They used to go with every
  // question whenever they fitted, and a small model told that you live in Leeds brings Leeds into an answer about France.
  // { text, list }
  function memFactsFor(d, q, room) {
    let facts = d.facts;
    if (facts.length && !MEM_ADVICE.test(q) && !MEM_MINE.test(q)) {
      // (without the words that are in most facts and say nothing: "how many people live there" isn't about where you live)
      const about = [...new Set(ftokens(q))].filter((w) => !MEM_PLAIN.has(w)),
        sc = about.length
          ? passageScores(
              facts.map((f) => f.text),
              about.join(" ")
            )
          : [],
        place = MEM_PLACE_ASK.test(q),
        food = MEM_FOOD_ASK.test(q);
      facts = facts.filter(
        (f, i) =>
          MEM_STYLE.test(f.text) || sc[i] > 0 || (place && MEM_PLACE.test(f.text)) || (food && MEM_FOOD.test(f.text))
      );
    }
    // a question about yourself gets the facts it's about, if any are: with the rest beside them it told you where you live as well
    if (facts.length && MEM_MINE.test(q) && !MEM_ADVICE.test(q.replace(/what(?:'s|’s|s| is) my\b/i, ""))) {
      const sc = passageScores(
          facts.map((f) => f.text),
          ftokens(q)
            .filter((w) => !MEM_VERBS.has(w))
            .join(" ")
        ),
        food = MEM_FOOD_ASK.test(q),
        place = /\bwhere\b/i.test(q);
      const about = facts.filter((f, i) => sc[i] > 0 || (food && MEM_FOOD.test(f.text)) || (place && MEM_PLACE.test(f.text)));
      facts = about.length ? about : facts;
    }
    if (!facts.length) {
      return { text: "", list: [] };
    }
    let list = facts;
    if (facts.reduce((a, f) => a + f.text.length + 3, 0) > room) {
      const sc = passageScores(
          facts.map((f) => f.text),
          q
        ),
        keep = [];
      let len = 0;
      for (const x of facts
        .map((f, i) => ({ f, i, s: sc[i] + (MEM_STYLE.test(f.text) ? 100 : 0) }))
        .sort((a, b) => b.s - a.s || b.i - a.i)) {
        if (len + x.f.text.length + 3 > room) {
          continue;
        }
        keep.push(x);
        len += x.f.text.length + 3;
      }
      list = keep.sort((a, b) => a.i - b.i).map((x) => x.f);
    }
    return { text: list.map((f) => "- " + f.text).join("\n"), list };
  }
  // which of the facts sent with a question the answer actually drew on: their telling words (vegetarian, Leeds, Python) are in it
  const MEM_PLAIN = new Set(
    "like love loves prefer prefers use uses using have work works working live lives always never usually really much very things thing stuff good make made want need know name called about also just".split(
      " "
    )
  );
  // (words that don't show a question is about a fact: "where can I live cheaply" isn't about where you live)
  const MEM_VERBS = new Set("like love loves prefer use uses using have work works working live lives know called about also just really good make want need".split(" "));
  const memStem = (w) => w.replace(/(?:ies|es|s|ing|ed)$/, "");
  function memFactsUsed(list, ask, answer) {
    const said = new Set([...ftokens(answer), ...ftokens(ask)].map(memStem));
    return list.filter((f) =>
      ftokens(f.text)
        .filter((w) => w.length >= 4 && !MEM_PLAIN.has(w))
        .some((w) => said.has(memStem(w)))
    );
  }
  // "yesterday", "this morning", "last week", "3 days ago", "on Monday": the stretch of time a question about your browsing means
  function memWhen(q) {
    const s = String(q || "").toLowerCase(),
      now = new Date(),
      D = 864e5;
    const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (/\b(?:today|this (?:morning|afternoon|evening)|tonight)\b/.test(s)) {
      return { from: day0, to: Infinity, name: "today" };
    }
    if (/\blast night\b/.test(s)) {
      return { from: day0 - D + 17 * 36e5, to: day0 + 6 * 36e5, name: "last night" };
    }
    if (/\byesterday\b/.test(s)) {
      return { from: day0 - D, to: day0, name: "yesterday" };
    }
    let m = s.match(/\b(\d{1,2}|two|three|four|five|six|a few|a couple of) days? ago\b/);
    if (m) {
      const n = { two: 2, three: 3, four: 4, five: 5, six: 6, "a few": 3, "a couple of": 2 }[m[1]] || +m[1];
      return { from: day0 - (n + 1) * D, to: day0 - (n - 1) * D, name: m[0] };
    }
    m = s.match(/\b(?:on |last )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
    if (m) {
      const back =
        (now.getDay() -
          ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].indexOf(m[1]) +
          7) %
          7 || (/^last/.test(m[0]) ? 7 : 0);
      return { from: day0 - back * D, to: day0 - (back - 1) * D, name: "on " + m[1][0].toUpperCase() + m[1].slice(1) };
    }
    if (/\b(?:this|last|past) week\b|\bfew days\b|\bthe other day\b|\brecently\b/.test(s)) {
      return { from: day0 - 7 * D, to: Infinity, name: "in the last week" };
    }
    if (/\b(?:this|last|past) month\b|\bfew weeks\b/.test(s)) {
      return { from: day0 - 31 * D, to: Infinity, name: "in the last month" };
    }
    return null;
  }
  // a question about something you saw before: Memory is searched for it without being asked
  const MEM_PAST =
    /\b(?:i|we)\s+(?:(?:was|were)\s+(?:reading|looking at|watching)|visited|looked at|came across|bookmarked|browsed|had (?:open|opened|read|seen|looked at))\b|\b(?:i|we)\s+(?:read|saw|watched|viewed|found|opened|checked out|was on|were on)\b(?=.{0,80}\b(?:articles?|pages?|sites?|websites?|videos?|posts?|recipes?|threads?|tabs?|links?|listings?|blogs?|yesterday|last (?:night|week|month)|the other day|ago|earlier|this morning)\b)|\b(?:that|the|this|some)\s+(?:article|page|site|website|video|post|recipe|product|paper|thread|link|tab|story|review|listing|blog|doc|document)\s+(?:i|we)\b|\b(?:yesterday|last (?:night|week|month)|the other day|(?:a (?:few|couple of)|\d+) days ago|earlier (?:today|this week))\b.{0,60}\b(?:read|saw|seen|watched|looked|visited|browsed|found|opened|page|article|site|video|recipe|product)\b|\b(?:my|the|browsing) (?:browsing )?history\b(?! of\b)(?=.{0,20}$)|\bmy (?:browsing|memory|memories)\b|\bwhere did i (?:see|read|find)\b|\b(?:did|have) i (?:ever |already )?(?:read|see|seen|watch|watched|look(?:ed)? at|visit|visited|come across)\b|\b(?:was|were) i (?:reading|looking at|watching)\b|\bwhat (?:was|were) (?:that|those) (?:articles?|pages?|sites?|websites?|videos?|posts?|recipes?|products?|papers?|threads?)\b|\bwhat (?:did|have) i (?:been )?(?:read|reading|watch|watching|look|looking|brows|visit|search)/i;
  const MEM_QSTOP = new Set(
    "read reading saw seen watched watching looked looking visited visit browsed browsing found opened again remember recall remind yesterday today tonight earlier week month night ago days day before recently article page site website video post tab story thing something called name named back where when memory history".split(
      " "
    )
  );
  // the pages that fit a question, best first; with only a time to go on ("what did I read yesterday?"), the newest from then
  function memSearch(d, q, n) {
    const when = memWhen(q);
    const pages = d.pages.filter((p) => !when || ((p.last || p.ts) >= when.from && (p.ts || p.last) < when.to));
    const terms = [...new Set(ftokens(q))].filter((w) => !MEM_QSTOP.has(w));
    if (!terms.length) {
      return { when, pages: when ? pages.slice(0, n) : [] };
    }
    // (words that mean the same count too: "the cheap laptop" finds a page about its price)
    const sc = passageScores(
      pages.map((p) => `${p.title}\n${p.site || ""} ${hostOf(p.url)}\n${p.summary || ""}`),
      terms.join(" ")
    );
    // between pages that match as well, the one you spent longer on or came back to comes first
    const weight = (p) => 1 + Math.min(0.3, Math.log10(1 + (p.secs || 0) / 60) * 0.15 + ((p.n || 1) - 1) * 0.05);
    // (and only those about as good as the best: a page that shares one word with the question isn't what you mean)
    const best = Math.max(0, ...sc);
    return {
      when,
      pages: pages
        .map((p, i) => ({ p, s: sc[i] >= best * 0.5 ? sc[i] * weight(p) : 0 }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s || b.p.last - a.p.last)
        .slice(0, n)
        .map((x) => x.p),
    };
  }
  // pages with nothing worth remembering: a site's front page, feeds, listings and search, sign-in walls, error and robot-check pages
  const MEM_LISTING =
    /^https?:\/\/[^/]+\/?(?:[?#].*)?$|\/(?:feed|home|explore|trending|for-?you|following|notifications|search|results|tags?|categor(?:y|ies)|topics?|archive|page\/\d+|r\/[^/]+\/?$)(?:[/?#]|$)|[?&]page=\d/i;
  const MEM_ERROR_TITLE =
    /^(?:\d{3}\b|error\b)|\b(?:page not found|not found|access denied|forbidden|just a moment|attention required|are you a robot|verify you are human|captcha|sign in|log ?in|sign up|subscribe to continue|page unavailable|something went wrong)\b/i;
  const memThin = (url, title, summary, text) =>
    !ytId(url) &&
    (MEM_LISTING.test(url) ||
      MEM_ERROR_TITLE.test(title || "") ||
      !String(title || "").trim() ||
      (String(summary || "").length < 40 && String(text || "").length < 200));
  const memDay = (ts) => {
    const t0 = new Date();
    t0.setHours(0, 0, 0, 0);
    const d = new Date(ts),
      diff = Math.round((t0 - new Date(ts).setHours(0, 0, 0, 0)) / 864e5);
    return diff <= 0
      ? "Today"
      : diff === 1
        ? "Yesterday"
        : d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
  };
  const memClock = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const memPagesBlock = (found, cap) => {
    const head = `=== FROM THE USER'S MEMORY: PAGES THEY SPENT TIME ON${found.when ? " " + found.when.name.toUpperCase() : ""} (best matches first) ===\n`;
    if (!found.pages.length) {
      return head + "Nothing in the user's memory matches this. Say so plainly instead of guessing.";
    }
    return (
      head +
      found.pages
        .map(
          (p) =>
            `- ${memDay(p.last)}, ${memClock(p.last)} · ${p.site || hostOf(p.url)} · “${p.title}”${p.summary ? ": " + (p.summary.length > cap ? p.summary.slice(0, cap).replace(/\s+\S*$/, "") + "…" : p.summary) : ""} (${p.url})`
        )
        .join("\n") +
      "\nThese are pages the user visited before, kept by Memory (only their title and a short description, not the whole page). Use them for a question about something they read, watched or looked at earlier, and link a page as [its title](its address) when you name it. If none of them is what the user means, say you couldn't find it in their memory."
    );
  };
  // "remember that…", "forget…", "what do you remember about me?": done in code, so they work the same with every model
  function memCommand(text) {
    const t = String(text || "")
      .trim()
      .replace(/\s+/g, " ");
    if (!t || t.length > 420) {
      return null;
    }
    if (
      /^(?:what|which things?) (?:do|did) you (?:remember|know|have (?:saved|stored|in (?:your )?memory)) about me\??$|^what(?:'s| is) in (?:your|my) memory\??$|^show (?:me )?(?:my|your) memor(?:y|ies)\.?$/i.test(
        t
      )
    ) {
      return { kind: "list" };
    }
    let m = t.match(
      /^(?:(?:please|pls|hey|ok|okay)[, ]+)?(?:can you |could you |would you )?(?:please )?(?:remember|keep in mind|don'?t forget|memori[sz]e|save (?:this )?to (?:your |my )?memory|add (?:this )?to (?:your |my )?memory)(?: that|:|,)?\s+(.{3,400}?)[.!]*$/i
    );
    if (
      m &&
      !/\?$/.test(t) &&
      !/^(?:to |when |what |where |who |how |why |if |whether |the (?:page|article|link|site|video|post) |this (?:page|article|link|site|video|post)\b)/i.test(
        m[1]
      )
    ) {
      return { kind: "remember", text: m[1] };
    }
    m = t.match(
      /^(?:(?:please|pls|ok|okay)[, ]+)?(?:can you |could you )?(?:please )?forget (?:that |about |what i (?:said|told you) about |everything (?:you know )?about )?(.{2,300}?)[.!]*$/i
    );
    if (m && !/\?$/.test(t)) {
      if (/^(?:it all|all|everything|all of (?:it|that)|everything you know(?: about me)?|about me|me)$/i.test(m[1])) {
        return { kind: "forgetall" };
      }
      if (!/^(?:it|that|this|them|about it|it then)$/i.test(m[1])) {
        return { kind: "forget", text: m[1] };
      } // "forget it" means never mind
    }
    return null;
  }
  // Worth asking the model about: you said something lasting about yourself (who you are, where you live, your work, the people and
  // pets in your life, diet, what you use, what you like, plans, how you like answers). "Summarise this for my boss" or "I want a
  // shorter version" isn't, and the model is never asked about them. It only decides who gets asked: the model and memJunk still turn
  // things down, so it errs on the side of asking (it used to miss "I'm in Leeds", "we have two kids" and "I'm building an app").
  const MEM_ABOUT_ME = new RegExp(
    [
      String.raw`\b(?:i'?m|i am) (?:a|an) [a-z]`, // I'm a nurse, I'm an engineer
      String.raw`\b(?:i'?m|i am) (?:from|based in|living in|vegetarian|vegan|pescatarian|gluten[- ]free|lactose[- ]intolerant|allergic to|left[- ]handed|colou?r[- ]?blind|retired|studying|learning|training for|married|single|a parent|expecting)\b`,
      String.raw`\b(?:i'?m|i am) (?:in|near|at) (?!the (?:middle|process|end|start)\b)[a-z]`, // I'm in Leeds, I'm at Glasgow Uni
      String.raw`\b(?:i'?m|i am) \d{2}\b(?! ?(?:%|percent|minutes?|mins?|hours?|pages?|seconds?))`, // I'm 24
      String.raw`\b(?:i'?m|i am|i'?ve been|we'?re|we are) (?:building|making|writing|developing|designing|running|working (?:on|at|for|in|as)|learning|studying|using|teaching|saving for|planning|moving to|renovating)\b(?! (?:this|that|these|those|it|the (?:page|site|article|app|link))\b)`,
      String.raw`\bas an? (?:[a-z]+ ){0,2}(?:student|teacher|nurse|doctor|developer|engineer|designer|writer|parent|manager|founder|beginner|freelancer|researcher|lawyer|musician|artist|photographer|vegetarian|vegan)\b`,
      String.raw`\bi (?:mainly|mostly|normally|generally|only|code|program|design|write|switched to|bought|got (?:a|an|my) (?!error|warning|message|question|problem|issue|email|notification|link)|run|teach|volunteer|collect|commute|don'?t (?:drink|like|use|own|drive|have))\b`,
      String.raw`\b(?:i|we)(?:'ve| have)? (?:just |recently |always |never )?(?:lived|worked|studied|moved|adopted|started|switched|married|graduated|retired)\b`,
      String.raw`\bi (?:do|write|make|play|watch|read|travel|cycle|walk|drive|swim|climb) (?:a lot|lots|mostly|mainly|to work|every)\b|\b(?:first|second|third|fourth|final)[- ]year (?!in a row)[a-z]+`,
      String.raw`\b(?:i|we) (?:can'?t|cannot|don'?t) (?:have|eat|drink)\b`,
      String.raw`\bwe (?:live|have (?:a|an|two|three|four|\d)|own|moved|run|use)\b`,
      String.raw`\b(?:my|our) (?:time ?zone|native language|first language|pronouns|dogs?|cats?|kids?|house|flat|startup|business|project|app|website|blog|podcast|channel|friend|boss|exams?|dissertation|thesis)\b(?=.*\b(?:is|are|was|called|named|and i)\b)`,
      String.raw`\b(?:from now on|for future reference|going forward|in (?:the )?future|every time|remember (?:that|i|i'm|my|we|me))\b`,
      String.raw`\b(?:i'?d (?:rather|prefer)|stop (?:using|giving|adding|writing|saying)|don'?t (?:use|give me|add|call me)|keep (?:it|your|the|all)? ?(?:answers?|replies|responses))\b`,
      String.raw`\bi (?:live|work|study|teach|moved|grew up|was born|speak|use|own|drive|run|play|cook|follow|support|don'?t eat|can'?t eat|never eat|only eat|always|usually|prefer|love|hate|enjoy|have (?:a|an|two|three|\d) )\b`,
      String.raw`\bi (?:really )?(?:like|dislike)\b(?! (?:it|this|that|the (?:page|article|video|answer))\b)`,
      String.raw`\bmy (?:name|job|work|role|company|team|employer|school|university|degree|major|wife|husband|partner|girlfriend|boyfriend|son|daughter|kids?|children|baby|mum|mom|dad|parents?|brother|sister|family|dog|cat|pets?|car|bike|phone|laptop|computer|mac|setup|city|town|home|flat|apartment|house|diet|allergy|budget|goal|favou?rite|birthday|hobby|band|garden|trip|wedding)\b`,
      String.raw`\b(?:call me|my pronouns|i go by)\b`,
      String.raw`\b(?:always|never|please) (?:answer|reply|write|respond|explain|use|give me)\b`,
    ].join("|"),
    "i"
  );
  // what the model suggests is still checked here: nothing passing (today, right now, this page), no feelings of the moment, no tasks,
  // nothing vague, and nothing sensitive (health conditions, money, beliefs) even if the model let it through
  const MEM_PASSING =
    /\b(?:today|tonight|right now|at the moment|currently (?:reading|looking|watching|on)|this (?:page|article|video|site|tab|post|email|answer|chat)|the (?:page|article|video|site|tab) i|just now|this week|tomorrow|yesterday)\b|\bi(?:'m| am) (?:tired|bored|hungry|sad|happy|confused|stuck|sick|busy|stressed|annoyed|curious|wondering|looking|trying|reading|watching|asking|thinking|not sure|unsure|lost|writing (?:a|an|this|the) (?:reply|email|message|comment))\b|\b(?:want to|wants to|need to|needs to|trying to|looking for|would like|wondering|asking about|interested in this)\b/i;
  const MEM_TOUCHY =
    /\b(?:diagnos\w*|depress\w*|anxiety|adhd|autis\w*|bipolar|cancer|diabet\w*|hiv|pregnan\w*|miscarr\w*|medicat\w*|prescri\w*|therap(?:y|ies)|disorder|disease|surgery|salary|income|debt|loan|mortgage|credit score|bankrupt\w*|religio\w*|christian|muslim|jewish|hindu|buddhist|atheist|democrat|republican|conservative|liberal|labour|tory|gay|lesbian|bisexual|transgender|queer|sexual\w*|immigration status|criminal record|arrest\w*)\b/i;
  const memJunk = (t) => {
    const w = memNorm(t).split(" ").filter(Boolean);
    return (
      w.length < 2 ||
      w.length > 22 ||
      /\?$/.test(t) ||
      /\b(?:it|this|that|them)$/i.test(t) ||
      MEM_PASSING.test(t) ||
      MEM_TOUCHY.test(t) ||
      MEM_SECRET.test(t)
    );
  };
  // Did you actually say it? A small model asked for facts sometimes makes them up, or hands back the instructions' own examples ("I work
  // as a nurse" for "I'm a night owl"), and a wrong fact would colour every answer after it. So at least half of a fact's telling words, and every
  // number and name in it, have to be in what you wrote.
  function memSaid(fact, message) {
    const said = new Set((memNorm(message).match(/[\p{L}\p{N}]+/gu) || []).map(memStem)),
      has = (w) => said.has(memStem(w.toLowerCase()));
    const exact = (String(fact).slice(1).match(/(?<![\p{L}\p{N}'])(?:\p{Lu}[\p{L}\p{N}]+|\p{N}+)/gu) || []).filter((w) => !/^I$/.test(w));
    const words = [...new Set(ftokens(fact))].filter((w) => !MEM_PLAIN.has(w) && w !== "now");
    return exact.every(has) && words.length > 0 && words.filter(has).length >= words.length * 0.5;
  }
  const MEM_LEARN = 4; // how many facts one message can add ("I'm Sam, a nurse in Leeds with two kids" is three)
  const LEARN_SYSTEM =
    "You decide what a browser assistant should remember about its user, so that later answers fit them. You are given what is already remembered and one message the user just wrote. " +
    "Keep each fact that is about the user themselves, is stated plainly (not guessed), will likely still be true in a few months, and could help with a future answer: " +
    "their name, where they live, their job or studies, a long-running project, the people and pets in their life (by role), a diet or allergy, the devices and main tools they use, lasting tastes, a dated plan, or how they want answers written from now on. The fact may be a passing remark inside a question: keep the fact and ignore the question. " +
    "Never keep: what they are asking for or looking at right now, anything about the page or a topic, one-off tasks, moods, opinions about a page, trivia, guesses, or anything sensitive (health conditions, money, passwords or account details, religion, politics, sexuality). " +
    "An instruction for this one answer only (make this shorter, translate it) is not a fact. " +
    'Write at most four facts, one thing in each, each one short line in the user\'s own voice ("I…" or "My…") starting with "- ". Use only what this message says, in its own words: never invent a detail, and never fill in a kind of fact the message doesn\'t mention. Most messages hold one fact. ' +
    "Never repeat a fact that is already remembered. If the message says nothing lasting about the user, reply with exactly NONE.";

