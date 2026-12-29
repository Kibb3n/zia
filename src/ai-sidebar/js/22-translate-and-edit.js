  // ----- a page translated in full, in parts -----
  // The on-device model can't hold a long page and its translation at once, so the page is translated a few paragraphs at a time, in order.
  const LANGS =
    "English|Spanish|French|German|Italian|Portuguese|Dutch|Danish|Swedish|Norwegian|Japanese|Korean|Chinese|Vietnamese|Turkish|Polish|Russian|Ukrainian|Arabic|Hebrew|Hindi|Greek|Czech|Romanian|Hungarian|Finnish|Indonesian|Thai";
  const CARRY_ON =
    /^\s*(?:please\s+)?(?:carry on|continue|keep going|go on|(?:and |translate )?the rest|next(?: part)?)\b/i;
  // Proofreading goes the same way, and what was changed is then worked out by comparing the two texts word by word.
  // Returns null, or { kind, lang, text, store (what remembers how far it got), page: true for the page itself, more: true to carry on }.
  const PROOF_TASK =
    /^\s*(?:(?:please|can you|could you|would you|now|and)\s+)*(?:proofread|(?:fix|correct|check) (?:the |my |any |its )?(?:grammar|spelling|typos?))\b/i;
  function partsJob(m, page, convo, ongoing) {
    const q = String(m?.content || ""),
      unfinished = (s) => !!s?.partly && s.partly.next < s.partly.of;
    if (CARRY_ON.test(q)) {
      const it = unfinished(ongoing?.store)
        ? ongoing
        : unfinished(page)
          ? { text: bodyText(page.text), store: page, page: true }
          : null;
      if (it) {
        return { ...it, kind: it.store.partly.kind, lang: it.store.partly.lang, more: true };
      }
      if (ongoing?.store.partly && ongoing.of === convo?.filter((x) => x.role === "user").at(-2)) {
        return { ...ongoing, kind: ongoing.store.partly.kind, lang: ongoing.store.partly.lang, over: true };
      }
    }
    const named = q.match(new RegExp(`\\b(?:in)?to\\s+(${LANGS})\\b`, "i")),
      said = named ? named[1][0].toUpperCase() + named[1].slice(1).toLowerCase() : "",
      own = pref("language", "").trim();
    const lang = (m?.fromSkill && own && (!said || said === "English") ? own : said || own) || "English";
    const kind = /^\s*(?:(?:please|can you|could you|would you|now|and)\s+)*translate\b/i.test(q)
      ? "translate"
      : PROOF_TASK.test(q)
        ? "proofread"
        : "";
    if (!kind) {
      return null;
    }
    const piece = textToWorkOn(m, convo);
    if (piece) {
      return { kind, lang, text: bodyText(piece.text), store: piece.store };
    }
    if (!page || page.none || page.youtube || (m?.refs || []).some((r) => !r.pageSource)) {
      return null;
    }
    if (kind === "proofread") {
      return pageKind(page) === "gdoc" ||
        (!m.fromSkill &&
          pageKind(page) !== "mail" &&
          /\b(?:this|the|my) (?:page|article|post|document|doc|text|story|essay)\b/i.test(q))
        ? { kind, lang: "", text: bodyText(page.text), store: page, page: true }
        : null;
    }
    if (!(
      m.fromSkill ||
      /\btranslate\s+(?:this|it|that|all|everything|(?:the |this )?(?:whole|entire|full)|(?:the |this )?(?:page|article|post|text|story|document|email|thread))\b/i.test(
        q
      )
    )) {
      return null;
    }
    if (
      /\b(?:title|headline|heading|word|phrase|sentence|quote|caption|first|last|main points)\b/i.test(q) ||
      bodyText(page.text).length < 2600
    ) {
      return null;
    }
    return { kind, lang, text: bodyText(page.text), store: page, page: true };
  }
  // What changed between a text and its corrected version: [[was, is], …], "" for nothing. Straight and curly quotes count as the same.
  function wordChanges(a, b) {
    const A = a.split(/\s+/).filter(Boolean),
      B = b.split(/\s+/).filter(Boolean),
      same = (s) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\*\*/g, ""),
      x = A.map(same),
      y = B.map(same);
    if (x.length * y.length > 4e6) {
      return [];
    }
    const L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      }
    }
    const out = [];
    let i = 0,
      j = 0,
      was = [],
      is = [];
    const bare = (s, t) => {
      const p = (s.match(/[.,;:!?]+$/) || [""])[0];
      return p && t.endsWith(p) && s.length > p.length ? [s.slice(0, -p.length), t.slice(0, -p.length)] : [s, t];
    };
    const flush = () => {
      if (was.length && was.length === is.length) {
        was.forEach((w, k) => {
          if (same(w) !== same(is[k])) {
            out.push(bare(w, is[k]));
          }
        });
      } // word for word
      else if (was.length || is.length) {
        // a word added or taken out: shown with the word before it
        const lead = was.length && is.length ? "" : i > 0 ? A[i - was.length - 1] || "" : "";
        out.push(bare([lead, ...was].filter(Boolean).join(" "), [lead, ...is].filter(Boolean).join(" ")));
      }
      was = [];
      is = [];
    };
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        flush();
        i++;
        j++;
      } else if (j >= y.length || (i < x.length && L[i + 1][j] >= L[i][j + 1])) {
        was.push(A[i++]);
      } else {
        is.push(B[j++]);
      }
    }
    flush();
    return out;
  }
  const PROOF_SYSTEM =
    "You are a proofreader. Correct the spelling, grammar and punctuation of the user's text, and change nothing else: keep the wording, the tone, the line breaks and everything that is already right. Reply with only the corrected text.";
  // ----- work on one piece of text -----
  // "Translate this", "make it shorter", "proofread it": about what you selected, pasted or attached, or else the draft just written. The
  // on-device model gets that text and nothing else: with the page and the chat around it, it gave back a different text or the same one.
  const RESHAPE =
    /^\s*(?:(?:can|could|would|will) you\s+|please\s+|pls\s+|now\s+|ok(?:ay)?,?\s+|and\s+)*(?:(?:rewrite|re-?word|rephrase|paraphrase|shorten|condense|lengthen|polish|tidy up|translate|proofread|simplify|turn (?:it|this|that) into|(?:make|put|say) (?:it|this|that))\b|(?:fix|correct) (?:the |my |any |its )?(?:grammar|spelling|typos?)\b)/i;
  function textToWorkOn(m, convo) {
    if (!m || m.manage || !(RESHAPE.test(m.label || "") || RESHAPE.test(m.content || ""))) {
      return null;
    }
    const own = (m.refs || []).filter((r) => !r.pageSource);
    if (own.length) {
      return own.length === 1 && own[0].kind !== "image" && !own[0].loading && String(own[0].text || "").trim()
        ? { text: own[0].text, store: own[0] }
        : null;
    }
    if (
      m.fromSkill ||
      /\b(?:the|this|that|my|whole|entire) (?:page|article|post|e-?mail|message|document|doc|story|thread|web ?site|site)\b/i.test(
        m.content || ""
      )
    ) {
      return null;
    }
    const i = (convo || []).indexOf(m),
      prev = (convo || [])
        .slice(0, i < 0 ? undefined : i)
        .reverse()
        .find((x) => x.role === "assistant");
    return prev?.writing && prev.content ? { text: sansChanges(prev.content), store: prev } : null;
  }
  // a proofread text without the list of changes under it
  const sansChanges = (t) =>
    String(t || "").replace(
      /\n+[#*_\s-]*(?:(?:list|summary) of )?(?:changes|corrections|what (?:i |was |has been )?changed)\b[^\n]*\n[\s\S]*$/i,
      ""
    );
  const EDIT_SYSTEM =
    "You work on a piece of text for the user. Do what they ask to that text, and nothing else. Keep its meaning, its names, numbers and dates, its line breaks, and who is speaking to whom. Keep its language unless they ask for another. Add no new facts. ";
  const EDIT_PLAIN =
    "Reply with only the finished text, ready to paste: no introduction, no quotation marks around it and no notes.";
  const translateSystem = (lang) =>
    `You are a translator. Translate the user's text into ${lang}. Translate all of it, from the first line to the last, and add nothing. Keep the paragraphs, names, numbers and web addresses as they are. Reply with only the translation.`;

  // ----- tidying tabs, on the small model -----
  // It can't be trusted with the whole job (a list of 40 tabs and a JSON format to keep to), so it only does the part that needs judgement,
  // one short line for each tab: what it's about, or whether it's one you mean. Code finds the duplicates, makes the groups out of those
  // lines, and writes the proposal you then approve.
  const TAB_TOPICS =
    "You sort browser tabs by subject. For every tab in the list write one line: its number, a colon, and its subject in one or two words, like 4: Gardening. Tabs that belong to the same trip, project, purchase, hobby or kind of work get exactly the same subject. Use broad subjects. For a sign-in page, or a tab that belongs with no other, write Other. Write one line for every tab and nothing else.";
  const NO_TOPIC =
    /^(?:other|others|misc\w*|general|none|unknown|various|n\/a|new tab|browser|web ?page|page|account|login|sign in)$/i;

