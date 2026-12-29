  // ----- what exactly is this page? -----
  // "Stuck on the Midi?" works because the sidebar knows which game it is. This does the same for everything else: what kind of page it
  // is and what it's called, from its address, its title and the site's own data. No model is involved, and a page it isn't sure about
  // gets the plain "Ask about this page".
  const shortName = (s, max = 44) => {
    s = String(s || "")
      .replace(/\s+/g, " ")
      .trim();
    if (s.length <= max) {
      return s;
    }
    const cut = s.match(/^(.{8,}?)(?:, | \| | [-–—] | \(|: )/); // a shop's title runs on: "Sony WH-1000XM6, Wireless Noise Cancelling…"
    if (cut && cut[1].length <= max) {
      return cut[1];
    }
    return (
      s
        .slice(0, max)
        .replace(/\s+\S*$/, "")
        .replace(/[\s,;:–—-]+$/, "") + "…"
    );
  };
  const tidyTitle = (title) => {
    let t = String(title || "")
      .replace(/^\(\d+\+?\)\s*/, "")
      .replace(/\s+/g, " ")
      .trim();
    t = t.replace(
      /\s+[-–—|·•:]\s+(?:Wikipedia|YouTube|Google (?:Docs|Sheets|Slides)|Notion|GitHub|Reddit|Stack Overflow|Hacker News|X|Bluesky|Medium|Substack)$/i,
      ""
    );
    const parts = t.split(/\s+[|·•–—-]\s+/);
    return parts.length > 1 && parts[0].length >= 8 ? parts[0] : t; // "Headline | The Site"
  };
  const GH =
    /^https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(pull|issues|blob|discussions)\/([^/?#]+)(?:\/([^?#]*))?)?\/?(?:[?#].*)?$/i;
  const GH_NOT_REPO =
    /^(?:orgs|settings|marketplace|topics|sponsors|features|about|login|notifications|explore|search|apps|users|collections|trending)$/i;
  const GDOC = /^https?:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([\w-]{20,})/i;
  const THREAD_OPEN =
    /reddit\.com\/r\/[^/]+\/comments\/|news\.ycombinator\.com\/item\?|(?:x|twitter)\.com\/[^/]+\/status\/|bsky\.app\/profile\/[^/]+\/post\/|threads\.(?:net|com)\/@[^/]+\/post\/|\/questions\/\d+|lobste\.rs\/s\/|tildes\.net\/~[^/]+\/\w+/i;
  // is the open thing the whole page, or one of many on it (a shop's category page lists products too)?
  const isMainThing = (name, p) => {
    const toks = [...new Set(ltokens(name))].slice(0, 6);
    let where = String(p.title || "");
    try {
      where += " " + decodeURIComponent(new URL(p.url).pathname).replace(/[-_/.+]+/g, " ");
    } catch {}
    where = where.toLowerCase();
    return !toks.length
      ? where.includes(String(name).toLowerCase())
      : toks.filter((w) => where.includes(w)).length >= Math.max(1, toks.length * 0.5);
  };
  // { kind, name, sub }: pageKind's kinds, plus gdoc, gsheet, gslides, pr, issue, repo, ghfile, wiki, article and inbox
  function whatIsThis(p) {
    const url = String(p?.url || ""),
      none = { kind: "", name: "", sub: "" };
    const title =
      /^(?:https?:|www\.|(?:loading|connecting)\b|new tab$|youtube$|google (?:docs|sheets|slides)$|notion$)/i.test(
        String(p?.title || "").trim()
      )
        ? ""
        : tidyTitle(p?.title); // still loading: no name yet
    if (!url) {
      return none;
    }
    if (ytId(url)) {
      return { kind: "video", name: title, sub: "" };
    }
    const game = isPuzzleUrl(url) || pageKind(p) === "puzzle";
    if (game) {
      return { kind: "puzzle", name: whichGame(p)?.short || "the puzzle", sub: "" };
    }
    if (MAIL_APP.test(url)) {
      // an opened message has its own long id in the address; the inbox doesn't
      const open = /mail\.google\.com/.test(url)
        ? /#[^?]*\/[A-Za-z]{16,}/.test(url)
        : /\/(?:id|message|thread|read|topics?|messages?|all-mail\/[^/]+)\/[\w%=-]{8,}|\/[\w-]+\/[\w=-]{40,}/.test(url);
      return { kind: open ? "mail" : "inbox", name: "", sub: "" };
    }
    const gd = url.match(GDOC);
    if (gd) {
      return {
        kind: { document: "gdoc", spreadsheets: "gsheet", presentation: "gslides" }[gd[1].toLowerCase()],
        name: title,
        sub: "",
      };
    }
    const gh = url.match(GH);
    if (gh && !GH_NOT_REPO.test(gh[1])) {
      const repo = `${gh[1]}/${gh[2]}`,
        n = gh[4] || "";
      if (gh[3] === "pull") {
        return { kind: "pr", name: "pull request #" + n, sub: repo };
      }
      if (gh[3] === "issues" && /^\d+$/.test(n)) {
        return { kind: "issue", name: "issue #" + n, sub: repo };
      }
      if (gh[3] === "blob") {
        return { kind: "ghfile", name: decodeURIComponent(url.split(/[?#]/)[0].split("/").pop()), sub: repo };
      }
      if (!gh[3]) {
        return { kind: "repo", name: repo, sub: "" };
      }
    }
    if (p.pdf || /^[^?#]*\.pdf(?:$|[?#])/i.test(url)) {
      return { kind: "pdf", name: title.replace(/\.pdf$/i, "").replace(/_+/g, " "), sub: "" };
    }
    const kinds = dataKinds(p.text);
    for (const k of ["album", "recipe", "product", "job", "event", "place"]) {
      const name = kinds.includes(k) ? dataLine(p.text, NAME_LABEL[k]) : "";
      if (name && isMainThing(name, p)) {
        return {
          kind: k,
          name,
          sub: k === "album" ? dataLine(p.text, "Artist") : k === "job" ? dataLine(p.text, "Employer") : "",
        };
      }
    }
    if (isNotionPage(url)) {
      return { kind: "notion", name: title, sub: "" };
    }
    if (isTerms(p)) {
      return { kind: "terms", name: "", sub: "" };
    }
    if (THREAD_SITE.test(url) && THREAD_OPEN.test(url)) {
      return { kind: "thread", name: /\/questions\/\d+/.test(url) ? "question" : "", sub: "" };
    }
    if (/^https?:\/\/[\w-]+\.(?:m\.)?wikipedia\.org\/wiki\/(?!(?:Main_Page|Special:|Portal:))/i.test(url)) {
      return { kind: "wiki", name: title, sub: "" };
    }
    const head = kinds.includes("article") ? dataLine(p.text, "Headline") : "";
    if (head && isMainThing(head, p)) {
      return { kind: "article", name: head, sub: "" };
    }
    if (pageKind(p) === "code") {
      return { kind: "code", name: title, sub: "" };
    }
    return none;
  }
  // the same kind of page, by its address alone, for "Compare with my other tabs"
  const SAME_KIND = {
    album: ALBUM_URL,
    product:
      /\/(?:dp|gp\/product|itm|ip|p|prd|products?|product-page|item)\/[\w%.-]{3,}|\/[\w-]+\.p(?:$|\?)|-p-?\d{4,}/i,
  };
  // a recipe that is already in grams and °C gets "Convert to cups" instead
  const inMetric = (text) => {
    const d = dataBlock(text),
      n = (re) => (d.match(re) || []).length;
    return n(/\b\d+\s?(?:g|kg|ml|cl|dl|l)\b|°\s?C\b/g) > n(/\b(?:cups?|ounces?|oz|pounds?|lbs?|sticks?)\b|°\s?F\b/gi);
  };
  // a draft without its markdown, for a box on a page that would show the asterisks
  const plainOf = (md) =>
    String(md || "")
      .replace(/^\s*(?:here(?:'|’)?s|here is|sure|of course|certainly)\b[^\n]*:\s*\n+/i, "")
      .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^\s*(?:---+|\*\*\*+)\s*$/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/gm, "$1$2")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\(https?:[^)]+\)/g, "$1")
      .replace(/ ?\[\d{1,2}\]/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  // how much of the room each attachment gets: short ones are kept whole, and the long ones share what's left equally
  const shareOut = (lens, room) => {
    const out = lens.map(() => 0);
    let left = Math.max(0, room);
    lens
      .map((n, i) => ({ n, i }))
      .sort((a, b) => a.n - b.n)
      .forEach((x, k, all) => {
        const s = Math.min(x.n, Math.floor(left / (all.length - k)));
        out[x.i] = s;
        left -= s;
      });
    return out;
  };
  const isTerms = (p) =>
    TERMS_TITLE.test(String(p?.title || "").slice(0, 120)) &&
    (!p.text || p.text.length > 3000) &&
    !THREAD_SITE.test(p.url || "");
  // The greeting and the buttons under it. ask: a question (the page is searched for it); text alone: a job about the whole page.
  // web: searches the web for that one message, whatever the globe says (the button says so). act: done in code, no model.
  function greetingFor(it, o = {}) {
    const q = (label, text, x = {}) => ({ label, text, ask: true, ...x }),
      job = (label, text) => ({ label, text });
    const n = shortName(it.name),
      quoted = n ? `“${n}”` : "this";
    const S = (id) => ({ skill: id });
    switch (it.kind) {
      case "recipe":
        return {
          title: `Making ${n}?`,
          items: [
            o.metric
              ? q("Convert to cups and °F", "Convert this recipe to cups, ounces and Fahrenheit.")
              : q("Convert to grams and °C", "Convert this recipe to grams and Celsius."),
            job(
              "Shopping list",
              "Write a shopping list for this recipe: every ingredient with its amount, grouped by where it is in the shop."
            ),
            q("What can I swap?", "Which ingredients in this recipe are easiest to swap, and for what?"),
          ],
        };
      case "product":
        return {
          title: `Thinking about ${/^the /i.test(n) ? n : "the " + n}?`,
          items: [
            ...(o.similar
              ? [
                  {
                    label: o.similar > 1 ? `Compare with my ${o.similar} other tabs` : "Compare with my other tab",
                    act: "compare",
                  },
                ]
              : []),
            q("Is it worth it?", "Is this product worth it, going by its price, rating, specs and what reviewers say?"),
            q(
              "What are the downsides?",
              "What are this product's downsides or weak points, from the specs and the reviews?"
            ),
            q("Check reviews on the web", `What do independent reviews say about the ${n}?`, { web: true }),
          ],
        };
      case "album":
        return {
          title: `Listening to ${n}?`,
          items: [
            q(
              "Research this album",
              `Research the album ${it.name}${it.sub ? " by " + it.sub : ""}: what critics made of it, its scores, and the story behind it.`,
              { web: true }
            ),
            q(
              "Sum up this page",
              "What does this page say about the album: how it's rated, what it sounds like, and what reviewers like and don't like?"
            ),
            q(
              "Where do I start?",
              o.critic
                ? "Which songs does the reviewer single out, and what do they say about each one?"
                : "Which songs do reviewers on this page single out, and what do they say about each one? If none are singled out, say so and name the first three tracks."
            ),
            ...(o.similar ? [{ label: "Compare with my other tabs", act: "compare" }] : []),
          ],
        };
      case "job":
        return {
          title: it.sub ? `Applying to ${shortName(it.sub, 30)}?` : `Applying for ${n}?`,
          items: [
            q(
              "What do they want?",
              "What are the must-haves for this job, what's nice to have, and what would I be doing?"
            ),
            q(
              "Pay, place and hours",
              "What does the posting say about pay, location, remote work, hours and contract type?"
            ),
            job(
              "Draft a cover note",
              "Write a short cover note for this job, in the first person. Leave a gap marked ___ wherever it needs something about me."
            ),
          ],
        };
      case "event":
        return {
          title: `Going to ${n}?`,
          items: [
            ...(o.event ? [{ label: "Add to my calendar", act: "calendar" }] : []),
            q("When and where?", "When and where is this, and what do tickets cost?"),
            q("What should I know?", "What should I know before going?"),
          ],
        };
      case "place":
        return {
          title: `Heading to ${n}?`,
          items: [
            q("Hours and address", "What are the opening hours and the address?"),
            q("What's it like?", "What's this place like, going by what the page and its reviews say?"),
            q("What should I try?", "What should I order or see here, according to the page?"),
          ],
        };
      case "mail":
        return {
          title: "Replying to this email?",
          items: [
            job("Draft a reply", "Write a reply to this email."),
            q("What do they need from me?", "What does this email ask me to do, and by when?"),
            job(
              "Sum up the thread",
              "Summarize this email thread: what's been said, what's decided and what's still open."
            ),
          ],
        };
      case "inbox":
        return {
          title: "Catching up on email?",
          items: [
            q(
              "What needs a reply?",
              "Going by the senders and subjects on screen, which of these emails probably need a reply from me?"
            ),
            job("Sum up my inbox", "Give me a quick summary of the emails on screen."),
          ],
        };
      case "thread":
        return it.name === "question"
          ? {
              title: "Looking for the answer?",
              items: [
                q("Best answer", "What's the best answer here, and why?"),
                q(
                  "Any catches?",
                  "What caveats, corrections or better alternatives do the other answers and comments bring up?"
                ),
                job("Explain it simply", "Explain the problem and its solution in plain language."),
              ],
            }
          : {
              title: "Catching up on this thread?",
              items: [
                q("What does everyone think?", "What do the commenters think overall?"),
                q("Where do they disagree?", "What are the main disagreements in the comments?"),
                q("Most useful comments", "Which comments add something useful: facts, experience or corrections?"),
              ],
            };
      case "pr":
        return {
          title: `Reviewing ${it.name}?`,
          items: [
            q("What does it change?", "What does this pull request change, and why?"),
            q("Anything risky?", "Is there anything risky, missing or unclear in this pull request's changes?"),
            q("Where does it stand?", "What's been raised in the discussion and the reviews, and what's still open?"),
          ],
        };
      case "issue":
        return {
          title: `Looking into ${it.name}?`,
          items: [
            q("What's the problem?", "What's the problem, and how is it reproduced?"),
            q("Is there a fix?", "Is there a fix or a workaround in this thread?"),
            q("Where does it stand?", "What's the current state of this issue and what happens next?"),
          ],
        };
      case "repo":
        return {
          title: `Checking out ${shortName(it.name, 40)}?`,
          items: [
            q("What does it do?", "What does this project do, and who is it for?"),
            q("How do I install it?", "How do I install it and get started?"),
            q("Is it maintained?", "Does this project look active and well maintained, going by what's on the page?"),
          ],
        };
      case "ghfile":
      case "code":
        return {
          title: it.kind === "ghfile" ? `Reading ${n}?` : "Stuck on this code?",
          items: [
            job("Explain the code", "Explain what the code on this page does, step by step."),
            q("Any problems in it?", "Do you see any bugs or risky parts in the code on this page?"),
            q("Show me an example", "Show me a short example of how to use this."),
          ],
        };
      case "gdoc":
        return {
          title: `Working on ${quoted}?`,
          items: [
            S("summarize"),
            job("Proofread it", "Proofread this document. List each mistake with its correction."),
            q("What's missing?", "What's unclear, missing or unfinished in this document?"),
          ],
        };
      case "gsheet":
        return {
          title: `Working on ${quoted}?`,
          items: [
            q("What stands out?", "What stands out in this sheet?"),
            q("Highest and lowest", "Which is the highest, and which is the lowest?"),
            q("Add it up", "What's the total?"),
          ],
        };
      case "gslides":
        return {
          title: `Presenting ${quoted}?`,
          items: [
            S("summarize"),
            q("What will people ask?", "What questions is the audience likely to ask?"),
            job("Speaker notes", "Write short speaker notes for each slide."),
          ],
        };
      case "notion":
        return {
          title: `Working on ${quoted}?`,
          items: [
            S("summarize"),
            S("actions"),
            q("What's still open?", "Which questions or decisions are still open on this page?"),
          ],
        };
      case "pdf":
        return { title: `Reading ${quoted}?`, items: [S("summarize"), S("takeaways"), S("simple")] };
      case "terms":
        return {
          title: "About to agree to this?",
          items: [
            q("What am I agreeing to?", "What am I agreeing to here? Tell me what matters in plain words."),
            q("Any catches?", "Are there any catches or unusual terms here?"),
            q("How do I get out?", "How do I cancel, get a refund or close my account?"),
          ],
        };
      case "wiki":
        return {
          title: `Reading up on ${n}?`,
          items: [
            S("summarize"),
            S("simple"),
            job("Quiz me", "Quiz me on this page: five short questions, with the answers at the end."),
          ],
        };
      case "article":
        return { title: `Reading ${quoted}?`, items: [S("summarize"), S("takeaways"), S("simple")] };
      case "video":
        return { title: n ? `Watching ${quoted}?` : "Ask about this video", items: null };
      case "puzzle":
        return { title: `Stuck on ${it.name}?`, items: null };
      default:
        return { title: "Ask about this page", items: [S("summarize"), S("takeaways"), S("simple")] };
    }
  }

