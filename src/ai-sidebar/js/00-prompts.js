(() => {
  const PREF = "mod.dia-sidebar.";
  const NS = "http://www.w3.org/1999/xhtml";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const MSG = "zia-ai:text";
  const SEL_MSG = "zia-ai:selection";
  const MAX_CHARS = 24000;
  const PAGE_MAX = 160000; // how much of a page, a PDF or a file is kept; what goes to the model is picked from it to fit the question
  const MAX_REFS = 12;
  const DEFAULT_PROMPT = "Summarize this page into concise bullet points.";
  const SYSTEM =
    "You are an AI assistant living in a sidebar next to the web page the user is viewing. " +
    "Use the page content and anything the user attached (tabs, selected text, files, images). " +
    "Be concise and direct: lead with the answer, avoid filler and heavy formatting. Use markdown (short bullets, " +
    "tables and fenced code blocks only when they help). When asked to summarize, reply in 5-8 concise bullet points " +
    "(bold only key terms) with no preamble. If the page does not contain the answer, say so instead of guessing.";

  // the same in a chat with a tab to itself (43b-full-chat.js), where there's no page beside it
  const CHAT_SYSTEM =
    "You are an AI assistant in a chat that fills a tab of the user's web browser. There is no web page beside it: " +
    "use the web sources you are given, anything the user attached (tabs, files, images), and what you know. " +
    "Be concise and direct: lead with the answer, avoid filler and heavy formatting. Use markdown (short bullets, " +
    "tables and fenced code blocks only when they help). If you were given sources and they don't contain the answer, " +
    "say so instead of guessing.";

  // ---------- Skills (saved prompts) ----------
  // prompt "" = the configurable summary instruction
  const SKILLS = [
    { id: "summarize", name: "Summarize", prompt: "" },
    { id: "takeaways", name: "Key takeaways", prompt: "What are the key takeaways? Answer in a few concise bullets." },
    {
      id: "simple",
      name: "Explain simply",
      prompt: "Explain this in plain language for a curious beginner. Keep it short and add one concrete analogy.",
    },
    {
      id: "actions",
      name: "Action items",
      prompt: "List any action items, decisions or next steps from this. If there are none, say so.",
    },
    {
      id: "flashcards",
      name: "Flashcards",
      prompt: "Create 6-10 study flashcards from this. Write each as a bullet: **Q:** question — **A:** short answer.",
    },
    {
      id: "factcheck",
      name: "Fact-check",
      prompt:
        "Pick the main factual claims, say which look well supported by the text and which are unsupported, vague or need checking elsewhere. Be brief.",
    },
    {
      id: "proofread",
      name: "Proofread",
      prompt:
        "Proofread the selected or attached text (or, if there is none, the user's message). Show the corrected version first, then a short list of what you changed.",
    },
    {
      id: "translate",
      name: "Translate",
      prompt:
        "Translate the selected text into English. If nothing is selected, translate the whole page. Keep the tone, the meaning and the paragraphs.",
    },
  ];
  // shown instead of the page skills when the sidebar is open on a YouTube video
  const YT_SKILLS = [
    {
      id: "yt-summarize",
      name: "Summarize",
      prompt: "Summarize this video in 5-7 concise bullet points. Do not include any timestamps.",
    },
    {
      id: "yt-moments",
      name: "Key moments",
      prompt:
        "Identify the most important moments across the ENTIRE video, from start to finish. Give 6-10 bullets total — never one per line, and do not stop partway through. Group related content into a single moment. Begin each bullet with the [mm:ss] timestamp of the transcript line where that moment STARTS (the line whose text is about it, not the line before), then a short one-line description. If a Chapters list is given, give one bullet per chapter, starting with exactly that chapter's listed time and naming the chapter. Bold at most one key term per bullet.",
    },
    {
      id: "yt-takeaways",
      name: "Takeaways",
      prompt: "What are the main takeaways from this video? Answer in a few concise bullet points with no timestamps.",
    },
    { id: "yt-tldr", name: "TL;DR", prompt: "Give a two-sentence TL;DR of this video. No timestamps." },
  ];
  // appended to the system prompt whenever a search tool is available, so the model searches on its own
  const SEARCH_NUDGE =
    "You have a live web search tool. Use it automatically, without asking permission, whenever the answer depends on current, recent or outside information " +
    "(news, prices, scores, weather, people, companies, products, software versions, events, anything described as latest or current) or whenever you are not sure. " +
    "Do not search for questions about the page itself, rewriting, translating, math, or timeless knowledge. " +
    "Write specific search queries: use the real names, product or version numbers and the year instead of words like it/this/that, " +
    'work out what "it" is from the page and the chat, ask for the exact fact you need (price, release date, specs, score, fix) rather than the bare topic, and drop filler words. ' +
    "If the first results are off-target or do not answer the question, search again with different, more specific wording before you answer. " +
    "When you do need to look something up, first say one short, friendly sentence about what the page already tells them (or doesn't) and that you're checking further, then search, then carry on with the answer.";
  // How a good query is written. Shared by the routers below so models without a search tool search for the right thing.
  const QUERY_RULES =
    "HOW TO WRITE THE QUERY: it must find the exact thing the user means, so make it specific. " +
    "Replace it/this/that/they/he/she with the real name, taken from the page title, the page excerpt or the recent chat. " +
    "Keep the distinctive words: names, products, model or version numbers, places, error messages. Add the year when the question is about something latest, current or new. " +
    "Drop filler such as please, can you, tell me, search for, what is. Ask for the specific fact wanted (price, release date, specs, score, how to fix) instead of only the topic. " +
    "Use double quotes only around an exact name or error message that must match word for word. One topic per query, usually 3 to 9 words, never a full sentence. " +
    "Examples: page 'Framework Laptop 13 review', user 'how much is it?' -> SEARCH: framework laptop 13 price. " +
    "Chat about the Lakers, user 'who won last night?' -> SEARCH: lakers game result last night. " +
    "User 'why do I get ECONNREFUSED 127.0.0.1:5432' -> SEARCH: ECONNREFUSED 127.0.0.1:5432 postgres fix. " +
    "Only when the question has two separate parts or one query may miss, add an extra line ALT: with a second query for the other part or from a different angle.";
  // A dedicated step that writes the query from the whole conversation (used for every web search, whichever model is chosen)
  const QUERY_WRITER_SYSTEM =
    "You write the web search query for a browser assistant. You are given the page the user is on, the conversation so far and the user's latest message. " +
    "Do not copy the latest message. Work out what the user actually wants to find out right now, using the whole conversation: their earlier questions, the answers already given, " +
    "what 'it', 'that', 'them', 'the second one', 'more' or 'what about X' refers to, and the page they are on. Then write the query a careful researcher would type to find exactly that. " +
    "Reply with exactly two lines. First line: SAY: one short, casual first-person sentence (max 25 words) spoken to the user as \"you\" (never describing the user or the page's author in the third person) about what the page already tells them, if anything, and that you're looking further. Second line: SEARCH: followed by the query. " +
    QUERY_RULES +
    " Never add anything else.";
  // The same in a chat with no page (43b-full-chat.js). It isn't asked for a sentence to say first: with no page to tell of, the small
  // model made one up ("the page says Paris is the capital"), and put its own answer in the query
  // (the other rules' examples lean on a page too, so it has its own, mostly of follow-up questions)
  const QUERY_WRITER_CHAT =
    "You write the web search query for a chat assistant. You get the conversation so far and the user's latest message, which may be a short follow-up. " +
    "Write what the user would have typed into a search engine to ask the latest message on its own. " +
    "If it leans on the conversation ('it', 'there', 'and X?', 'what about X?'), put in the real name or carry the earlier question over to the new subject; otherwise use its own words and leave the earlier subject out. " +
    "Keep names, numbers and versions. Never put an answer or a guess in the query, and add a year only when the user asks for something latest or current. 3 to 9 words, one topic, no full sentence.\n" +
    "Examples:\n" +
    "User: how tall is the eiffel tower / Latest: and big ben? -> SEARCH: big ben height\n" +
    "User: best laptops for students / Latest: which has the longest battery? -> SEARCH: student laptop longest battery life\n" +
    "User: who wrote dune / Assistant: Frank Herbert wrote Dune. / Latest: when did he die -> SEARCH: frank herbert death date\n" +
    "User: how do i boil eggs / Latest: is node 24 lts yet -> SEARCH: node 24 lts release\n" +
    "Reply with exactly one line: SEARCH: followed by the query. Nothing else.";
  // For models without a built-in search tool: one quick call decides whether (and what) to search
  const ROUTER_SYSTEM =
    "You help a browser assistant decide whether it must look further than the page the user is viewing to answer their latest message. " +
    "Reply with exactly NO when the page excerpt (or general knowledge, rewriting, summarizing, translating, math, coding help) is enough. " +
    "Otherwise reply with two lines. First line: SAY: one short, casual sentence in the first person (max 25 words) spoken to the user as \"you\" (never describing the user or the page's author in the third person) saying what the page does or doesn't tell them about their question and that you're going to look further. " +
    "If you are not sure what the page says, just say you'll look it up. Second line: SEARCH: followed by one specific web search query (see the rules below), or LINKS: followed by comma-separated numbers from the supplied page-link list (no more than the number allowed). " +
    "Choose LINKS when the user asks about a link embedded in the page and one of the listed links fits. " +
    "Choose a search for news, recent or changing facts, prices, products, people or companies you may not know, facts the page doesn't contain, or when the user asks to look something up online. " +
    QUERY_RULES +
    " Never add anything else.";
  const ROUTER_LINKS =
    "You help a browser assistant decide whether it should open links that are embedded in the page the user is viewing, to answer their latest message. You may only use the numbered links in the supplied list: there is no web search. " +
    "Reply with exactly NO when the page excerpt is enough. Otherwise reply with two lines. First line: SAY: one short, casual sentence in the first person (max 25 words) spoken to the user as \"you\" (never describing the user or the page's author in the third person) saying what the page does or doesn't tell them and that you'll check a link on the page. " +
    "Second line: LINKS: followed by comma-separated numbers from the list, no more than the number allowed (when the user asks to open or read links in general, pick that many). Never add anything else.";
  const ROUTER_FORCED =
    "Act on the user's latest message using the recent chat, the page excerpt and the supplied page-link list. Reply with two lines. First line: SAY: one short, casual first-person sentence (max 25 words) spoken to the user as \"you\" (never describing the user or the page's author in the third person) about what the page already tells them, if anything, and that you're going to look further. " +
    "Second line: if they ask to search/read/follow links embedded in the current page, LINKS: followed by the relevant numbers from the list (no more than the number allowed); otherwise SEARCH: followed by the single best web search query (see the rules below). " +
    QUERY_RULES +
    " Never add anything else.";
  // @formats: steer the shape of the answer
  const FORMATS = [
    { id: "list", name: "list", hint: "Bulleted list", prompt: "Format the answer as a concise bulleted list." },
    { id: "table", name: "table", hint: "Markdown table", prompt: "Present the answer as a markdown table." },
    {
      id: "code",
      name: "code",
      hint: "Code blocks",
      prompt: "Answer with code in fenced code blocks and minimal prose.",
    },
    {
      id: "email",
      name: "email",
      hint: "Ready-to-send email",
      prompt: "Write the answer as a ready-to-send email: subject line, greeting, body, sign-off.",
    },
    { id: "tldr", name: "tldr", hint: "Two sentences max", prompt: "Answer in two sentences at most." },
    { id: "steps", name: "steps", hint: "Numbered steps", prompt: "Format the answer as short numbered steps." },
  ];
  // the protocol for "@Tabs": the model proposes actions, the user confirms them with one click
  const TABS_PROTOCOL =
    "The user wants to manage their open tabs. Their open tabs are listed above with numeric ids. Explain briefly what you'd do, " +
    "then END your reply with ONE fenced block tagged `tabs` containing JSON: " +
    '{"actions":[{"type":"close","ids":[1,2]},{"type":"group","ids":[3,4],"name":"Short name"},{"type":"open","urls":["https://…"]},{"type":"switch","id":5}]}. ' +
    "Only use ids from the list. Never close pinned tabs. The user will review and confirm before anything happens.";

  const ICONS = {
    gauge: "M2.5 11.5a5.5 5.5 0 1 1 11 0M8 11.5l2.6-3.2",
    chat: "M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H8l-3 2.5V11H4.5A1.5 1.5 0 0 1 3 9.5z",
    new: "M7 3H4.5A1.5 1.5 0 0 0 3 4.5v7A1.5 1.5 0 0 0 4.5 13h7a1.5 1.5 0 0 0 1.5-1.5V9M11.3 2.7l2 2L8 10l-2.7.7L6 8z",
    close: "M4 4l8 8M12 4l-8 8",
    send: "M8 13V3M3.5 7.5L8 3l4.5 4.5",
    stop: "M5 3.5h6A1.5 1.5 0 0 1 12.5 5v6a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 11V5A1.5 1.5 0 0 1 5 3.5z",
    pause:
      "M4.7 3.5h1.9a.2.2 0 0 1 .2.2v8.6a.2.2 0 0 1-.2.2H4.7a.2.2 0 0 1-.2-.2V3.7a.2.2 0 0 1 .2-.2zM9.4 3.5h1.9a.2.2 0 0 1 .2.2v8.6a.2.2 0 0 1-.2.2H9.4a.2.2 0 0 1-.2-.2V3.7a.2.2 0 0 1 .2-.2z",
    history: "M8 3.2a4.8 4.8 0 1 1-4.5 3.2M2.6 3v3.4H6M8 5.6V8l1.7 1.1",
    plus: "M8 3.5v9M3.5 8h9",
    minus: "M3.5 8h9",
    clip: "M10.8 6.2L6.6 10.4a1.3 1.3 0 0 0 1.9 1.9l4.3-4.3a2.8 2.8 0 0 0-4-4L4.6 8.3a4.3 4.3 0 0 0 6.1 6.1l2-2",
    spark:
      "M6.5 2.5l1.2 3.3 3.3 1.2-3.3 1.2-1.2 3.3-1.2-3.3L2 7l3.3-1.2zM12 9.5l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z",
    edit: "M3 13l.7-2.8 6.9-6.9a1.4 1.4 0 0 1 2 2L5.8 12.3z",
    copy: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
    refresh: "M13 8a5 5 0 1 1-1.6-3.7M13 2.8v2.7h-2.7",
    trash: "M3.5 4.5h9M6.5 4.5V3h3v1.5M5 4.5l.5 8h5l.5-8",
    search: "M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM10.5 10.5l3 3",
    chev: "M4.5 6.5L8 10l3.5-3.5",
    page: "M4 2.5h5l3 3v8H4zM9 2.5v3h3",
    folder: "M2.5 4.5h4l1.2 1.5h5.8v6.5h-11z",
    tabs: "M3.5 3h9A1.5 1.5 0 0 1 14 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7A1.5 1.5 0 0 1 3.5 3zM2 6.5h12M4.6 4.8h.01M6.6 4.8h.01",
    play: "M5.5 3.8v8.4L12 8z",
    check: "M3.5 8.5l3 3 6-6.5",
    sidebar:
      "M3.5 3h9A1.5 1.5 0 0 1 14 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7A1.5 1.5 0 0 1 3.5 3zM9.5 3v10M11.4 6.2v3.6",
    chevs: "M5.5 6.3L8 3.8l2.5 2.5M5.5 9.7L8 12.2l2.5-2.5",
    camera:
      "M2 6.4A1.4 1.4 0 0 1 3.4 5h1.5l.9-1.5h4.4l.9 1.5h1.5A1.4 1.4 0 0 1 14 6.4v5.2a1.4 1.4 0 0 1-1.4 1.4H3.4A1.4 1.4 0 0 1 2 11.6zM8 10.6a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2z",
    globe:
      "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM2.5 8h11M8 2.5c1.6 1.5 2.4 3.4 2.4 5.5S9.6 12 8 13.5C6.4 12 5.6 10.1 5.6 8S6.4 4 8 2.5z",
    drop: "M8 11V3M4.5 6.5L8 3l3.5 3.5M3 11.5v1A1.5 1.5 0 0 0 4.5 14h7a1.5 1.5 0 0 0 1.5-1.5v-1",
    calendar:
      "M3.5 4h9A1.5 1.5 0 0 1 14 5.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-6A1.5 1.5 0 0 1 3.5 4zM2 7h12M5.3 2.5v3M10.7 2.5v3",
    insert: "M8 2.5v7M5 6.8L8 9.8l3-3M3 13h10",
    // Tabler's brain, at this set's 16 px
    memory:
      "M10.33 8.67a2.33 2.33 0 0 0 -2.33 2.33v0.67a2.33 2.33 0 0 0 4.67 0v-1.2M5.67 8.67a2.33 2.33 0 0 1 2.33 2.33v0.67a2.33 2.33 0 0 1 -4.67 0v-1.2M11.67 10.67a2.33 2.33 0 0 0 0 -4.67h-0.33M12.67 6.2v-1.87a2.33 2.33 0 0 0 -4.67 0M4.33 10.67a2.33 2.33 0 0 1 0 -4.67h0.33M3.33 6.2v-1.87a2.33 2.33 0 0 1 4.67 0v6.67",
    block: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM4.1 4.1l7.8 7.8",
  };
  const FILLED = new Set(["stop", "play", "pause"]);
  // drawn as a path for each part, as the parts move on their own (13b-button-motion.css)
  const IN_PARTS = new Set(["camera", "pause", "new", "history", "chevs", "spark"]);
  // (these ones' parts cross each other, which shows in a see-through colour: only on their own buttons, where they're drawn solid)
  const IN_CROSSING_PARTS = new Set(["tabs", "globe", "sidebar"]);

  // Logos for the setup guide and the header's model button: MIT-licensed artwork from LobeHub Icons (github.com/lobehub/lobe-icons). The marks belong to their owners.
  const LOGOS = {
    apple: {
      d: "M11.932 6.908c.95 0 2.727-1.291 4.595-1.1.782.032 2.976.316 4.388 2.38-.113.069-2.622 1.528-2.593 4.565.034 3.617 3.166 4.828 3.221 4.85-.029.086-.506 1.723-1.658 3.416-1.002 1.463-2.039 2.919-3.675 2.95-1.606.03-2.125-.955-3.96-.955s-2.409.923-3.931.984c-1.581.06-2.78-1.58-3.79-3.037-2.065-2.98-3.64-8.422-1.527-12.087 1.051-1.824 2.93-2.98 4.969-3.009 1.549-.032 3.011 1.043 3.96 1.043zM16.552 0c.153 1.407-.411 2.817-1.251 3.833-.837 1.013-2.214 1.804-3.555 1.7-.185-1.378.495-2.814 1.27-3.712C13.883.805 15.346.05 16.553 0z",
    },
    gemini: {
      c: "#3186FF",
      d: "M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z",
    },
    claude: {
      c: "#D97757",
      d: "M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z",
    },
    openai: {
      d: "M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z",
    },
    deepseek: {
      c: "#4D6BFE",
      d: "M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588zM11.581 18c-2.089-1.642-3.102-2.183-3.52-2.16-.392.024-.321.471-.235.763.09.288.207.486.371.739.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.167-1.361-.802-2.5-1.86-3.301-3.307-.774-1.393-1.224-2.887-1.298-4.482-.02-.386.093-.522.477-.592a4.696 4.696 0 011.529-.039c2.132.312 3.946 1.265 5.468 2.774.868.86 1.525 1.887 2.202 2.891.72 1.066 1.494 2.082 2.48 2.914.348.292.625.514.891.677-.802.09-2.14.11-3.054-.614zm1-6.44a.306.306 0 01.415-.287.302.302 0 01.2.288.306.306 0 01-.31.307.303.303 0 01-.304-.308zm3.11 1.596c-.2.081-.399.151-.59.16a1.245 1.245 0 01-.798-.254c-.274-.23-.47-.358-.552-.758a1.73 1.73 0 01.016-.588c.07-.327-.008-.537-.239-.727-.187-.156-.426-.199-.688-.199a.559.559 0 01-.254-.078c-.11-.054-.2-.19-.114-.358.028-.054.16-.186.192-.21.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.391.451.462.576.685.914.176.265.336.537.445.848.067.195-.019.354-.25.452z",
    },
    ollama: {
      d: "M7.905 1.09c.216.085.411.225.588.41.295.306.544.744.734 1.263.191.522.315 1.1.362 1.68a5.054 5.054 0 012.049-.636l.051-.004c.87-.07 1.73.087 2.48.474.101.053.2.11.297.17.05-.569.172-1.134.36-1.644.19-.52.439-.957.733-1.264a1.67 1.67 0 01.589-.41c.257-.1.53-.118.796-.042.401.114.745.368 1.016.737.248.337.434.769.561 1.287.23.934.27 2.163.115 3.645l.053.04.026.019c.757.576 1.284 1.397 1.563 2.35.435 1.487.216 3.155-.534 4.088l-.018.021.002.003c.417.762.67 1.567.724 2.4l.002.03c.064 1.065-.2 2.137-.814 3.19l-.007.01.01.024c.472 1.157.62 2.322.438 3.486l-.006.039a.651.651 0 01-.747.536.648.648 0 01-.54-.742c.167-1.033.01-2.069-.48-3.123a.643.643 0 01.04-.617l.004-.006c.604-.924.854-1.83.8-2.72-.046-.779-.325-1.544-.8-2.273a.644.644 0 01.18-.886l.009-.006c.243-.159.467-.565.58-1.12a4.229 4.229 0 00-.095-1.974c-.205-.7-.58-1.284-1.105-1.683-.595-.454-1.383-.673-2.38-.61a.653.653 0 01-.632-.371c-.314-.665-.772-1.141-1.343-1.436a3.288 3.288 0 00-1.772-.332c-1.245.099-2.343.801-2.67 1.686a.652.652 0 01-.61.425c-1.067.002-1.893.252-2.497.703-.522.39-.878.935-1.066 1.588a4.07 4.07 0 00-.068 1.886c.112.558.331 1.02.582 1.269l.008.007c.212.207.257.53.109.785-.36.622-.629 1.549-.673 2.44-.05 1.018.186 1.902.719 2.536l.016.019a.643.643 0 01.095.69c-.576 1.236-.753 2.252-.562 3.052a.652.652 0 01-1.269.298c-.243-1.018-.078-2.184.473-3.498l.014-.035-.008-.012a4.339 4.339 0 01-.598-1.309l-.005-.019a5.764 5.764 0 01-.177-1.785c.044-.91.278-1.842.622-2.59l.012-.026-.002-.002c-.293-.418-.51-.953-.63-1.545l-.005-.024a5.352 5.352 0 01.093-2.49c.262-.915.777-1.701 1.536-2.269.06-.045.123-.09.186-.132-.159-1.493-.119-2.73.112-3.67.127-.518.314-.95.562-1.287.27-.368.614-.622 1.015-.737.266-.076.54-.059.797.042zm4.116 9.09c.936 0 1.8.313 2.446.855.63.527 1.005 1.235 1.005 1.94 0 .888-.406 1.58-1.133 2.022-.62.375-1.451.557-2.403.557-1.009 0-1.871-.259-2.493-.734-.617-.47-.963-1.13-.963-1.845 0-.707.398-1.417 1.056-1.946.668-.537 1.55-.849 2.485-.849zm0 .896a3.07 3.07 0 00-1.916.65c-.461.37-.722.835-.722 1.25 0 .428.21.829.61 1.134.455.347 1.124.548 1.943.548.799 0 1.473-.147 1.932-.426.463-.28.7-.686.7-1.257 0-.423-.246-.89-.683-1.256-.484-.405-1.14-.643-1.864-.643zm.662 1.21l.004.004c.12.151.095.37-.056.49l-.292.23v.446a.375.375 0 01-.376.373.375.375 0 01-.376-.373v-.46l-.271-.218a.347.347 0 01-.052-.49.353.353 0 01.494-.051l.215.172.22-.174a.353.353 0 01.49.051zm-5.04-1.919c.478 0 .867.39.867.871a.87.87 0 01-.868.871.87.87 0 01-.867-.87.87.87 0 01.867-.872zm8.706 0c.48 0 .868.39.868.871a.87.87 0 01-.868.871.87.87 0 01-.867-.87.87.87 0 01.867-.872zM7.44 2.3l-.003.002a.659.659 0 00-.285.238l-.005.006c-.138.189-.258.467-.348.832-.17.692-.216 1.631-.124 2.782.43-.128.899-.208 1.404-.237l.01-.001.019-.034c.046-.082.095-.161.148-.239.123-.771.022-1.692-.253-2.444-.134-.364-.297-.65-.453-.813a.628.628 0 00-.107-.09L7.44 2.3zm9.174.04l-.002.001a.628.628 0 00-.107.09c-.156.163-.32.45-.453.814-.29.794-.387 1.776-.23 2.572l.058.097.008.014h.03a5.184 5.184 0 011.466.212c.086-1.124.038-2.043-.128-2.722-.09-.365-.21-.643-.349-.832l-.004-.006a.659.659 0 00-.285-.239h-.004z",
    },
    meta: {
      d: "M6.897 4c1.915 0 3.516.932 5.43 3.376l.282-.373c.19-.246.383-.484.58-.71l.313-.35C14.588 4.788 15.792 4 17.225 4c1.273 0 2.469.557 3.491 1.516l.218.213c1.73 1.765 2.917 4.71 3.053 8.026l.011.392.002.25c0 1.501-.28 2.759-.818 3.7l-.14.23-.108.153c-.301.42-.664.758-1.086 1.009l-.265.142-.087.04a3.493 3.493 0 01-.302.118 4.117 4.117 0 01-1.33.208c-.524 0-.996-.067-1.438-.215-.614-.204-1.163-.56-1.726-1.116l-.227-.235c-.753-.812-1.534-1.976-2.493-3.586l-1.43-2.41-.544-.895-1.766 3.13-.343.592C7.597 19.156 6.227 20 4.356 20c-1.21 0-2.205-.42-2.936-1.182l-.168-.184c-.484-.573-.837-1.311-1.043-2.189l-.067-.32a8.69 8.69 0 01-.136-1.288L0 14.468c.002-.745.06-1.49.174-2.23l.1-.573c.298-1.53.828-2.958 1.536-4.157l.209-.34c1.177-1.83 2.789-3.053 4.615-3.16L6.897 4zm-.033 2.615l-.201.01c-.83.083-1.606.673-2.252 1.577l-.138.199-.01.018c-.67 1.017-1.185 2.378-1.456 3.845l-.004.022a12.591 12.591 0 00-.207 2.254l.002.188c.004.18.017.36.04.54l.043.291c.092.503.257.908.486 1.208l.117.137c.303.323.698.492 1.17.492 1.1 0 1.796-.676 3.696-3.641l2.175-3.4.454-.701-.139-.198C9.11 7.3 8.084 6.616 6.864 6.616zm10.196-.552l-.176.007c-.635.048-1.223.359-1.82.933l-.196.198c-.439.462-.887 1.064-1.367 1.807l.266.398c.18.274.362.56.55.858l.293.475 1.396 2.335.695 1.114c.583.926 1.03 1.6 1.408 2.082l.213.262c.282.326.529.54.777.673l.102.05c.227.1.457.138.718.138.176.002.35-.023.518-.073.338-.104.61-.32.813-.637l.095-.163.077-.162c.194-.459.29-1.06.29-1.785l-.006-.449c-.08-2.871-.938-5.372-2.2-6.798l-.176-.189c-.67-.683-1.444-1.074-2.27-1.074z",
    },
    mistral: {
      d: "M3.428 3.4h3.429v3.428h3.429v3.429h-.002 3.431V6.828h3.427V3.4h3.43v13.714H24v3.429H13.714v-3.428h-3.428v-3.429h-3.43v3.428h3.43v3.429H0v-3.429h3.428V3.4zm10.286 13.715h3.428v-3.429h-3.427v3.429z",
    },
    qwen: {
      d: "M19.713 2.825h-5.907c0-.251-.066-.503-.196-.728L12.819.728A1.46 1.46 0 0 0 11.559 0h-1.58c-.52 0-1 .275-1.26.728l-2.42 4.19a1.45 1.45 0 0 0 0 1.453l.791 1.37c.26.448.74.727 1.26.727h11.36c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-.79-1.37a1.46 1.46 0 0 0-1.26-.728zM.195 9.905l2.951 5.115a1.46 1.46 0 0 0-.531.531l-.791 1.37a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h4.84c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451L5.086 7.083a1.46 1.46 0 0 0-1.26-.728h-1.58c-.52 0-1 .276-1.26.728l-.79 1.37a1.45 1.45 0 0 0 0 1.452m15.888 13.367 2.951-5.115c.217.125.469.196.728.196h1.582c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-2.42-4.191a1.46 1.46 0 0 0-1.259-.728h-1.582c-.52 0-1 .276-1.259.728l-5.678 9.838a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h1.582c.52 0 1-.275 1.26-.728z",
    },
    grok: {
      d: "M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815",
    },
    kimi: {
      d: "M21.846 0a1.923 1.923 0 110 3.846H20.15a.226.226 0 01-.227-.226V1.923C19.923.861 20.784 0 21.846 0zM11.065 11.199l7.257-7.2c.137-.136.06-.41-.116-.41H14.3a.164.164 0 00-.117.051l-7.82 7.756c-.122.12-.302.013-.302-.179V3.82c0-.127-.083-.23-.185-.23H3.186c-.103 0-.186.103-.186.23V19.77c0 .128.083.23.186.23h2.69c.103 0 .186-.102.186-.23v-3.25c0-.069.025-.135.069-.178l2.424-2.406a.158.158 0 01.205-.023l6.484 4.772a7.677 7.677 0 003.453 1.283c.108.012.2-.095.2-.23v-3.06c0-.117-.07-.212-.164-.227a5.028 5.028 0 01-2.027-.807l-5.613-4.064c-.117-.078-.132-.279-.028-.381z",
    },
    perplexity: {
      d: "M19.785 0v7.272H22.5V17.62h-2.935V24l-7.037-6.194v6.145h-1.091v-6.152L4.392 24v-6.465H1.5V7.188h2.884V0l7.053 6.494V.19h1.09v6.49L19.786 0zm-7.257 9.044v7.319l5.946 5.234V14.44l-5.946-5.397zm-1.099-.08l-5.946 5.398v7.235l5.946-5.234V8.965zm8.136 7.58h1.844V8.349H13.46l6.105 5.54v2.655zm-8.982-8.28H2.59v8.195h1.8v-2.576l6.192-5.62zM5.475 2.476v4.71h5.115l-5.115-4.71zm13.219 0l-5.115 4.71h5.115v-4.71z",
    },
    openrouter: {
      d: "M18.654 3.87a5.087 5.087 0 110 10.174L23.7 19.09c.64.641.187 1.737-.72 1.737H8.48a8.479 8.479 0 010-16.958h10.175zM8.479 7.26a5.087 5.087 0 100 10.176 5.087 5.087 0 000-10.175z",
    },
    lmstudio: {
      d: "M2.84 2a1.273 1.273 0 100 2.547h10.287a1.274 1.274 0 000-2.547H2.84zM7.935 5.33a1.273 1.273 0 000 2.548H18.22a1.274 1.274 0 000-2.547H7.935zM3.624 9.935c0-.704.57-1.274 1.274-1.274h10.286a1.273 1.273 0 010 2.547H4.898c-.703 0-1.274-.57-1.274-1.273zM1.273 12.188a1.273 1.273 0 100 2.547H11.56a1.274 1.274 0 000-2.547H1.273zM3.624 16.792c0-.704.57-1.274 1.274-1.274h10.286a1.273 1.273 0 110 2.547H4.898c-.703 0-1.274-.57-1.274-1.273zM13.029 18.849a1.273 1.273 0 100 2.547h5.78a1.273 1.273 0 100-2.547h-5.78z",
    },
  };
  // Which logo a model gets: whose model it is, going by its id; failing that, the service it's reached through, then the name you
  // gave it. "" when none of them says. (Ollama's own name has "llama" in it, and a DeepSeek distilled from Llama or Qwen is DeepSeek's.)
  const LOGO_FOR = [
    ["deepseek", /deepseek/],
    ["claude", /claude|anthropic/],
    ["gemini", /gemini|gemma|googleapis/],
    ["qwen", /qwen|qwq|qvq/],
    ["mistral", /mi[sx]tral|(code|dev|magi|mini)stral|pixtral/],
    ["grok", /grok|(^|\.)x\.ai/],
    ["kimi", /kimi|moonshot/],
    ["perplexity", /perplexity|^sonar/],
    ["meta", /(?<!o)llama/],
    ["openai", /gpt|openai|codex|(^|\/)o\d/],
    ["openrouter", /openrouter/],
    ["ollama", /ollama|:11434$/],
    ["lmstudio", /lm ?studio|:1234$/],
  ];
  const logoFor = (m) => {
    if (m.builtin) {
      return "apple";
    }
    const known = { gemini: "gemini", anthropic: "claude" }[m.type];
    if (known) {
      return known;
    }
    const host = String(m.base || "").split("/")[2];
    for (const text of [m.model, host, m.name]) {
      const hit = LOGO_FOR.find(([, re]) => re.test(String(text || "").toLowerCase()));
      if (hit) {
        return hit[0];
      }
    }
    return "";
  };
  function logoSvg(key) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "zia-ai-logo-svg");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", LOGOS[key].d);
    path.setAttribute("fill", "currentColor");
    path.setAttribute("fill-rule", "evenodd");
    svg.append(path);
    return svg;
  }

  // A "page" is a real web page in the tab. A new tab, a blank tab or a browser-internal page isn't one, and the
  // sidebar can't be opened there.
  const tabHasPage = (t) => {
    try {
      return /^https?$/.test(t?.linkedBrowser?.currentURI?.scheme || "") && !t.hasAttribute?.("zen-empty-tab");
    } catch {
      return false;
    }
  };
  // AppConstants is the reliable answer; navigator.platform can be spoofed by fingerprinting protection
  const IS_MAC = (() => {
    try {
      return (
        ChromeUtils.importESModule("resource://gre/modules/AppConstants.sys.mjs").AppConstants.platform === "macosx"
      );
    } catch {
      return navigator.platform.startsWith("Mac");
    }
  })();
  const HAS_APPLE = IS_MAC; // Apple Intelligence is macOS-only: on Windows and Linux it is never listed, offered or mentioned
  const THIS_DEVICE = IS_MAC ? "this Mac" : "this computer";
  // small, quick motions through the Web Animations API, skipped when the system asks for reduced motion
  const bump = (el, frames, ms = 240) => {
    try {
      if (el?.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        el.animate(frames, { duration: ms, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      }
    } catch {}
  };
  const SHORTCUT = IS_MAC ? "⌘E" : "Ctrl+E";
  const isLetterE = (e) => (/^[a-z]$/i.test(e.key || "") ? e.key.toLowerCase() === "e" : e.code === "KeyE");
  const isToggleKey = (e) =>
    isLetterE(e) && !e.altKey && !e.shiftKey && (IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);

  window.ziaAiSidebar?.destroy();
  // Each load of the script in this window gets a number; only the newest copy may act, so a copy
  // that never finished starting up can't open a second sidebar when you press the shortcut.
  const COPY = (window.__ziaAiSidebarCopy = (window.__ziaAiSidebarCopy || 0) + 1);
  const stale = () => window.__ziaAiSidebarCopy !== COPY;
  for (const p of document.querySelectorAll("#zia-ai-dock, .zia-ai-full")) {
    p.remove();
  }

