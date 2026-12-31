  // ---------- profile storage: chat history + your own Skills (plain JSON next to prefs.js) ----------
  const store = (() => {
    const file = (n) => PathUtils.join(PathUtils.profileDir, n);
    const FC = "dia-sidebar-chats.json",
      FS = "dia-sidebar-skills.json",
      FM = "dia-sidebar-models.json";
    const read = async (n, d) => {
      try {
        return (await IOUtils.readJSON(file(n))) || d;
      } catch {
        return d;
      }
    };
    let skills = [],
      models = [];
    // (the Library's Chats, in any window, reads them again when it hears of this)
    const writeChats = async (list) => {
      try {
        await IOUtils.writeJSON(file(FC), list);
        Services.obs.notifyObservers(null, "zia-chats-changed");
      } catch (e) {
        console.warn("[Zia] AI sidebar: save chats", e);
      }
    };
    // (one with no time on it is kept)
    const CHAT_KEPT = 7 * 864e5;
    const kept = (list) => {
      if (!deletesOldChats()) {
        return list;
      }
      const since = deletingSince();
      return list.filter((c) => !(Date.now() - Math.max(c.ts, since) > CHAT_KEPT));
    };
    // One change at a time, each reading the file again first, so two at once don't undo each other. fn gives back the new list, or
    // null for no change
    let chain = Promise.resolve();
    const changeChats = (fn) => {
      const run = chain.then(async () => {
        const list = fn(await read(FC, []));
        if (list) {
          await writeChats(kept(list));
        }
      });
      chain = run.catch(() => {});
      return run;
    };
    return {
      skills: () => skills,
      models: () => models,
      async load() {
        skills = await read(FS, []);
        const m = await read(FM, []);
        models = Array.isArray(m) ? m.filter((x) => x && x.id && x.base && x.model) : [];
      },
      async saveModels(list) {
        models = list;
        try {
          await IOUtils.writeJSON(file(FM), list);
        } catch (e) {
          console.warn("[Zia] AI sidebar: save models", e);
        }
      },
      chats: async () => kept(await read(FC, [])),
      upsert: (c) =>
        changeChats((cur) => {
          const i = cur.findIndex((x) => x.id === c.id);
          if (i >= 0) {
            cur[i] = c;
          } else {
            cur.unshift(c);
          }
          cur.sort((a, b) => b.ts - a.ts);
          cur.length = Math.min(cur.length, 200);
          return cur;
        }),
      rename: (id, title) =>
        changeChats((cur) => {
          const c = cur.find((x) => x.id === id);
          if (!c) {
            return null;
          }
          c.title = title;
          return cur;
        }),
      remove: (id) => changeChats((cur) => cur.filter((x) => x.id !== id)),
      clear: () => changeChats(() => []),
      // takes the chats that have had their week off the disk
      sweep: () => changeChats((cur) => (kept(cur).length < cur.length ? cur : null)),
      async saveSkills(list) {
        skills = list;
        try {
          await IOUtils.writeJSON(file(FS), list);
        } catch (e) {
          console.warn("[Zia] AI sidebar: save skills", e);
        }
      },
    };
  })();
  store.load();
  const skillsFor = (isVid) => [
    ...(isVid ? YT_SKILLS : SKILLS),
    ...store.skills().map((s) => ({ ...s, custom: true })),
  ];

  // ---------- Memory (off until you turn it on) ----------
  // As in Dia: it remembers the pages you spend time on and what you tell it about yourself, and brings them back when they matter,
  // searching them by itself when a question is about something you saw before, or when you mention @Memory. A page is summed up
  // here from its own description and opening lines, with no model involved. What it learns about you comes only from your own
  // messages (never from an answer), through the model you are already talking to. Everything is in dia-sidebar-memory.json in the
  // profile folder, and goes to a model only along with a message you send. Never in private windows, nor on banks, health sites,
  // email and messages, sign-in and checkout pages, or sites you opt out of (which also forgets what it kept from them).
  const MEM_FILE = "dia-sidebar-memory.json";
  // A page is kept after 15 seconds of your attention (the window in front, and you at the computer). One you spend 2 minutes on or
  // come back to is kept for 30 days, a brief visit for 7.
  const MEM_DAYS = 30,
    MEM_BRIEF_DAYS = 7,
    MEM_PAGES = 3000,
    MEM_FACTS = 300,
    MEM_DWELL = 15,
    MEM_ENGAGED = 120;
  const memMatters = (p) => (p.secs || 0) >= MEM_ENGAGED || (p.n || 1) >= 2;
  const memoryOn = () => !IS_PRIVATE && bool("memory", false);
  const memoryPages = () => memoryOn() && bool("memorypages", true);
  // places Memory never keeps, whatever you say: money, health, passwords, dating and adult sites; mail, messages and other private
  // apps (AI chats, cloud drives, calendars); sign-in, account, checkout and payment pages; and search results (the pages you open from
  // them are kept instead)
  const MEM_SENSITIVE_HOST =
    /(?:^|\.)(?:[\w-]*bank[\w-]*|[\w-]*creditunion[\w-]*|paypal|venmo|cash|wise|revolut|monzo|chase|wellsfargo|citi|capitalone|americanexpress|amex|discover|schwab|fidelity|vanguard|robinhood|etrade|coinbase|kraken|binance|hsbc|barclays|natwest|lloyds|santander|halifax|nationwide|usbank|pnc|ally|sofi|chime|creditkarma|experian|equifax|transunion|turbotax|intuit|irs|hmrc|mint|ynab|mychart|myhealth[\w-]*|patient[\w-]*|healthrecords?|nhs|webmd|mayoclinic|healthline|drugs|medlineplus|zocdoc|teladoc|goodrx|23andme|1password|bitwarden|lastpass|dashlane|keepersecurity|tinder|bumble|hinge|okcupid|grindr|match|onlyfans|pornhub|xvideos|xhamster|whatsapp|messenger|telegram)\.[a-z.]{2,}$/i;
  const MEM_PRIVATE_APP =
    /^https?:\/\/(?:discord\.com\/channels|app\.slack\.com|[\w-]+\.slack\.com|teams\.(?:microsoft|live)\.com|messages\.google\.com|(?:chat|voice|calendar|contacts|drive|photos|myaccount|gemini)\.google\.com|(?:www\.)?facebook\.com\/messages|(?:www\.)?instagram\.com\/direct|(?:www\.)?(?:x|twitter)\.com\/(?:messages|i\/chat)|(?:www\.)?linkedin\.com\/messaging|chatgpt\.com|chat\.openai\.com|claude\.ai|(?:www\.)?perplexity\.ai|(?:www\.)?icloud\.com|(?:www\.)?dropbox\.com\/home|(?:www\.)?amazon\.[a-z.]+\/(?:gp\/(?:your-account|css|buy)|your-orders|ap\/))/i;
  const MEM_SENSITIVE_PATH =
    /^https?:\/\/(?:accounts?|login|signin|auth|id|sso|secure|myaccount|billing|checkout|pay|payments?)\.|\/(?:login|log-in|signin|sign-in|signup|sign-up|register|auth|oauth2?|sso|password|reset-password|checkout|cart|basket|payment|payments|billing|wallet|account\/(?:security|password|billing))(?:[/?#.]|$)/i;
  const MEM_SEARCH_PAGE =
    /^https?:\/\/(?:www\.)?(?:google\.[a-z.]+\/(?:search|webhp)|bing\.com\/search|duckduckgo\.com\/(?:\?|html)|search\.brave\.com\/search|search\.yahoo\.com\/search|ecosia\.org\/search|kagi\.com\/search|startpage\.com\/)/i;
  // a site you opted out of, and its subdomains
  const memSite = (host) => {
    try {
      return Services.eTLD.getBaseDomainFromHost(host);
    } catch {
      return String(host || "").replace(/^www\./, "");
    }
  };
  const memBlocked = (host, blocked) => !!host && blocked.some((b) => host === b || host.endsWith("." + b));
  function memWorthy(url, blocked = []) {
    if (!/^https?:\/\//i.test(url || "") || LOCAL_RE.test(url)) {
      return false;
    }
    const host = hostOf(url);
    if (!host || /^[\d.]+$|^\[/.test(host)) {
      return false;
    }
    return !(
      MEM_SENSITIVE_HOST.test(host) ||
      MAIL_APP.test(url) ||
      MEM_PRIVATE_APP.test(url) ||
      MEM_SENSITIVE_PATH.test(url) ||
      MEM_SEARCH_PAGE.test(url) ||
      memBlocked(host, blocked)
    );
  }
  // one page, one entry: no #hash and no tracking tags, and a YouTube video by its id (the time it was paused at doesn't matter)
  const memKey = (u) => {
    try {
      const v = ytId(u);
      if (v) {
        return "https://www.youtube.com/watch?v=" + v;
      }
      const x = new URL(u);
      x.hash = "";
      for (const k of [...x.searchParams.keys()]) {
        if (/^(?:utm_|fbclid$|gclid$|mc_|ref$|ref_src$|si$|feature$|pp$|_ga$)/i.test(k)) {
          x.searchParams.delete(k);
        }
      }
      return x.href;
    } catch {
      return String(u || "").split("#")[0];
    }
  };
  const memory = (() => {
    const file = () => PathUtils.join(PathUtils.profileDir, MEM_FILE);
    const tidy = (o) => {
      o = o && typeof o === "object" ? o : {};
      const now = Date.now();
      return {
        v: 1,
        facts: (Array.isArray(o.facts) ? o.facts : []).filter((f) => f && f.id && f.text).slice(-MEM_FACTS),
        // a page you spent a while on or came back to is kept for 30 days; one brief visit for a week
        pages: (Array.isArray(o.pages) ? o.pages : [])
          .filter(
            (p) => p && p.url && (p.last || p.ts || 0) >= now - (memMatters(p) ? MEM_DAYS : MEM_BRIEF_DAYS) * 864e5
          )
          .slice(0, MEM_PAGES),
        blocked: (Array.isArray(o.blocked) ? o.blocked : []).filter((b) => typeof b === "string" && b),
      };
    };
    const read = async () => {
      try {
        return tidy(await IOUtils.readJSON(file()));
      } catch {
        return tidy(null);
      }
    };
    let chain = Promise.resolve();
    // every change reads the file again first, so two windows saving at once don't undo each other
    const change = (fn) => {
      const run = chain.then(async () => {
        const d = await read();
        const out = fn(d);
        try {
          await IOUtils.writeJSON(file(), tidy(d), { tmpPath: file() + ".tmp" });
        } catch (e) {
          console.warn("[Zia] AI sidebar: save memory", e);
        }
        return out;
      });
      chain = run.catch(() => {});
      return run;
    };
    return { read, change };
  })();

