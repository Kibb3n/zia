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
  const isSum = (text) => !!calcHints(text) && !text.replace(SUM_WORDS, "");
  const nothingToLookUp = (text) =>
    NO_LOOKUP.test(text) ||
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
