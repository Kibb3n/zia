  // ---------- looking at the page ----------
  // The text of a page leaves things out: a chart drawn on a canvas, a map, what colour something is. When a question is about something
  // seen, when there's hardly any text to go by, or when the model says it can't find the answer, a screenshot of the page (the part in
  // view) goes with the question, to the model already in use and nobody else. Any model that can read images has it, Apple's own too.
  // It's only ever kept in memory, for ten minutes, for what's asked next about the same page. It is never in a file or a saved chat.
  const SHOT_KEEP = 10 * 60000;
  // Not in a private window, nor on the pages Memory stays away from: money, health, mail and messages, signing in, paying
  const shotAllowed = (url) =>
    bool("screenshots", true) &&
    !IS_PRIVATE &&
    /^(?:https?|file):/i.test(url || "") &&
    !(MEM_SENSITIVE_HOST.test(hostOf(url)) || MAIL_APP.test(url) || MEM_PRIVATE_APP.test(url) || MEM_SENSITIVE_PATH.test(url));
  const SEEN_ASK =
    /\b(?:charts?|graphs?|plots?|diagrams?|figures?|infographics?|maps?|images?|pictures?|photos?|logos?|icons?|drawings?|illustrations?|cartoons?|memes?|colou?rs?|layout|design|axis|legend|screen)\b|\blooks? like\b|\bwhat am i looking at\b|\bwhat(?:'s| is) (?:this|that|he|she|they) (?:showing|wearing|holding)\b|\bcan you see\b/i;
  // is there something to see that its text won't tell? (known before asking)
  const needsEyes = (ask, p) => !PAGE_JOB.test(ask) && !pictureAsk(ask) && (SEEN_ASK.test(ask) || String(p?.text || "").trim().length < 250);
  // or did the answer come back empty-handed?
  const CANT_SEE =
    /\b(?:can(?:'|no)t|can not|unable to|not able to|couldn't|could not|don't have (?:any )?(?:access|a way) to) (?:directly |actually )?(?:see|view|find|tell|determine|identify|access|locate|read|answer)\b|\b(?:isn't|is not|aren't|are not|wasn't) (?:any |enough |clearly )?(?:visible|shown|provided|available|clear|described|information)\b|\b(?:does not|doesn't|do not|don't|did not|didn't) (?:actually |currently |explicitly |seem to |appear to )?(?:contain|have|provide|include|show|give|state|say|mention|specify|indicate|list|describe)\b|\bno (?:mention|information|details?|indication|data)\b|\bnot (?:enough|sure what|specified|mentioned|provided)\b/i;
  const cameUpEmpty = (ask, answer) => {
    const a = String(answer || "").replace(WEB_MARK, "").replace(/[’‘]/g, "'").trim();
    return !!a && a.length < 900 && !PAGE_JOB.test(ask) && (CANT_SEE.test(a.slice(0, 450)) || ADMITS_GAP.test(a.slice(0, 450)));
  };
