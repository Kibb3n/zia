  // ---------- a chat with a tab to itself ----------
  // "Chat" in Zia's address bar opens one: the same chat as the sidebar's, over the whole of a tab, with web search on to begin with.
  // Only that and the Library's Chats (28wb-chat-library.js) open one (Cmd/Ctrl+E is still the sidebar). The tab is on ai-sidebar/chat.html, an empty page that gives it a name, an icon
  // and an address (chat.html#the saved chat's id); the chat itself is laid over it, in the tab's own box, so it comes and goes with the
  // tab, in split view too. Its look is in 17-full-chat.css.
  const CHAT_PAGE = "chrome://sine/content/zia/ai-sidebar/chat.html";
  const fullChats = new Map(); // tab -> session
  const everyChat = () => [...sessions.values(), ...fullChats.values()];
  const isChatPage = (uri) => {
    try {
      return !!uri && uri.specIgnoringRef === CHAT_PAGE;
    } catch {
      return false;
    }
  };
  // Messages there's nothing to look up for: a hello, a thank you, or doing something to the last answer or to what's attached
  // (nothingToLookUp has the rest of them)
  const NO_LOOKUP = new RegExp(
    "^\\s*(?:" +
      "(?:hi|hiya|hey|hello|good (?:morning|afternoon|evening|night)|bye|goodbye|thanks|thank you|thx|ta|cheers|ok(?:ay)?|great|perfect|nice|cool|lovely|got it|never ?mind)(?: (?:there|so much|very much|a lot|again))?" +
      "|(?:please |now |can you |could you )*(?:make (?:it|this|that) (?:shorter|longer|simpler|clearer|friendlier|nicer|(?:more|less) \\w+)|(?:shorten|rephrase|reword|rewrite|proofread|translate) (?:it|this|that)\\b[^?]{0,60})" +
      "|(?:hi|hey|hello)?,? ?(?:how are you(?: (?:doing|today))*|how'?s it going|who are you|what are you|what can you do|(?:tell me|give me) (?:a|another) (?:joke|riddle))" +
      ")[\\s.!?]*$",
    "i"
  );
  // Nor for something to be written (unless it's about facts: a report, an essay, the news), or for a sum: it's worked out in code.
  // Searching for "write a haiku about rain" found phones, and the small model then said it couldn't write one.
  const WRITES_FACTS = /\b(?:report|articles?|essay|blog|research|biography|history|facts?|statistics|latest|news|current|today'?s?|20\d\d)\b/i;
  const SUM_WORDS = /\b(?:what(?:'?s|’s)?|is|are|of|the|calculate|work out|how much|equals?|plus|minus|times|divided|by|please|and)\b|[\d\s.,%$€£+\-×x÷*/()=?]/gi;
  // Nor for something you tell it ("my name's Jeff", "I like jazz") or a word back ("lol", "makes sense"): searching for those found GIFs
  // of a film, and an encyclopedia's entry on jazz. A question or a problem in it is still looked up ("I have a dog, what does he need?")
  const TELLS =
    /^\s*(?:(?:hi|hiya|hey|hello|ok(?:ay)?|well|so|btw|by the way|fyi)[\s,!.]+)*(?:my (?:name|pronouns|birthday|age|job)\b|(?:you can )?call me\s|(?:i['’]?m|i am)\s+(?:called|from|based|\d+|an?\s|(?:so |very |really )?[\p{L}-]+[\s.!]*$)|(?:i|we)\s+(?:(?:really|also|just|quite|absolutely)\s+)*(?:like|love|hate|enjoy|prefer|live|work|play|study)\b|(?:i|we) (?:don['’]?t|do not) (?:like|eat|drink)\b|(?:i|we) have (?:an?|two|three|four|five|\d+) (?:\p{L}+ )?(?:dogs?|cats?|pets?|kids?|child(?:ren)?|sons?|daughters?|brothers?|sisters?|wife|husband|partner)\b)/iu;
  const ASKS_SOMETHING =
    /\?|\b(?:what|whats|how|why|when|where|who|which|should|can|could|would|does|did|is there|are there|help|fix|find|search|look up|recommend|suggest|best|tell me|show me|error|issue|problem|broken|stuck|won['’]?t|doesn['’]?t|not working)\b/i;
  const SAYS_BACK =
    /^\s*(?:lo+l|lmao|(?:ha|he){2,}h?|wow|yes|yep|yeah|yup|no|nope|nah|sure|hm+|oh|ah|right|exactly|really|same|agreed|fair(?: enough)?|makes sense|good (?:one|idea|point)|(?:that['’]?s|thats) (?:right|wrong|funny|cool|great|nice)|you['’]?re (?:right|wrong|funny|welcome))[\s.!?]*$/i;
  const isTelling = (text) => SAYS_BACK.test(text) || (TELLS.test(text) && !ASKS_SOMETHING.test(text) && text.trim().split(/\s+/).length <= 16);
  // a question about a whole subject rather than for one fact, and not about what's going on now
  const isOpenAsk = (text) =>
    /^\s*(?:why\b|explain\b|tell me (?:more )?about\b|how (?:do|does|did) (?!i\b|you\b|we\b)|(?:what|whats|what['’]s) (?:is |are )?(?:the )?(?:causes?|happens|benefits|effects|risks|pros|difference)\b|(?:is|are) .{2,60}\b(?:bad|good|safe|healthy|unhealthy|dangerous|better|worse|harmful|important|hard|difficult|worth)\b|pros and cons\b)/i.test(
      text
    ) && !NOWISH.test(text) && !/\d/.test(text);
  // something to cook: the small model knows plenty, and said a recipe "isn't available in the information provided"
  const MAKES_DISH =
    /\bhow (?:do (?:i|you)|to|can i|would i) (?:cook|bake|make) (?:[\p{L}'’-]+ ){0,3}(?:pancakes?|waffles?|cr[eê]pes?|omelett?es?|(?:scrambled|poached|fried|boiled) eggs?|toast|sandwich(?:es)?|bread|pizza|pasta|lasagn[ae]|spaghetti|carbonara|noodles?|ramen|risotto|rice|curry|chill?i|stew|soup|salad|burgers?|tacos?|burritos?|fajitas|stir[- ]fry|sushi|steak|chicken|fries|chips|pies?|cakes?|cupcakes?|brownies?|cookies?|biscuits?|scones?|muffins?|gravy|sauce|pesto|hummus|guacamole|dough|frosting|icing|custard|porridge|smoothies?|lemonade|hot chocolate)\b/iu;
  const isFoodAsk = (text) =>
    MAKES_DISH.test(text) ||
    MEM_FOOD_ASK.test(text) &&
    !/\b(?:restaurants?|takeaway|takeout|near|open|calories|history|who|when|where|why)\b/i.test(text) &&
    /\b(?:rec[ie]p(?:e|ie|ey)s?|ideas?|how (?:do i|to|do you) (?:cook|make|bake)|(?:what|something) (?:can|could|should|shall|to) (?:i |we )?(?:cook|make|bake|eat|have)|suggest\w*|recommend\w*)\b/i.test(text);
  // One dish, written out, rather than a few to choose from
  const ONE_DISH =
    /\b(?:an?|the|your|this|that) (?:[\p{L}'’-]+ ){0,4}rec[ie]p(?:e|ie|ey)\b|\brec[ie]p(?:e|ie|ey)s? for (?!me\b|us\b|dinner|lunch|breakfast|tonight|tomorrow|a picky|picky|someone|kids|two\b|one\b|\d)|\bhow (?:do i|to|do you) (?:cook|make|bake)\b/iu;
  // "Can you find me some films like Alien?", "send me a few", "any ideas for a gift?": asking for the things themselves. The small model
  // took the first word at its word ("Yes, I can find you recipes you can eat") and then told of a website that has 500 of them.
  const GIVE_ASK =
    /^\s*(?:(?:and|so|ok(?:ay)?|hey|hi|please|pls|yes|yeah|sure|then)[\s,]+)*(?:(?:can|could|would|will) (?:you|u) (?:please |pls |just )?|i(?:['’]?d| would) (?:like|love) (?:you to )?|i (?:want|need) (?:you to )?|help me )?(?:find|get|give|send|show|list|recommend|suggest|share|name)\b(?! (?:out|the|my|it|this|that|up|when|where|who|why|how|what|whether|if)\b)(?! (?:me |us )(?:out|the|my|it|this|that|when|where|who|why|how|what|whether|if|an? (?:summary|overview|explanation|answer|hint|clue|definition|moment|minute|break|hand|report|essay|article|guide|joke|riddle|poem|story))\b)|\b(?:any|some|a few|more) (?:[a-z'’-]+ ){0,2}(?:ideas?|suggestions?|recommendations?|recs)\b|^\s*what are (?:some|a few|the best)\b/i;
  // words that say nothing of what it is they want
  const GIVE_WORDS = new Set("find get give send show list recommend suggest share name please pls some any more another other others few couple want need like would could will can you ideas idea suggestions options ones one yes yeah sure okay just now actually".split(" "));
  const wantsThings = (text) => GIVE_ASK.test(text) && !WRITE_TASK.test(text) && !DETAIL_ASK.test(text);
  // What a request for things asks of the model. before: the question it leans on ("can you send me some?")
  const thingsTell = (text, { before = "", web = false, diet = "", more = false, picked = "" } = {}) => {
    const food = isFoodAsk(text),
      lvl = effort(),
      n = ["three", "five", "six", "eight"][lvl - 1];
    const suits = diet
      ? `This is for someone who says: ${diet}. Everything in it has to suit them: swap whatever doesn't for something that does, and put that in the dish's name. `
      : "";
    const what =
      food && ONE_DISH.test(text)
        ? `Write the recipe${picked ? ` for ${picked}` : ""} out, from what you know: a line on the dish, then the ingredients with amounts as a list, then numbered steps that say how long and how hot.`
        : food
          ? `Give ${n} dishes by name, from what you know, chosen to suit what they've said about themselves. Write them as a numbered list, one to a line, like “1. **Name of the dish**: About it.” About each, write ${lvl <= 1 ? "a few words on it" : lvl === 2 ? "two sentences: what's in it and how it's made" : "three or four sentences: what's in it, how it's made step by step, how long it takes, and why it suits them"}. After the list, ask in one short sentence which one they'd like the full recipe for.`
          : `Give ${n} of what they asked for, each by its real name${web ? ", taken from the results above with the result's number after it" : ", and only ones you're certain exist"}. Write them as a numbered list, one to a line, like “1. **Name**: About it.” About each, write ${lvl <= 1 ? "a few words on it" : lvl === 2 ? "a sentence or two on what it is and why it fits" : "two or three sentences on what it is and why it fits what they said"}.`;
    return (
      (before ? `\n\n(This is about what they asked before: “${before.slice(0, 300)}”)` : "") +
      `\n\n(They're asking you to do it, not whether you can. Never say "Yes, I can", never say how many a website has, and never send them to one: give them the things themselves, now. ${suits}${what}${more ? " Don't repeat any that were given earlier in the conversation." : ""} Don't mention the results.)`
    );
  };
  const isSum = (text) => !!calcHints(text) && !text.replace(SUM_WORDS, "");
  const nothingToLookUp = (text) =>
    NO_LOOKUP.test(text) ||
    isTelling(text) ||
    (WRITE_TASK.test(text) && !WRITES_FACTS.test(text)) ||
    isSum(text);

  function dressFullChat(host) {
    const neutral = pref("accent", "space") === "neutral";
    const back = pref("chatshade", "auto");
    host.dataset.accent = neutral ? "neutral" : "space";
    host.dataset.back = neutral || !["auto", "lighter", "darker"].includes(back) ? "plain" : back;
    host.style.setProperty("--zia-ai-fs", { small: "14px", large: "17px" }[pref("textsize", "medium")] || "15px");
  }

  // Behind the chat: the space's own gradient and grain. Zen keeps them on one element behind the whole window, so each chat has a copy
  // of it, under Zen's class for it: Zen's rules draw it, and any grain it has or gets. It follows the original, through a swipe
  // between spaces and as the space's colours are picked.
  const SPACE_PAINT = [
    "--zen-main-browser-background",
    "--zen-main-browser-background-old",
    "--zen-background-opacity",
    "--zen-grainy-background-opacity",
    "--zen-grainy-background-opacity-old",
  ];
  const SPACE_GRAIN = ["zen-grain-texture", "zen-grain-texture-old", "zen-show-grainy-background", "animating-background"];
  const spaceBack = document.getElementById("zen-browser-background");
  function paintBack(back) {
    for (const name of SPACE_PAINT) {
      const value = spaceBack.style.getPropertyValue(name);
      if (back.style.getPropertyValue(name) !== value) {
        back.style.setProperty(name, value); // (an empty one takes it away)
      }
    }
    for (const name of SPACE_GRAIN) {
      const value = spaceBack.getAttribute(name);
      if (value === null) {
        back.removeAttribute(name);
      } else if (back.getAttribute(name) !== value) {
        back.setAttribute(name, value);
      }
    }
  }
  const backWatch = new MutationObserver(() => {
    for (const tab of fullChats.keys()) {
      const back = tab.linkedBrowser?.closest(".browserStack")?.querySelector(".zia-ai-back");
      if (back) {
        paintBack(back);
      }
    }
  });
  if (spaceBack) {
    backWatch.observe(spaceBack, { attributes: true, attributeFilter: ["style", ...SPACE_GRAIN] });
  }
  function makeBack() {
    const back = h(
      "div",
      { className: "zia-ai-back zen-browser-generic-background" },
      h("div", { className: "zia-ai-glow" }),
      h("div", { className: "zen-browser-grain" })
    );
    paintBack(back);
    return back;
  }

  // the chat for a tab that is on the chat page: the one it has, or a new one. id: the saved chat to go on with, as its address names it
  function mountFullChat(tab, id = tab?.linkedBrowser?.currentURI?.ref || "") {
    if (stale() || !tab || tab.closing) {
      return null;
    }
    const there = fullChats.get(tab);
    if (there?.mounted) {
      return there;
    }
    there?.close(true); // the tab was put to sleep, and its box went with it
    const box = tab.linkedBrowser?.closest(".browserStack");
    if (!box) {
      return null;
    }
    const host = h("div", { className: "zia-ai-full" });
    dressFullChat(host);
    if (spaceBack) {
      host.append(makeBack());
    }
    box.append(host);
    const s = makeSession(tab, host);
    Object.defineProperty(s, "mounted", { get: () => host.isConnected });
    s.dress = () => dressFullChat(host);
    fullChats.set(tab, s);
    if (id) {
      s.reopen(id);
    } else {
      s.open();
    }
    return s;
  }
  function mountIfLoaded(tab) {
    if (!tab.hasAttribute("pending") && isChatPage(tab.linkedBrowser?.currentURI)) {
      mountFullChat(tab);
    }
  }
  // the tab in front may have come from another window, or been asleep
  let fullInFront = null;
  function syncFullChats() {
    const tab = gBrowser.selectedTab;
    mountIfLoaded(tab);
    fullChats.forEach((s) => s.dress());
    if (fullInFront !== tab) {
      fullInFront = tab;
      fullChats.get(tab)?.focusInput();
    }
  }
  // the tab went on to another page (a new one is on about:blank until its own has loaded)
  function leaveFullChat(tab) {
    const uri = tab?.linkedBrowser?.currentURI;
    if (fullChats.has(tab) && uri && uri.spec !== "about:blank" && !isChatPage(uri)) {
      fullChats.get(tab).close(true);
    }
  }

  // a question typed in the address bar (Zia's "Chat" row)
  function ask(text) {
    if (stale() || !text) {
      return;
    }
    try {
      const tab = gBrowser.addTrustedTab(CHAT_PAGE);
      const s = mountFullChat(tab, "");
      gBrowser.selectedTab = tab;
      s?.ask(text);
    } catch (e) {
      console.error("[Zia] AI sidebar: couldn't open a chat:", e);
    }
  }

  // ----- for the Library's Chats: the saved ones, from the sidebar and from tabs -----
  // the tabs a saved chat is open in, asleep ones too
  const tabsOfChat = (id) =>
    gBrowser.tabs.filter((t) => !t.closing && (fullChats.has(t) ? fullChats.get(t).id === id : t.linkedBrowser?.currentURI?.spec === `${CHAT_PAGE}#${id}`));
  // a saved chat, in the tab it's open in or a new one; without an id, an empty chat
  function openChat(id = "") {
    if (stale()) {
      return;
    }
    let tab = id && tabsOfChat(id)[0];
    if (!tab) {
      tab = gBrowser.addTrustedTab(id ? `${CHAT_PAGE}#${id}` : CHAT_PAGE);
      mountFullChat(tab, id);
    }
    gBrowser.selectedTab = tab;
  }
  const inEveryWindow = (run) => {
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      if (win.ziaAiSidebar) {
        run(win.ziaAiSidebar);
      }
    }
  };
  async function renameChat(id, title) {
    // (the ones open first: each saves its chat under the name it has)
    inEveryWindow((there) => there.chatRenamed(id, title));
    await store.rename(id, title);
  }
  // takes its tabs with it, as deleting an easel does
  async function deleteChat(id) {
    inEveryWindow((there) => there.chatDeleted(id));
    await store.remove(id);
  }
  const chatRenamed = (id, title) => everyChat().forEach((s) => s.id === id && s.retitle(title));
  const chatDeleted = (id) => tabsOfChat(id).forEach((t) => gBrowser.removeTab(t));
