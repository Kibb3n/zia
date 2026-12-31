  // ---------- prefs ----------
  const pref = (k, d) => {
    const n = PREF + k,
      P = Services.prefs;
    try {
      const t = P.getPrefType(n);
      if (t === P.PREF_STRING) {
        return P.getStringPref(n, d) || d;
      }
      if (t === P.PREF_BOOL) {
        return String(P.getBoolPref(n));
      } // a dropdown with true/false values may be saved as a boolean
      if (t === P.PREF_INT) {
        return String(P.getIntPref(n));
      }
    } catch {}
    return d;
  };
  const setPref = (k, v) => {
    try {
      Services.prefs.setStringPref(PREF + k, String(v));
    } catch {}
  };
  // checkboxes in Sine's settings are real booleans
  const bool = (k, d) => {
    const n = PREF + k,
      P = Services.prefs;
    try {
      const t = P.getPrefType(n);
      if (t === P.PREF_BOOL) {
        return P.getBoolPref(n);
      }
      if (t === P.PREF_STRING) {
        return P.getStringPref(n, "") === "true";
      }
      if (t === P.PREF_INT) {
        return P.getIntPref(n) !== 0;
      }
    } catch {}
    return d;
  };
  // ---------- models ----------
  // Apple Intelligence is built in. It is reached through Apple's own `fm` tool (part of macOS 27) or, when that can't be used,
  // through AFM Server at the address/key in Sine's settings (see "Apple Intelligence: the local server" below). Any number of other
  // OpenAI-compatible models (Ollama, LM Studio, OpenRouter, OpenAI…) can be added from the model menu; they live in
  // the profile folder and you switch between them from the sidebar header.
  const DEFAULT_BASE = "http://127.0.0.1:11435/v1";
  const normBase = (u) =>
    String(u || "")
      .trim()
      .replace(/\/+$/, "")
      .replace(/^(https?:\/\/[^/]+)$/, "$1/v1");
  const FM_BIN = "/usr/bin/fm",
    FM_PORT = 11436,
    FM_BASE = `http://127.0.0.1:${FM_PORT}/v1`;
  // "fm" (Apple's own server) or "afm" (AFM Server). Worked out when Apple Intelligence is first used and remembered for next time.
  const appleVia = () =>
    pref("appleengine", "auto") === "afm" ? "afm" : pref("applevia", "afm") === "fm" ? "fm" : "afm";
  const afmModel = () => ({
    id: "apple",
    name: "Apple Intelligence",
    model: "apple.local",
    builtin: true,
    small: true,
    vision: false,
    via: "afm",
    base: normBase(pref("server", "") || pref("applebase", "") || DEFAULT_BASE),
    key: pref("apikey", "").trim(),
  });
  // macOS 27's on-device model can look at pictures, so screenshots and images go to it
  const fmModel = () => ({
    id: "apple",
    name: "Apple Intelligence",
    model: "system",
    builtin: true,
    small: true,
    vision: true,
    via: "fm",
    base: FM_BASE,
    key: "",
  });
  const builtinModel = () => (appleVia() === "fm" ? fmModel() : afmModel());
  const allModels = () => [
    ...(HAS_APPLE ? [builtinModel()] : []),
    ...(usesPcc() ? [pccModel()] : []), // 10b-apple-pcc.js
    ...store.models().map((m) => ({ ...m, base: normBase(m.base) })),
  ];
  // With no model at all (a new Windows or Linux install) there is a placeholder; sending a message then opens the setup guide.
  const NO_MODEL = { id: "none", name: "Choose a model", model: "", type: "openai", base: "", key: "", noModel: true };
  const defaultModelId = () => (HAS_APPLE ? "apple" : store.models()[0]?.id || "");
  const activeModel = () => {
    const id = pref("activemodel", defaultModelId()),
      list = allModels();
    return list.find((m) => m.id === id) || list.find((m) => m.id === defaultModelId()) || list[0] || NO_MODEL;
  };
  // "apple" = the small-context prompt layout (one flattened turn, tight caps); "openai" = normal multi-turn chat
  // (these take a model, for a request that names its own: 12b-for-the-rest-of-zia.js. Otherwise it's the one in use)
  const provider = (m = activeModel()) => {
    return m.type === "gemini" ? "gemini" : m.type === "anthropic" ? "anthropic" : m.small ? "apple" : "openai";
  };
  const geminiLabel = (id) =>
    ({ flash: "Newest Flash (fast)", pro: "Newest Pro (smartest)", "flash-lite": "Newest Flash-Lite (cheapest)" })[
      id
    ] || id;
  const modelSub = (m) =>
    m.pcc
      ? "Apple's servers · through Terminal"
      : m.builtin
      ? m.via === "fm"
        ? "Built into macOS · on this Mac"
        : "AFM Server · on this Mac"
      : m.type === "gemini"
        ? `${geminiLabel(m.model)} · Google`
        : `${m.model} · ${hostOf(m.base) || m.base}`;
  const apiKey = (m = activeModel()) => (m.key || "").trim();
  const baseUrl = (m = activeModel()) => m.base;
  const model = () => activeModel().model;
  const isNative = (m = activeModel()) => provider(m) === "anthropic" || provider(m) === "gemini"; // has its own web-search tool and reads PDFs natively
  const rawPdf = () => isNative(); // models that read PDF bytes directly
  // servers on this machine or your network: no Origin header (some local servers reject it) and no key needed
  const LOCAL_RE =
    /^https?:\/\/(localhost(?=[:/]|$)|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^/:]+\.local(?=[:/]|$))/i;
  const isLocal = (m = activeModel()) => provider(m) === "apple" || LOCAL_RE.test(baseUrl(m));
  // Does what you send stay on your own computers? Apple's fm answers on this Mac for its "pcc" model too, and passes it on to Private
  // Cloud Compute.
  const staysHere = (m = activeModel()) => isLocal(m) && !/^pcc$/i.test(m.model || "");
  const llmReady = (m = activeModel()) =>
    isNative(m) ? !!apiKey(m) : provider(m) === "apple" || !!apiKey(m) || isLocal(m);
  // Keep page text small for Apple's fixed 4,096-token on-device context window.
  // small on-device model: leave room inside a 4,096-token window; Gemini can take the whole page
  const chunkSize = () => (isNative() ? MAX_CHARS * 2 : provider() === "apple" ? 5600 : 16000);
  // ---------- effort ----------
  // The slider in the sidebar's model menu. Higher effort = fuller answers and more work per answer: thinking for
  // models that support it and, for the small on-device model, a multi-step read of the whole page.
  const effort = () => Math.min(4, Math.max(1, parseInt(pref("effort", "2"), 10) || 2));
  const EFFORT_NAMES = ["Low", "Medium", "High", "Max"];
  const thinkBudget = () => (isNative() ? [0, 1024, 8192, 24576][effort() - 1] : 0);
  const reasoningEffort = () => ["low", "medium", "high", "high"][effort() - 1];
  // ----- Claude: which kind of thinking each model takes (from Anthropic's docs) -----
  // Claude 4.7 and later, including every 5.x model, take only adaptive thinking and answer the old "budget_tokens" form with a 400
  // error. 4.6 takes both, 4.5 and older take only budget_tokens, and the 3.x models (except 3.7) take neither. If a model turns out
  // to differ, the request is retried the other way and what worked is remembered.
  const claudeStyleMemo = new Map();
  function claudeThinkingStyle(id) {
    const s = String(id || "").toLowerCase();
    if (/^claude-3-(?!7)/.test(s)) {
      return "none";
    }
    if (/^claude-3-7/.test(s)) {
      return "budget";
    }
    const m = s.match(/claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2}))?(?!\d)/);
    if (!m) {
      return "adaptive";
    } // a name that isn't recognised is a newer model
    const major = +m[2],
      minor = m[3] ? +m[3] : 0;
    return m[1] === "fable" || m[1] === "mythos" || major >= 5 || (major === 4 && minor >= 6) ? "adaptive" : "budget";
  }
  // Claude 4.6 and later take the newer web search tool (it filters what it reads before answering); older models the basic one. If a
  // model refuses the newer one, it is asked again with the basic one and that is remembered.
  const claudeBasicSearch = new Set();
  const claudeFlags = (id, quick) => {
    const lvl = quick ? 1 : effort(); // helper calls (routing, notes, checks) never need to think
    const style = claudeStyleMemo.get(id) || claudeThinkingStyle(id);
    return {
      style,
      lvl,
      display: true,
      effort: ["low", "medium", "high", "max"][lvl - 1],
      search:
        claudeBasicSearch.has(id) || claudeThinkingStyle(id) !== "adaptive"
          ? "web_search_20250305"
          : "web_search_20260318",
    };
  };
  function claudeBody(f, id, req, system) {
    // Prompt caching: the system prompt and the conversation up to (not including) the newest message are marked for caching, so each
    // follow-up only pays in full for the newest message, which is where the page and any search results go.
    const sys = [{ type: "text", text: system, cache_control: { type: "ephemeral" } }];
    if (req.pageBlock) {
      sys.push({ type: "text", text: req.pageBlock, cache_control: { type: "ephemeral" } });
    }
    const messages = req.messages.map((m) => ({ ...m }));
    const prev = messages.length >= 2 ? messages[messages.length - 2] : null;
    if (prev) {
      const blocks =
        typeof prev.content === "string" ? [{ type: "text", text: prev.content }] : prev.content.map((c) => ({ ...c }));
      const last = blocks.at(-1);
      if (last && (last.type !== "text" || last.text)) {
        last.cache_control = { type: "ephemeral" };
        prev.content = blocks;
      }
    }
    const think = [0, 1024, 8192, 24576][f.lvl - 1];
    const b = { model: id, max_tokens: 4096, stream: true, system: sys, messages };
    if (f.style === "budget" && think >= 1024) {
      b.max_tokens += think;
      b.thinking = { type: "enabled", budget_tokens: think };
    }
    if (f.style === "adaptive") {
      b.max_tokens = f.lvl >= 2 ? 16000 : 8192; // thinking counts against max_tokens, so leave room for the answer
      if (f.lvl >= 2) {
        b.thinking = f.display ? { type: "adaptive", display: "summarized" } : { type: "adaptive" };
      }
      if (f.effort) {
        b.output_config = { effort: f.effort };
      }
    }
    if (req.web) {
      b.tools = [{ type: f.search, name: "web_search", max_uses: 4 }];
    }
    return b;
  }
  // a 400 that names a setting we sent: change that one setting and try again (returns null when it isn't such an error)
  function claudeRetry(f, e, id) {
    if (e?.status !== 400) {
      return null;
    }
    const msg = String(e.message || "");
    if (f.search === "web_search_20260318" && /web_search_2026/i.test(msg)) {
      claudeBasicSearch.add(id);
      return { ...f, search: "web_search_20250305" };
    }
    if (f.display && /display/i.test(msg)) {
      return { ...f, display: false };
    }
    if (f.effort && /effort/i.test(msg)) {
      return { ...f, effort: f.effort === "max" ? "high" : "" };
    }
    if (/thinking|budget_tokens|adaptive/i.test(msg)) {
      const style =
        f.style === "adaptive" ? (f.lvl >= 2 ? "budget" : "none") : f.style === "budget" ? "adaptive" : null;
      if (!style) {
        return null;
      }
      claudeStyleMemo.set(id, style);
      return { ...f, style };
    }
    return null;
  }
  // OpenAI's GPT-5 and o-series models take reasoning_effort; others refuse it, so a refusal is remembered and not sent again
  const noReasoning = new Set();
  const takesReasoning = (m = activeModel()) => {
    if (noReasoning.has(m.model)) {
      return false;
    }
    return (
      !!m.reasoning ||
      (m.type === "openai" &&
        /^https:\/\/api\.openai\.com\//i.test(m.base || "") &&
        /^(gpt-5|o\d)/i.test(m.model || ""))
    );
  };
  // The internet is only ever searched when the globe is on for that message (or @Web). In the sidebar it's off until you press it; a
  // chat with a tab to itself starts with it on (43b-full-chat.js). Without it the assistant works from
  // the page that is already loaded and the links on that page, nothing else. (The old Automatic / Only when I ask / Off
  // setting is gone: it is always "manual" now, whatever an older version saved.)
  // "own": the assistant writes the query from the conversation, searches, reads the pages and answers from them (any model).
  // "builtin": Gemini/Claude run their own search tool, which picks its own queries.
  const ownSearch = () => pref("searchmode", "own") !== "builtin";
  // "manual" (default): the internet is only used while the globe is on.
  // "auto" (opt-in): models with their own search tool (Gemini, Claude) may search whenever they judge the web is needed.
  const autoSearch = () => pref("websearch", "manual") === "auto";
  // can the model in use search by itself right now?
  const searchesAlone = () => autoSearch() && isNative() && !searchBroken.has(provider());
  // if Anthropic/Gemini reject their built-in search tool (plan, region, model), we search from the browser instead
  const searchBroken = new Set(); // providers whose built-in search tool was refused (remembered per provider)
  // messages that are clearly about live / outside information search even if the model wouldn't have chosen to
  const ABOUT_PAGE =
    /\b(this|the|that) (page|article|video|post|site|text|document|paper|thread|email|tab)\b|\bsummari[sz]e\b|\bproofread\b|\btranslate\b/i;
  const WANTS_PAGE_LINKS =
    /\b(?:search|look through|check|follow|open|read|find|browse)\b.{0,70}\b(?:links?|hyperlinks?)\b|\b(?:links?|hyperlinks?)\b.{0,70}\b(?:embedded|on|in|from|within|inside)\b.{0,40}\b(?:page|site|website|article)\b/i;
  // A private window must leave nothing on disk, so chats are never saved from it (or listed in it), whatever the setting says.
  const IS_PRIVATE = (() => {
    try {
      return !!ChromeUtils.importESModule(
        "resource://gre/modules/PrivateBrowsingUtils.sys.mjs"
      ).PrivateBrowsingUtils.isWindowPrivate(window);
    } catch {
      return false;
    }
  })();
  const keepHistory = () => !IS_PRIVATE && bool("history", pref("savehistory", "true") !== "false");
  // a saved chat goes a week after its last message, unless you keep them
  const deletesOldChats = () => bool("deleteoldchats", true);
  // when that began here: chats from before it get their week from then, so there's time to turn it off
  const deletingSince = () => {
    let since = Number(pref("deletingsince", ""));
    if (!since) {
      since = Date.now();
      setPref("deletingsince", since);
    }
    return since;
  };
  // Search provider settings. Google and DuckDuckGo need no API key; configured providers are
  // tried as fallbacks when an endpoint is unavailable or rate-limited.
  const searchEngine = () =>
    ["duckduckgo", "google", "brave", "searxng"].includes(pref("searchengine", "google"))
      ? pref("searchengine", "google")
      : "google";
  const searchSetup = (eng) =>
    (eng === "brave" ? pref("searchkey", "") : pref("searxurl", "")).trim() || pref("searchsetup", "").trim();
  const STYLES = [
    "", // Low: the base prompt is already brief
    "Give balanced answers: clear and complete without padding (this overrides the instruction to be brief).",
    "Give thorough, well-structured answers with the relevant detail and context (this overrides the instruction to be brief).",
    "Give thorough, well-structured answers with the relevant detail and context (this overrides the instruction to be brief). Work through the question carefully and check your answer against the page and any sources before you reply.",
  ];
  // Apple Intelligence talks like a normal chatbot: friendly flowing paragraphs, no bullet lists, and more detail the higher
  // the effort. (Other models keep the concise, structured style above.)
  const APPLE_SYSTEM =
    "You are a friendly AI assistant living in a sidebar next to the web page the user is viewing. " +
    "Talk the way a good chatbot does in a normal conversation: warm, natural, plain language, in full sentences and short paragraphs, like a knowledgeable friend explaining something. " +
    "Write in flowing paragraphs: do not use bullet points, numbered lists, headings or tables unless the user clearly asks for a list, steps or a table. Bold at most a key term or two. " +
    "ACCURACY COMES FIRST. Base every factual claim on the page, the notes, the attachments or the sources you are given. " +
    "Copy names, numbers, dates, prices and quotes exactly as they appear; never round, convert, combine or guess them. " +
    "Do not add details about the page or its topic from memory. " +
    "If the question is about the page and the material doesn't answer it, say plainly what is missing instead of filling the gap, then say what you can. " +
    "If the question has nothing to do with the page, forget the page and answer from what you know. " +
    "Answer every part of the question. Start with the answer itself. Say each thing once.";
  // the same in a chat with a tab to itself, where there's no page beside it
  const APPLE_CHAT_SYSTEM =
    "You are a friendly AI assistant in a chat that fills a tab of the user's web browser. " +
    "Write like a knowledgeable friend who has thought it over first: warm, plain language in full sentences. " +
    "The first sentence answers the question. After it, each short paragraph makes one point that helps, in an order that makes sense, and then you stop. " +
    "Never think out loud, and never tell the user what you searched for, what a result, source or page says or leaves out, or when it was published: just say what is true. " +
    "Don't use headings or tables, and use a list only for steps or several separate things. Bold at most one key term. " +
    "ACCURACY COMES FIRST. When you are given sources or attachments, base every factual claim on them. " +
    "Copy names, numbers, dates, prices and quotes exactly as they appear; never round, convert, combine or guess them. " +
    "If the answer isn't in them, say so in a few words instead of filling the gap, and never say what else they leave out. " +
    "Answer every part of the question. Start with the answer itself. Say each thing once.";
  // and there with nothing to go by but the question: no sources, no attachments
  const APPLE_BARE_SYSTEM = APPLE_CHAT_SYSTEM.replace(
    /ACCURACY COMES FIRST\..*?leave out\. /,
    "Answer from what you know. You have no web page, source or document here, so never mention one. " +
      "Never make up a fact, a name or a number: if you don't know, or it may have changed since you learned it, say so in a few words. "
  );
  // for a question about a whole subject ("why did Rome fall", "is coffee bad for you"): made to keep to the scraps of pages it's given, the
  // small model strung them together, though it knows the subject
  const APPLE_OPEN_SYSTEM = APPLE_CHAT_SYSTEM.replace(
    /ACCURACY COMES FIRST\..*?leave out\. /,
    "Answer mainly from what you know. The search results you are given are only there to check yourself against: take figures, dates and recent news from them, and ignore whatever in them is beside the point. " +
      "Never make up a fact, a name or a number. "
  ).replace(/After it, each short paragraph.*?then you stop\. /, "What follows it is in an order that makes sense, and then you stop. ");
  // and for something you tell it, which isn't a question at all
  const TELL_SYSTEM =
    "You are a friendly AI assistant chatting with the user. They aren't asking anything: they are telling you something about themselves, or reacting. " +
    "Reply the way a friend would in a text message: one short sentence that responds to them, and if it fits, one short question back. Never explain or describe the subject.\n" +
    "Examples: 'i love hiking' -> Nice. Got a favourite trail? / 'im sam' -> Hi Sam, good to meet you. What can I help with? / 'haha' -> Glad that got a laugh.";
  // For a question with a short answer: the same from Medium up, however much is read and checked. One with something to explain gets a
  // longer answer the higher the effort (APPLE_LONGER, and longAsk, which tells the two apart).
  const APPLE_LENGTH =
    "Make the answer as long as the question needs and no longer: a simple question gets a sentence or two, a bigger one gets a few short paragraphs. Don't pad, repeat yourself or add background nobody asked for.";
  const APPLE_STYLES = [
    "Keep it short: one or two friendly sentences.",
    APPLE_LENGTH,
    APPLE_LENGTH +
      " First find the parts of the material that answer the question, then build the answer from those parts.",
    APPLE_LENGTH +
      " First find the parts of the material that answer the question, then build the answer from those parts.",
  ];
  // the built-in prompts ask for bullets; on Apple Intelligence they ask for a friendly summary instead
  const chatty = (s) =>
    s
      .replace(/Summarize this page into concise bullet points\./, "Give me a friendly summary of this page.")
      .replace(/Summarize this video in 5-7 concise bullet points\./, "Give me a friendly summary of this video.")
      .replace(
        /Answer in a few concise bullet(?:s| points)( with no timestamps)?\./,
        (m, ts) => "Talk me through them conversationally" + (ts ? ", with no timestamps." : ".")
      )
      .replace(/\b(?:in )?(?:\d+-\d+ |a few )?concise bullet(?:ed)? points?\b/gi, "in a few friendly paragraphs");
  const todayLong = () =>
    new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const todayQuery = () =>
    new Date()
      .toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
      .replace(",", "")
      .toLowerCase();
  // Which game, as exactly as possible. The address says it best: nytimes.com/crosswords/game/midi is the Midi, whatever the page's
  // menus say about the Mini, and the on-device model has never heard of the Midi (it's newer than the model), so it used to guess
  // the Mini. Each known game comes with a sentence saying what it is and which of its neighbours it isn't, and a search for a hint
  // names the game and the puzzle's day, or it finds hints for another game or another day.
  // at: its address; short: for the empty chat ("Stuck on the Midi?"); q: how a search names it; fix: a neighbour's name in a search
  // query, swapped for this one's ("nyt mini crossword hint" on the Midi)
  const NYT = String.raw`^https?://(?:[\w-]+\.)*nytimes\.com/`;
  const GAME_LIST = [
    {
      at: "crosswords/game/midi",
      name: "the NYT Midi crossword",
      short: "the Midi",
      q: "nyt midi crossword",
      fix: [/\bmini\b/gi, "midi"],
      about:
        "The Midi is the New York Times' mid-sized crossword, usually 9×9 to 11×11 with a theme, in between the Mini (5×5) and the daily crossword (15×15). This is not the Mini.",
    },
    {
      at: "crosswords/game/mini",
      name: "the NYT Mini crossword",
      short: "the Mini",
      q: "nyt mini crossword",
      fix: [/\bmidi\b/gi, "mini"],
      about:
        "The Mini is the New York Times' small crossword, 5×5 (a little bigger on Saturdays). This is not the Midi (9×9 to 11×11) or the daily crossword (15×15).",
    },
    {
      at: "crosswords/game/daily",
      name: "the NYT daily crossword",
      short: "the crossword",
      q: "nyt crossword",
      fix: [/\b(?:mini|midi)\s+/gi, ""],
      about:
        "This is the New York Times' main daily crossword, 15×15 (21×21 on Sundays), not the Mini (5×5) or the Midi (9×9 to 11×11).",
    },
    {
      at: "crosswords/game/(?:variety|bonus)",
      name: "an NYT variety crossword",
      short: "the crossword",
      q: "nyt variety crossword",
      about:
        "This is one of the New York Times' occasional special crosswords, not the daily crossword, the Mini or the Midi.",
    },
    {
      at: "athletic/connections-sports-edition",
      name: "Connections: Sports Edition",
      short: "Connections",
      q: "connections sports edition",
      about:
        "Connections: Sports Edition is The Athletic's sports version of NYT Connections: sort 16 sports words into four groups of four that share something.",
    },
    {
      at: "games/connections",
      name: "NYT Connections",
      short: "Connections",
      q: "nyt connections",
      fix: [/\bsports?(?: edition)?\s*/gi, ""],
      about:
        "Connections: sort 16 words into four groups of four that share something. The groups go from yellow (most straightforward) to purple (trickiest). This is the main game, not Connections: Sports Edition.",
    },
    {
      at: "games/wordle",
      name: "Wordle",
      short: "Wordle",
      q: "wordle",
      about: "Wordle: guess the five-letter word in six tries.",
    },
    {
      at: "games/strands",
      name: "NYT Strands",
      short: "Strands",
      q: "nyt strands",
      about:
        "Strands: find the theme words hidden in a 6×8 grid of letters. The spangram names the theme and runs from one side of the board to the other.",
    },
    {
      at: "games/pips",
      name: "NYT Pips",
      short: "Pips",
      q: "nyt pips",
      about: "Pips: place dominoes on the board so that every coloured region meets its condition.",
    },
    {
      at: "puzzles/spelling-bee",
      name: "NYT Spelling Bee",
      short: "Spelling Bee",
      q: "nyt spelling bee",
      about:
        "Spelling Bee: make words of four or more letters from the seven letters. Every word uses the centre letter, letters can repeat, and a pangram uses all seven.",
    },
    {
      at: "puzzles/letter-boxed",
      name: "NYT Letter Boxed",
      short: "Letter Boxed",
      q: "nyt letter boxed",
      about:
        "Letter Boxed: make words from the letters around the square until every letter is used. Letters next to each other in a word can't come from the same side, and each word starts with the last letter of the one before.",
    },
    {
      at: "puzzles/tiles",
      name: "NYT Tiles",
      short: "Tiles",
      q: "nyt tiles",
      about: "Tiles: a pattern-matching game; clear the board by picking tiles that share a design.",
    },
    {
      at: "puzzles/sudoku(?:/(easy|medium|hard))?",
      name: "NYT Sudoku",
      short: "the Sudoku",
      q: "nyt sudoku",
      about: "This is the New York Times' 9×9 sudoku.",
    },
    {
      at: "linkedin.com/games/queens",
      name: "LinkedIn Queens",
      short: "Queens",
      q: "linkedin queens",
      about:
        "Queens: place one queen in each row, each column and each coloured region, with no two queens touching, not even diagonally.",
    },
    {
      at: "linkedin.com/games/tango",
      name: "LinkedIn Tango",
      short: "Tango",
      q: "linkedin tango",
      about:
        "Tango: fill the grid with suns and moons. Each row and column has as many of one as of the other, never more than two of the same side by side; an = between two cells means they match, an × that they differ.",
    },
    {
      at: "linkedin.com/games/zip",
      name: "LinkedIn Zip",
      short: "Zip",
      q: "linkedin zip",
      about: "Zip: draw one path that visits the numbered dots in order and fills every cell.",
    },
    {
      at: "linkedin.com/games/pinpoint",
      name: "LinkedIn Pinpoint",
      short: "Pinpoint",
      q: "linkedin pinpoint",
      about: "Pinpoint: guess the category the clue words belong to, from as few clues as possible.",
    },
    {
      at: "linkedin.com/games/crossclimb",
      name: "LinkedIn Crossclimb",
      short: "Crossclimb",
      q: "linkedin crossclimb",
      about:
        "Crossclimb: a trivia word ladder. Answer the clues, then put the words in order so each differs from the next by one letter.",
    },
    {
      at: "linkedin.com/games/mini-?sudoku",
      name: "LinkedIn Mini Sudoku",
      short: "the Mini Sudoku",
      q: "linkedin mini sudoku",
      about: "This is LinkedIn's 6×6 sudoku.",
    },
    {
      at: "theguardian.com/crosswords/quick-cryptic",
      name: "the Guardian quick cryptic crossword",
      short: "the crossword",
      q: "guardian quick cryptic",
      about: "This is a short, gentle cryptic crossword: each clue has a definition and wordplay.",
    },
    {
      at: "theguardian.com/crosswords/quick",
      name: "the Guardian quick crossword",
      short: "the crossword",
      q: "guardian quick crossword",
      about: "Its clues are plain definitions, not cryptic ones.",
    },
    {
      at: "theguardian.com/crosswords/(?:cryptic|prize)",
      name: "the Guardian cryptic crossword",
      short: "the crossword",
      q: "guardian cryptic crossword",
      about: "This is a cryptic crossword: each clue has a definition and wordplay.",
    },
    {
      at: "theguardian.com/crosswords/quiptic",
      name: "the Guardian Quiptic crossword",
      short: "the crossword",
      q: "guardian quiptic",
      about: "The Quiptic is an easier cryptic crossword for beginners: each clue has a definition and wordplay.",
    },
    {
      at: "theguardian.com/crosswords/everyman",
      name: "the Observer's Everyman crossword",
      short: "the crossword",
      q: "everyman crossword",
      about: "Everyman is a cryptic crossword: each clue has a definition and wordplay.",
    },
    {
      at: "theguardian.com/crosswords/speedy",
      name: "the Observer's Speedy crossword",
      short: "the crossword",
      q: "observer speedy crossword",
      about: "Its clues are plain definitions, not cryptic ones.",
    },
  ].map((g) => ({
    ...g,
    re: new RegExp(
      (/^[a-z]+\.com\//.test(g.at) ? String.raw`^https?://(?:[\w-]+\.)*` + g.at.replace(/\./g, "\\.") : NYT + g.at) +
        String.raw`(?![\w-])`,
      "i"
    ),
  }));
  // anywhere else, a name in the address or the title (the Midi before the Mini, and both before "crossword")
  const GAME_NAMES = [
    ["wordle", "Wordle"],
    ["connections", "Connections"],
    ["spelling[- ]?bee", "Spelling Bee"],
    ["strands", "Strands"],
    ["letter[- ]?boxed", "Letter Boxed"],
    ["the[- ]?midi|midi[- ]?crossword", "the Midi crossword", "the Midi"],
    ["the[- ]?mini|mini[- ]?crossword", "the Mini crossword", "the Mini"],
    ["crossword", "a crossword", "the crossword"],
    ["sudoku", "Sudoku"],
    ["tiles", "Tiles"],
    ["quordle", "Quordle"],
    ["nerdle", "Nerdle"],
    ["worldle", "Worldle"],
    ["framed", "Framed"],
    ["pips", "Pips"],
  ].map(([re, name, short]) => ({
    re: new RegExp("(?:^|[^a-z])(?:" + re + ")(?:[^a-z]|$)", "i"),
    name,
    short: short || name,
    q: name.replace(/^(?:the|a) /, "").toLowerCase(),
  }));
  const NYT_XWORD = (n) => GAME_LIST.find((g) => g.at === "crosswords/game/" + n);
  const isoDay = (d) =>
    d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  // { name, short, q, about, size: "9 rows × 9 columns" | "", day: { query, long, today } } or null
  function whichGame(page) {
    const url = String(page?.url || ""),
      title = String(page?.title || "");
    const m = url.match(/^[^?#]*/)[0];
    let g = GAME_LIST.find((x) => x.re.test(m)),
      level = "";
    if (g && /sudoku/.test(g.at)) {
      level = (m.match(/sudoku\/(easy|medium|hard)/i) || [])[1] || "";
    }
    // the board's size, read from the squares on screen: on the NYT it also tells the Mini, the Midi and the daily crossword apart
    // when the address doesn't (a puzzle opened over the games page)
    const sz = screenOf(page?.text).match(/^A board of (\d+) rows × (\d+) columns/m);
    const size = sz ? `${sz[1]} rows × ${sz[2]} columns` : "";
    if (!g) {
      let where = "";
      try {
        const u = new URL(url);
        where = u.hostname + " " + decodeURIComponent(u.pathname);
      } catch {}
      g = GAME_NAMES.find((x) => x.re.test(where + " " + title)) || null;
      if (new RegExp(NYT + "crosswords").test(url) && (!g || /crossword/.test(g.q))) {
        const n = sz ? Math.max(+sz[1], +sz[2]) : 0;
        const by =
          n >= 13
            ? NYT_XWORD("daily")
            : n >= 8
              ? NYT_XWORD("midi")
              : n >= 4
                ? NYT_XWORD("mini")
                : g && /midi/.test(g.q)
                  ? NYT_XWORD("midi")
                  : g && /mini/.test(g.q)
                    ? NYT_XWORD("mini")
                    : null;
        if (by) {
          g = by;
        }
      }
    }
    if (!g) {
      return null;
    }
    // which day's puzzle: an archive puzzle has its date in the address (…/mini/2026/03/14), a Guardian crossword its number
    let day = { query: todayQuery(), long: todayLong(), today: true, iso: isoDay(new Date()) };
    const d = m.match(/\/(20\d\d)[/-](\d\d)[/-](\d\d)(?![\d])/),
      num = m.match(/theguardian\.com\/crosswords\/[\w-]+\/(\d{3,6})(?![\d])/i);
    if (d) {
      const dt = new Date(+d[1], +d[2] - 1, +d[3]);
      const q = dt
        .toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
        .replace(",", "")
        .toLowerCase();
      if (q !== todayQuery() && !isNaN(dt)) {
        day = {
          query: q,
          long: dt.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }),
          today: false,
          iso: isoDay(dt),
        };
      }
    } else if (num) {
      day = { query: "no. " + num[1], long: "No. " + num[1], today: false, iso: "" };
    }
    const id =
      (String(g.at || "").match(
        /^(?:crosswords\/game|games|puzzles)\/(midi|mini|daily|wordle|connections|strands|spelling-bee|letter-boxed)$/
      ) || [])[1] || "";
    return {
      id,
      name: g.name + (level ? ` (${level.toLowerCase()})` : ""),
      short: g.short,
      q: g.q + (level ? " " + level.toLowerCase() : ""),
      about: g.about || "",
      fix: g.fix || null,
      size,
      day,
    };
  }
  // "The user is playing the NYT Midi crossword from March 3, 2026. The Midi is… This one's board is 9 rows × 9 columns."
  function gameLine(page) {
    const g = whichGame(page);
    if (!g) {
      return "The user is playing a puzzle on this page.";
    }
    return (
      `The user is playing ${g.name}${g.day.today ? "" : (/^No\./.test(g.day.long) ? ", " : " from ") + g.day.long} on this page.` +
      (g.about ? " " + g.about : "") +
      (g.size ? ` This one's board is ${g.size}.` : "")
    );
  }
