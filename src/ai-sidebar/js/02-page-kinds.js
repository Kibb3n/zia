  // ----- what kind of page this is, and what kind of request -----
  // The small on-device model has a 4,096-token window and reads instructions literally, so it does much better when it's told what
  // it's looking at and given the right part of the page, and when steps that don't fit the job (looking through links, reading a
  // page in parts, fact-checking a draft) are left out.

  // Puzzles. Help with a puzzle comes from its board: the page's links ("Wordle Review", "How to play") share words with any question
  // about it but don't help, and a hint is by design something the page doesn't say, so there's nothing to fact-check it against.
  // Sites that are puzzles, or the puzzle sections of bigger ones:
  const PUZZLE_SITE =
    /^https?:\/\/(?:[\w-]+\.)*(?:nytimes\.com\/(?:games|crosswords|puzzles)\/|linkedin\.com\/games\/|theguardian\.com\/crosswords|washingtonpost\.com\/games|latimes\.com\/games|usatoday\.com\/games|puzzles\.usatoday\.com|theatlantic\.com\/games|merriam-webster\.com\/games|newyorker\.com\/(?:crossword|puzzles-and-games)|puzzmo\.com|wafflegame\.net|framed\.wtf|squaredle\.app|contexto\.me|semantle\.com|lichess\.org|chess\.com\/(?:puzzles?|daily|play|game|analysis)|play2048\.co|jigsawexplorer\.com|jigsawplanet\.com|setgame\.com|brainbashers\.com|krazydad\.com|conceptispuzzles\.com|travle\.earth|metazooa\.com|costcodle\.com|bandle\.app|foodguessr\.com|timeguessr\.com|geoguessr\.com|chiark\.greenend\.org\.uk\/~sgtatham\/puzzles|qntm\.org\/files\/absurdle)/i;
  // a word in the site's own name that only puzzle sites use (wordleunlimited.org, sudoku.com, minesweeper.online, crosswordlabs.com)
  const PUZZLE_HOST =
    /^https?:\/\/(?:[\w-]+\.)*[\w-]*(?:wordle|quordle|octordle|dordle|sedecordle|nerdle|worldle|globle|heardle|contexto|semantle|squaredle|sudoku|crossword|minesweeper|nonogram|kakuro|kenken|guessr)[\w-]*\.[a-z.]+(?:[/:?#]|$)/i;
  // words that say "puzzle" in an address or a title: with a board on screen, the page is a puzzle wherever it is
  const PUZZLE_WORD =
    /\b(?:wordle|quordle|octordle|dordle|nerdle|worldle|globle|heardle|contexto|semantle|squaredle|sudoku|crosswords?|minesweeper|nonograms?|picross|kakuro|kenken|puzzles?|riddles?|connections|strands|spelling ?bee|letter ?boxed|the ?mini|chess|solitaire|mahjongg?|2048|jigsaw|guessr|[a-z]{3,}dle)\b/i;
  // a screen that looks like a board: letters drawn on it, a grid of boxes, or a run of tiles, cells and cards with states
  const boardish = (screen) =>
    /^(?:Letters drawn on the board:|A grid of \d+ one-character boxes|A board of \d+ rows)/m.test(screen) ||
    (
      screen.match(
        /^.{1,40} \((?:correct|present|absent|selected|checked|pressed|filled|empty|revealed|flagged|marked|locked|solved)[^)]*\)$|^.{0,60}\b(?:tile|cell|square|card|letter|row \d+|column \d+)\b.{0,60}$/gim
      ) || []
    ).length >= 8;
  const isPuzzleUrl = (url) => PUZZLE_SITE.test(url || "") || PUZZLE_HOST.test(url || "");
  const isPuzzlePage = (p) => {
    if (!p || p.none || p.youtube || p.pdf) {
      return false;
    }
    if (isPuzzleUrl(p.url)) {
      return true;
    }
    const t = String(p.text || "");
    if (/\b(?:Word game board|Letter hive)\b/.test(gameHints(t))) {
      return true;
    } // a board worked out in code: a puzzle anywhere
    const screen = screenOf(t);
    if (!screen) {
      return false;
    }
    if (+((screen.match(/^A grid of (\d+) one-character boxes/m) || [])[1] || 0) >= 16) {
      return true;
    } // a crossword or sudoku grid
    let where = "";
    try {
      const u = new URL(p.url);
      where = (u.hostname + " " + decodeURIComponent(u.pathname)).replace(/[-_/.]+/g, " ");
    } catch {}
    return PUZZLE_WORD.test(where + " " + (p.title || "")) && boardish(screen);
  };
  // email: the message or thread open in a webmail app
  const MAIL_APP =
    /^https?:\/\/(?:mail\.google\.com|outlook\.(?:live|office|office365)\.com|outlook\.cloud\.microsoft|mail\.proton\.me|mail\.yahoo\.com|mail\.aol\.com|(?:app|www)\.fastmail\.com|app\.hey\.com|app\.tuta\.com|mail\.zoho\.(?:com|eu|in|com\.au)|(?:www\.)?icloud\.com\/(?:#)?mail)\b/i;
  // a discussion: a post and replies from different people (keep in step with THREADS in readPageDom)
  const THREAD_SITE =
    /^https?:\/\/(?:[\w-]+\.)*(?:reddit\.com|news\.ycombinator\.com|x\.com|twitter\.com|bsky\.app|threads\.(?:net|com)|lobste\.rs|tildes\.net|stackoverflow\.com|stackexchange\.com|superuser\.com|serverfault\.com|askubuntu\.com|mathoverflow\.net)\//i;
  // video | puzzle | mail | pdf | gdoc | gsheet | pr | issue | album | recipe | product | job | event | place | notion | terms | thread | code | "" (an ordinary page)
  function pageKind(p) {
    if (!p || p.none) {
      return "";
    }
    if (p.youtube) {
      return "video";
    }
    if (isPuzzlePage(p)) {
      return "puzzle";
    }
    if (MAIL_APP.test(p.url || "")) {
      return "mail";
    }
    if (p.pdf) {
      return "pdf";
    }
    const kinds = dataKinds(p.text);
    if (p.gdoc || GDOC.test(p.url || "")) {
      return /spreadsheets/i.test(p.gdoc || p.url) ? "gsheet" : "gdoc";
    }
    const gh = String(p.url || "").match(GH);
    if (gh && gh[3] === "pull") {
      return "pr";
    }
    if (gh && gh[3] === "issues" && /^\d+$/.test(gh[4] || "")) {
      return "issue";
    }
    for (const k of ["album", "recipe", "product", "job", "event", "place"]) {
      if (kinds.includes(k)) {
        return k;
      }
    }
    if (p.notion || isNotionPage(p.url)) {
      return "notion";
    }
    if (isTerms(p)) {
      return "terms";
    }
    if (THREAD_SITE.test(p.url || "")) {
      return "thread";
    }
    if (/(?:^|\n)```\n/.test(p.text || "")) {
      return "code";
    }
    return "";
  }
  // Writing: "reply to this", "rewrite it more politely", "translate this", "make it shorter". What it writes is new text, so it isn't
  // checked against the page (a draft's "see you at 3pm" isn't on the page, and isn't wrong), and nothing needs looking up first.
  const WRITE_TASK =
    /^\s*(?:(?:can|could|would|will) you\s+|please\s+|pls\s+|help me\s+|i (?:need|want) (?:you )?to\s+|now\s+|ok(?:ay)?,?\s+|and\s+)?(?:write|draft|compose|reply|respond|rewrite|re-?word|rephrase|paraphrase|shorten|condense|lengthen|polish|tidy up|translate|proofread|fix (?:the |my |any )?(?:grammar|spelling|typos?)|correct (?:the |my )?(?:grammar|spelling)|turn (?:it|this|that) into|make (?:it|this|that) (?:shorter|longer|more|less|sound|friendlier|nicer|clearer|simpler))\b|\breply to (?:this|it|him|her|them)\b|\b(?:a|an) (?:reply|response) to (?:this|the|it|him|her|them)\b/i;
  const isWriting = (m) => !!m && !m.manage && (WRITE_TASK.test(m.label || "") || WRITE_TASK.test(m.content || ""));
  const isExplaining = (m) => !!m && (EXPLAIN_TASK.test(m.label || "") || EXPLAIN_TASK.test(m.content || ""));
  // Explaining and studying: "explain it simply", an analogy, flashcards, "quiz me". The fact-checker would strip the analogy and the
  // examples (they aren't in the page), so it's skipped; figures in the answer are still checked.
  const EXPLAIN_TASK =
    /\b(?:explain|eli5|like i'?m (?:5|five|a (?:kid|child|beginner))|in (?:plain|simple|layman'?s) (?:english|terms|words|language)|analog(?:y|ies)|metaphor|flash ?cards?|quiz me|teach me|help me understand)\b/i;
  // a request about the whole page (a summary, takeaways, key moments, a translation, a Skill): the page is shortened to cover all of it,
  // not to the passages that share words with the request ("summarize in bullet points" used to pick lines about bullets)
  const wholePageTask = (m) =>
    !!m &&
    (!!m.fromSkill ||
      PAGE_JOB.test(m.content || "") ||
      m.content === DEFAULT_PROMPT ||
      m.content === pref("prompt", DEFAULT_PROMPT));
  // A line for the on-device model on what it's looking at and how to help with it, and on writing tasks, how to hand the text over.
  function appleKindNote(kind, page, m) {
    const notes = {
      puzzle: `${gameLine(page)} Work from the board on the page and from the facts worked out in code, which are certain. When they ask for help or a hint, give one hint that moves them forward (a letter, a position, a theme, or what a word means) without saying the answer unless they ask for it outright, and make it different from any hint you've already given.`,
      mail: "The user is in their email: the page is the message or thread they have open (the inbox list may show around it). When they ask you to reply or to write an email, write just the email in their voice, ready to paste: no subject line unless they ask for one, no placeholders like [Your Name], and leave the sign-off name to them. Keep names, dates, times and figures exactly as the email has them.",
      thread:
        "This page is a discussion: a post and replies from different people. Say what the post says and what the commenters think: the range of views, what most of them agree on, and where they disagree. Present opinions as the commenters' views, not as facts, and don't put a commenter's words in the original poster's mouth.",
      product:
        "This is a product page, and its key facts from the site's own data come first. Quote prices, ratings and specs exactly. If asked whether it's worth it or any good, begin with your own view in one sentence (who it's a good buy for, and who should look elsewhere), then back it up with what decides it: the rating and how many reviews it's based on, the specs, what reviewers like and don't like. Don't just list the facts.",
      recipe:
        "This is a recipe, and its ingredients and steps from the site's own data come first. Copy amounts, times and temperatures exactly. A list is fine for ingredients or steps. Any scaled amounts given below were worked out in code: use them exactly as they are.",
      job: "This is a job posting, and its key facts from the site's own data come first. You don't know the user's background unless they've told you, so if they ask whether they're a fit, say what the posting asks for and ask about their experience rather than guessing.",
      event:
        "This page is about an event, and its dates, place and tickets from the site's own data come first. Copy dates, times and prices exactly.",
      place:
        "This page is about a place (a restaurant, shop or venue), and its address, hours and rating from the site's own data come first. Copy them exactly.",
      code: "The page contains code, shown in ``` blocks exactly as it is on the page. Quote code, names and error messages exactly. A short code block in your answer is fine, even though you otherwise write in paragraphs.",
      pdf: "The page is a PDF document. [Page 3] marks where page 3 starts: say which page something is on when it helps.",
      gdoc: "This is the user's document in Google Docs or Slides. Quote it exactly when you point at something in it.",
      gsheet:
        "This is a spreadsheet: the first row is usually the column names, and cells are separated by |. Don't add figures up yourself: use the result worked out in code if one is given below, and otherwise only quote cells.",
      pr: "This is a pull request on GitHub: its description and discussion, then the files it changes. In the changes, lines starting with + were added and lines starting with - were removed. Say what the code does in plain words and name the files. Only call something a bug if the lines shown make it one.",
      issue:
        "This is an issue on GitHub: a report and its comments. Keep the reporter's account, the maintainers' answers and other people's guesses apart.",
      terms:
        'This is fine print (terms, a privacy policy or a contract). In it, "we" and "us" are the company: call them "they" or by name, never "we". The clauses below were found in the whole document and are word for word. Say in plain words what they mean for the user: what they give up, what it can cost, how to get out, and anything unusual. Take it topic by topic with a short bold name for each; a list is fine here. Say which topics it says nothing about. Don\'t give legal advice or say it\'s fine to sign.',
      album:
        "This is a page about a music album, and its facts (scores, genres, tracks) come first. Give only scores that are written below, copied exactly with whose they are and what they're out of, and never turn one scale into another. Reviews are their writers' opinions: keep what a critic wrote apart from what readers or users wrote, and say which it is.",
      notion:
        "This is a page in the user's Notion workspace. Lines starting [Page] or [Link to page] are its subpages and linked pages: their contents are only known if they were opened and appear below. If the answer is probably on one that wasn't opened, say which page to look at.",
    };
    let s = notes[kind] ? "\n\n" + notes[kind] : "";
    const it = kind && kind !== "puzzle" ? whatIsThis(page) : null; // by name, like the games: "It is: Creamy Lemon Pasta."
    if (it?.name && it.kind === kind && !["mail", "thread"].includes(kind)) {
      s += ` It is: ${shortName(it.name, 90)}${it.sub ? (kind === "album" ? " by " : ", ") + it.sub : ""}.`;
    }
    // the finished text alone, ready to paste ("Here's a reply:" had to be deleted every time). Proofreading keeps its list of changes.
    if (
      isWriting(m) &&
      !/proofread|what you changed|list of|explain/i.test((m.label || "") + " " + (m.content || ""))
    ) {
      s +=
        '\n\nThis is a writing task: reply with only the finished text, ready to paste. No introduction like "Here\'s a reply:" and no notes after it.';
    }
    return s;
  }
  // makes a daily-puzzle query name the game and the day ("wordle hint" -> "wordle hint december 3 2026", "nyt mini crossword hint"
  // on the Midi -> "nyt midi crossword hint december 3 2026", an archive puzzle -> its own date)
  function datedGameQuery(q, page) {
    const g = whichGame(page);
    if (!g || !q) {
      return q;
    }
    let out = q;
    if (g.fix) {
      out = out.replace(g.fix[0], g.fix[1]);
    }
    const qWords = g.q.split(" ");
    if (
      !qWords.every((w) =>
        new RegExp(w === "nyt" ? "\\bnyt\\b|new york times" : `(?:^|[^a-z])${w}(?:[^a-z]|$)`, "i").test(out)
      )
    ) {
      out =
        g.q +
        " " +
        out
          .split(/\s+/)
          .filter((w) => !qWords.includes(w.toLowerCase()))
          .join(" ");
    }
    const hasDay =
      /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b\d{1,2}\/\d{1,2}\b|#\s?\d{3,6}\b|\bno\.?\s?\d{3,6}\b/i.test(
        out
      );
    if (!hasDay) {
      out =
        out
          .replace(/\b(?:today'?s?|todays|today)\b/gi, "")
          .replace(/\s+/g, " ")
          .trim() +
        " " +
        g.day.query;
    } else if (!g.day.today) {
      out = out.replace(new RegExp(todayQuery().replace(/ /g, ",?\\s+"), "i"), g.day.query);
    } // today's date on an archive puzzle
    return out.replace(/\s+/g, " ").trim();
  }
  // full: a chat in a tab of its own, with no page beside it. bare: nothing attached or looked up there either, or "open": see APPLE_OPEN_SYSTEM
  // big: a question with something to explain (longAsk), or "things": see wantsThings
  const systemPrompt = (full = false, bare = false, big = false) => {
    const apple = provider() === "apple";
    let s = full
      ? apple
        ? bare === "open"
          ? APPLE_OPEN_SYSTEM
          : bare
          ? APPLE_BARE_SYSTEM
          : APPLE_CHAT_SYSTEM
        : CHAT_SYSTEM
      : apple
        ? APPLE_SYSTEM
        : SYSTEM;
    let style = (apple ? APPLE_STYLES : STYLES)[effort() - 1];
    if (full && apple && effort() > 1) {
      style = APPLE_LENGTH; // (told to look through "the material", it says what "the material" lacks, to someone who gave it none)
    } else if (full) {
      style = style.replace("against the page and any sources", "against any sources");
    }
    if (apple && big === "things") {
      style = ""; // (thingsTell says how many, and how much on each)
    } else if (apple && big && effort() > 1) {
      style = APPLE_LONGER[effort() - 1];
    }
    if (style) {
      s += "\n\n" + style;
    }
    return s + replyRules();
  };
  // the day, the language and what they've asked for in Settings: with every request that writes something for them to read
  const replyRules = () => {
    let s = `\n\nToday is ${todayLong()}.`; // daily puzzles, "this week", "is it out yet": the model has no clock of its own
    const lang = pref("language", "").trim();
    if (lang) {
      s += `\n\nAlways reply in ${lang}, whatever language the page or the question is in.`;
    }
    const extra = pref("instructions", "").trim();
    return s + (extra ? "\n\nThe user's standing instructions for how you respond:\n" + extra : "");
  };
  const canSeeFiles = () => !!activeModel().vision; // only models marked "Can read images" get image attachments
  const textOnlyNote = () =>
    `${activeModel().name}${activeModel().via === "afm" ? " through AFM Server" : ""} is text-only; image contents won't be analyzed.`;

