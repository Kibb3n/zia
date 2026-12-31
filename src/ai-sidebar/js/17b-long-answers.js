  // ----- longer answers on the small on-device model -----
  // Everything here is measured on the smallest of Apple's models, AFM 3 Core on an M1: a window of 4,096 tokens for the request and
  // the answer together. A newer Mac's bigger model or window does the same with room to spare.
  // Told to write at length in one go, that model gets vague, then says the same paragraphs over again until the window is full. So a long
  // answer is planned first and written a part at a time. Each part is a request of its own, with the whole window to itself and the
  // passages of the page that are about that part.

  // A fact is answered in a sentence whatever the effort. For a question with something to explain, effort sets how much.
  const APPLE_LONGER = [
    "",
    "Give this a full answer of three or four paragraphs, 200 to 250 words in all. Explain how and why, not only what, with the details and examples that matter. Don't pad or repeat yourself.",
    "Give this a thorough answer of five or six full paragraphs, about 400 words in all. Cover the background, how it works or why it happened, the details and examples that matter, and what follows from it. Develop each point in several sentences before the next. Don't pad or repeat yourself.",
  ];
  APPLE_LONGER.push(APPLE_LONGER[2]); // Max writes in parts; this is for when it can't
  const DETAIL_ASK =
    /\b(?:in (?:more |great(?:er)? |full |lots of )?(?:detail|depth)|in-depth|more detail|detailed|thorough(?:ly)?|comprehensive(?:ly)?|at length|long(?:er)? (?:answer|version|explanation|essay|summary|report|article)|elaborate|go deeper|deep dive|expand on|tell me (?:more|everything|all) about|everything about)\b/i;
  const BRIEF_ASK =
    /\b(?:(?:brief|short|quick|concise)(?:er)? (?:answer|summary|version|explanation|overview|one|look)|briefly|concise(?:ly)?|(?:be|keep it) (?:brief|short|quick)|bullet(?:s|ed| points?)?|(?:in|as|make) (?:a |me a )?table|flash ?cards?|quiz|key moments|eli5|in (?:one|a|two|three|a few|a couple of) (?:sentences?|words?|lines?)|one[- ](?:liner|line|sentence|word)|tl;?dr|yes or no|just (?:tell|give) me)\b/i;
  const BIG_ASK =
    /^\s*(?:(?:and|so|but|ok(?:ay)?|hey|hi|please|can you|could you|would you|(?:tell|show) me(?= (?:why|how)\b))[\s,]+)*(?:why\b|how\b(?! (?:many|much|old|tall|far|long|big|often|fast|heavy|high|deep|hot|cold|late|soon|so|come)\b)|explain\b|describe\b|discuss\b|compare\b|analy[sz]e\b|teach me\b|walk me through\b|help me understand\b|tell me (?:(?:more|all|everything|a lot|a bit) )?about\b|(?:what|whats|what['’]s) (?:is |are |was |were )?(?:the )?(?:causes?|happen(?:s|ed)|benefits|effects|risks|pros|difference|impact|role|history|significance|importance|reasons?|meaning)\b|what (?:is|are|was|were) (?!the\b|my\b|your\b|his\b|her\b|their\b|our\b|its?\b|this\b|that\b|these\b|those\b|there\b|you\b|we\b|they\b)[^'’\d]+$|what (?:does|do|did) .+ (?:mean|do|work)\b|pros and cons\b)/i;
  const HOW_TO = /\bhow (?:to|(?:do|can|could|should|would) (?:i|we|you))\b/i;
  const SUMS_UP = /\b(?:summari[sz]e|summary|overview)\b/i;
  // something long to be written, about a subject (not a reply, or a change to something already there)
  const LONG_PIECE = /\b(?:essay|report|article|guide|blog post|explainer|biography)\b/i;
  const NOT_A_PIECE =
    /\b(?:reply|respond|response|comment|e-?mail|message|rewrite|re-?word|rephrase|shorten|condense|translate|proofread|headline|title|caption|(?:the|this|that|my) (?:essay|report|article|guide|blog post|explainer|biography))\b/i;
  // Is there enough to a message for a long answer (big), and is it best written in parts (parts: how many)?
  // page: the page's text and kind, when the question is about it
  function longAsk(m, { page = "", kind = "" } = {}) {
    const no = { big: false, parts: 0 };
    const text = chatty(m?.content || "").trim(),
      lvl = effort();
    if (
      !text ||
      lvl <= 1 ||
      m.manage ||
      m.formats?.length ||
      BRIEF_ASK.test(text) ||
      isFoodAsk(text) ||
      wantsThings(text) ||
      (m.refs || []).some((r) => r.kind === "image")
    ) {
      return no;
    }
    const words = Number((text.match(/\b(\d[\d,]{2,4})[- ]words?\b/i) || [])[1]?.replace(/,/g, "") || 0),
      piece = isWriting(m) && LONG_PIECE.test(text) && !NOT_A_PIECE.test(text),
      sums = SUMS_UP.test(text) && wholePageTask(m),
      detail = DETAIL_ASK.test(text) || words >= 350;
    if ((words && words < 350) || (!piece && (isWriting(m) || nothingToLookUp(text) || (m.fromSkill && !sums)))) {
      return no;
    }
    if (!(piece || sums || detail || ((BIG_ASK.test(text) || isOpenAsk(text)) && (/\bexplain\b/i.test(text) || text.split(/\s+/).length >= 3)))) {
      return no;
    }
    // Pages with a shape of their own (a shop, an email, a sheet) are answered from it, and steps to follow or a verdict aren't an essay.
    // Nor is a short page worth a summary longer than itself.
    const plain = ["", "thread", "video", "pdf", "gdoc", "code", "notion", "issue"].includes(kind),
      whole = !HOW_TO.test(text) && (!JUDGING.test(text) || /\bpros and cons\b/i.test(text));
    if (!plain || !whole || (lvl < 4 && !detail) || (page && page.length < (sums ? 6000 : 2500))) {
      return { big: true, parts: 0 };
    }
    const n = words ? Math.round(words / 130) : lvl >= 4 ? 5 : 4;
    return { big: true, parts: Math.min(8, Math.max(3, sums ? Math.min(n, Math.round(page.length / 2500)) : n)) };
  }

  const PLAN_SYSTEM = (n) =>
    "You plan a long, thorough answer that is written one part at a time. Reply with only the headings of its parts, one per line, in the order they should come: " +
    `${n} headings of 2 to 6 plain words each. ` +
    "Each heading covers a different part of the subject, so that nothing is said twice, and together they answer the request in full. Be specific to this subject. " +
    "Each is a name for its part, not a sentence, and no two could hold the same facts. No introduction, conclusion, summary or timeline, no numbering, no formatting, nothing else.";
  const PART_SYSTEM =
    "You are a knowledgeable, friendly writer, writing one part of a longer answer. Write in plain, clear language, in full sentences and flowing paragraphs, in your own words. " +
    "Explain how and why, not just what, and say what follows from it. Never pad, never sum up at the end, never announce what you are about to say, and never mention parts, sources, the material or the page. ";
  // (asked for names and dates, it made up a governor of Hispania; asked only for what's certain, it had nothing to say)
  const PART_KNOWN =
    "Answer from what you know. Be specific: use the real terms, events and causes that this subject is known for, and explain each one. No made-up scenarios. " +
    "Give a name, date or number only when it's famous and you're certain of it. ";
  const PART_GIVEN =
    "Take every fact only from the material you are given, and copy names, numbers and dates exactly. If the material says little about this part, write little. ";
  const PART_OPEN = "Take figures, dates and recent news only from the search results, and ignore whatever in them is beside the point. ";
  // what each request asks for, after the material and the request itself
  const partTell = (part) =>
    part.kind === "plan"
      ? `\n\nWrite only the ${part.n} headings, one per line.`
      : part.kind === "open"
        ? "\n\nWrite only the opening of the answer: two or three sentences that answer the request directly and give the main point, without details, figures or examples. The rest comes later."
        : `\n\nThe parts of the answer: ${part.heads.join("; ")}.\n\nWrite only the part “${part.title}”, in 100 to 160 words. Leave everything else to the other parts. Don't write a heading.`;
  const PART_MOST = 1500; // characters: it sometimes copies a whole section of the page out instead
  function planHeads(raw, n) {
    const seen = new Set();
    return String(raw || "")
      .split("\n")
      .map((l) =>
        l
          .replace(/[*#_`"“”]/g, "")
          .replace(/^\s*(?:[-•–]|\d+[.)])\s*/, "")
          .replace(/[:.\s]+$/, "")
          .trim()
      )
      .filter((l) => {
        const k = l.toLowerCase();
        return l.length > 2 && l.length <= 70 && !/^(?:introduction|conclusion|summary|overview)$/.test(k) && !seen.has(k) && seen.add(k);
      })
      .slice(0, n);
  }

  // ----- an answer that goes round in circles, or stops short -----
  const sentencesOf = (text) => {
    const out = [];
    for (const m of String(text).matchAll(/[^.!?。！？\n]+(?:[.!?。！？]+["”’)]*|\n|$)/g)) {
      const key = m[0].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (key) {
        out.push({ at: m.index, end: m.index + m[0].length, key });
      }
    }
    return out;
  };
  // Where a text starts saying what it has already said (two sentences in a row, word for word), or -1. The last sentence may still be
  // being written, so it doesn't count.
  function loopStart(text) {
    const all = sentencesOf(text).slice(0, -1),
      seen = new Set();
    for (const [i, s] of all.entries()) {
      const next = all[i + 1];
      if (next && s.key.length >= 30 && next.key.length >= 30 && seen.has(`${s.key}|${next.key}`)) {
        return s.at;
      }
      if (i) {
        seen.add(`${all[i - 1].key}|${s.key}`);
      }
    }
    return -1;
  }
  // A new part without the sentences that are in the parts before it already: word for word, or near enough (two parts that draw on the
  // same passage tell it twice, a word or two apart).
  function withoutRepeats(text, before) {
    const wordsOf = (s) => new Set(s.key.split(" ").filter((w) => w.length > 3)),
      said = sentencesOf(before).map(wordsOf);
    const again = (s) => {
      const mine = wordsOf(s);
      return mine.size >= 6 && said.some((o) => [...mine].filter((w) => o.has(w)).length >= mine.size * 0.8);
    };
    let out = "",
      from = 0;
    for (const s of sentencesOf(text)) {
      if (again(s)) {
        out += text.slice(from, s.at);
        from = s.end;
      }
    }
    return (out + text.slice(from)).replace(/ {2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }
  const inFence = (t) => (String(t).match(/^\s*```/gm) || []).length % 2 === 1;
  // up to its last whole sentence, or its last whole word when that would lose a lot
  function toLastSentence(text) {
    const t = String(text).trimEnd();
    if (inFence(t) || /[.!?。！？…]["”’)*\]]*$/.test(t)) {
      return t;
    }
    const end = [...t.matchAll(/[.!?。！？]["”’)*]*(?=\s)/g)].at(-1),
      at = end ? end.index + end[0].length : 0;
    return at && t.length - at < 400 ? t.slice(0, at) : t.replace(/\s+\S*$/, "");
  }
  // Does a text stop in the middle of a sentence? For the servers that say an answer is finished whether it is or not (Apple's own does).
  // least: shorter than this, an answer without a full stop is only a short answer
  function looksCut(text, least = 400) {
    const t = String(text || "").trimEnd();
    if (t.length < least) {
      return false;
    }
    const last = t.slice(t.lastIndexOf("\n") + 1);
    return inFence(t) || (/[\p{L}\p{N},;—–-]$/u.test(last) && !/^\s*(?:[-*•#|>]|\d+[.)])/.test(last));
  }
