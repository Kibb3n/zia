  // ---------- pictures in an answer ----------
  // Asked for ("show me pictures of a red panda", "what does it look like?"), or shown unasked where seeing the thing helps: a person, a
  // place, an animal, a dish, the films it recommends. What to show is worked out here in code, not by the model, so every model has them,
  // the small on-device one too. They come from Wikipedia and Wikimedia Commons (no key needed, and each has a page to open), or from Brave
  // or SearXNG when that's the search engine. Only the name of the thing is sent, without cookies. Unless you ask for pictures yourself,
  // nothing is looked up with the globe off.
  const PIC_MOST = 6;
  const picturesOn = () => bool("pictures", true);
  // nothing here is looked up, whoever asks: searches for these come back with pictures nobody wants in a chat
  const PIC_NEVER =
    /\b(?:porn\w*|nudes?|nudity|naked|nsfw|sex|sexual\w*|sexy|erotic\w*|hentai|fetish\w*|genital\w*|penis\w*|vagina\w*|vulva\w*|breasts?|nipples?|gore|gory|corpses?|beheading\w*|mutilat\w*|suicide|self-harm)\b/i;
  // nor shown without being asked for
  const PIC_GRIM =
    /\b(?:murder\w*|massacres?|genocide|holocaust|killings?|killer|terroris\w*|shootings?|bombings?|executions?|torture|slavery|rapes?|rapist|abuse|disease|disorder|syndrome|infection|cancer|tumou?rs?|injur\w*|wounds?|surgery|medical|symptoms?|rash|parasit\w*|drugs?)\b/i;
  // Wikipedia's one-line description of something there's a point in seeing (not "Concept in economics")
  const PIC_SIGHT =
    /\b(?:species|subspecies|breeds?|genus|mammals?|birds?|reptiles?|fish|insects?|dinosaurs?|animals?|plants?|flowers?|trees?|fruits?|vegetables?|mushrooms?|dish(?:es)?|foods?|sandwich\w*|desserts?|cakes?|bread|pasta|pizza|soup|stew|salad|cheese|sauce|snacks?|pastr(?:y|ies)|cookies?|biscuits?|breakfast|meat|drinks?|cocktails?|beverages?|cit(?:y|ies)|towns?|villages?|capital|islands?|archipelago|mountains?|volcano|rivers?|lakes?|waterfalls?|beach|regions?|municipality|province|county|coast|peninsula|commune|resort|deserts?|canyon|valley|glacier|national park|parks?|gardens?|buildings?|skyscraper|towers?|bridges?|castles?|fort(?:ress)?|palaces?|church|cathedral|basilica|mosque|temples?|museums?|monuments?|mausoleum|amphitheat\w+|stadiums?|landmarks?|statues?|district|neighbou?rhood|films?|television|tv series|sitcom|anime|manga|novels?|books?|albums?|video games?|board games?|paintings?|sculptures?|musical instruments?|cars?|automobiles?|suv|motorcycles?|aircraft|airliner|ships?|locomotives?|trains?|spacecraft|rover|telescope|smartphones?|consoles?|laptops?|headphones|cameras?|planets?|dwarf planet|moons?|galax(?:y|ies)|nebula|constellation|mineral|gemstone|garment|clothing|furniture|dance|sport|actor|actress|singers?|rapper|musicians?|composer|band|artist|painter|writer|author|poet|footballer|athlete|player|driver|politician|president|prime minister|monarch|king|queen|emperor|pharaoh|scientist|physicist|chemist|mathematician|philosopher|inventor|explorer|astronaut|businessman|businesswoman|business magnate|director|comedian|chef|character)\b|\((?:born |c\. )?\d{3,4}|\d{4}\s*[–-]\s*\d{4}/i;
  // what sort of thing a list is of: the words to look for, how Wikipedia tells its page from others of the same name, and how it's described
  const PIC_SORTS = [
    { ask: /\b(?:films?|movies?)\b/i, tag: "film", desc: /\bfilms?\b/i },
    { ask: /\b(?:(?:tv|television) (?:shows?|series|programmes?)|sitcoms?|series|shows? (?:to watch|like))\b/i, tag: "TV series", desc: /\b(?:television|tv|series|sitcom|drama)\b/i },
    { ask: /\banime\b/i, tag: "TV series", desc: /\b(?:anime|manga|series|film)\b/i },
    { ask: /\b(?:books?|novels?)\b/i, tag: "novel", desc: /\b(?:novels?|books?|novella|memoir|series|collection)\b/i },
    { ask: /\b(?:video ?games?|games?)\b/i, tag: "video game", desc: /\bgames?\b/i },
    { ask: /\b(?:albums?|records?)\b/i, tag: "album", desc: /\balbums?\b/i },
    { ask: /\b(?:bands?|singers?|artists?|musicians?)\b/i, tag: "band", desc: /\b(?:band|group|duo|singer|rapper|musician|artist|songwriter|composer|painter)\b/i },
  ];
  const PIC_FOOD = {
    tag: "food",
    not: /\b(?:films?|series|albums?|songs?|bands?|company|brand|chain|same term|novel|character|surname|village|town)\b|\d{4}/i, // (not every dish is described as one: "Purée made from apples")
    desc: /\b(?:dish(?:es)?|foods?|sandwich\w*|desserts?|cakes?|bread|pasta|noodles?|pizza|soup|stew|curry|salad|cheese|sauce|dip|snacks?|pastr(?:y|ies)|pies?|cookies?|biscuits?|breakfast|porridge|meat|chicken|sausages?|potato\w*|rice|eggs?|vegetables?|fruits?|drinks?|cocktails?|beverages?|confection\w*|cuisine|condiment)\b/i,
  };
  const picSort = (ask) => (isFoodAsk(ask) ? PIC_FOOD : PIC_SORTS.find((s) => s.ask.test(ask)) || null);

  // ----- what to look for -----
  const PIC_WORD = "(?:pictures?|pics?|photos?|photographs?|images?)";
  const PIC_POLITE = "^\\s*(?:(?:and|so|ok(?:ay)?|hey|hi|please|pls|now|yes)[\\s,]+)*(?:(?:can|could|would|will) (?:you|u) (?:please )?|i(?:['’]?d| would) (?:like|love) (?:to )?|i (?:want|need) (?:to )?)?";
  const PIC_ASKS = [
    new RegExp(`${PIC_POLITE}(?:(?:show|find|get|give|send|see|look up|search for|bring up|pull up)\\b (?:me |us )?)?(?:(?:a|an|the|some|any|more|a few|a couple of|several|\\d+|nice|good) )*${PIC_WORD} (?:of|showing|with) (.+)$`, "i"),
    /\bwhat (?:do|does|did) (.+?) look like\b/i,
    /\b(?:show me|see|know|tell me) what (.+?) looks? like\b/i,
  ];
  const PIC_ABOUT = [
    /^\s*(?:(?:hey|hi|so|and|ok(?:ay)?|please)[\s,]+)*(?:who|what|where)(?:['’]?s| is| are| was| were) (.+)$/i,
    /^\s*(?:(?:hey|hi|so|and|ok(?:ay)?|please|can you|could you)[\s,]+)*(?:tell me (?:more |a bit |something )?about|describe|show me|introduce me to) (.+)$/i,
  ];
  // a list of places and creatures, however it's asked for
  const LISTS_SIGHTS =
    /\b(?:places|things) to (?:see|visit|go)\b|\b(?:what|which|top|best|famous|most (?:beautiful|popular|famous|visited)|largest|biggest|tallest)\b.*\b(?:places|cities|towns|islands|beaches|mountains|lakes|landmarks|sights|attractions|museums|monuments|buildings|bridges|castles|parks|animals|birds|dogs?|dog breeds|cat breeds|breeds|flowers|plants|trees|cars|planets|paintings|artists|players)\b/i;
  const PIC_ITSELF = /^(?:it|its|this|that|these|those|they|them|him|her|he|she|one|some|(?:this|that|the) (?:page|article|site|video|one))$/i;
  const picName = (s) =>
    String(s || "")
      .replace(/[?!.…]+\s*$/, "")
      .replace(/\s+(?:please|pls|thanks|thank you|for me|online|on the web|then|again|like|exactly|actually|now)$/i, "")
      .replace(/^(?:an?|the|some|any)\s+/i, "")
      .replace(/^["“'‘]|["”'’]$/g, "")
      .trim();
  // Pictures asked for in so many words: of what ("it" for whatever was being talked about), or ""
  function pictureAsk(text) {
    const t = String(text || "").trim();
    if (t.length > 160 || PIC_NEVER.test(t)) {
      return "";
    }
    for (const re of PIC_ASKS) {
      const name = picName(t.match(re)?.[1]);
      // (yours aren't on the web, and neither is something for it to draw)
      if (name && name.split(/\s+/).length <= 8 && !/\b(?:my|our|your|me|myself|you|yourself)\b/i.test(name)) {
        return PIC_ITSELF.test(name) ? "it" : name;
      }
    }
    return new RegExp(`${PIC_POLITE}(?:show|find|get|give|send|see)\\b (?:me |us )?(?:a|an|the|some|any|more|a few)? ?(?:more )?${PIC_WORD}[\\s?!.]*$`, "i").test(t) ? "it" : "";
  }
  // What a plain question is about, when it's about one thing ("who was Ada Lovelace?", "tell me about Lisbon"), or ""
  function pictureSubject(text) {
    const t = String(text || "").trim();
    if (t.length > 90 || PIC_NEVER.test(t) || PIC_GRIM.test(t)) {
      return "";
    }
    for (const re of PIC_ABOUT) {
      const name = picName(t.match(re)?.[1]);
      if (name && name.split(/\s+/).length <= 6 && !PIC_ITSELF.test(name) && !/\b(?:my|your|our|you|i|we|me|how|why|when|which|that|if|difference|meaning|best|time|weather|up|wrong|going|in|pictures?|pics?|photos?|images?)\b/i.test(name)) {
        return name;
      }
    }
    return "";
  }
  // The one dish a message wants the recipe of ("how do I make pancakes?"), or ""
  function pictureDish(text) {
    const name = picName(String(text || "").match(/\b(?:rec[ie]p(?:e|ie|ey)s? for|how (?:do (?:i|you)|to|can i|would i) (?:make|cook|bake|prepare)) (.+)$/i)?.[1]);
    return name && name.split(/\s+/).length <= 6 && !/\b(?:me|us|my|dinner|lunch|breakfast|tonight|one|ones|it|this|that|someone)\b/i.test(name) && !PIC_NEVER.test(name) ? name : "";
  }
  // The word may mean something else than Wikipedia's first page for it (Java is an island too): what the page is said to be has to be in
  // the answer as well
  const picAgrees = (pic, answer) => {
    const said = picWords(answer).map((w) => w.slice(0, 5)),
      own = picWords(pic.name);
    return picWords(pic.about).some((w) => w.length > 3 && !/^\d|^(?:born|type|kind|group|species|since|from|largest)$/.test(w) && !own.includes(w) && said.includes(w.slice(0, 5)));
  };
  // The names of the things an answer lists: "1. **The Thing** (1982): …", "- Rice pilaf — …"
  function listedNames(answer) {
    const names = [];
    const add = (s) => {
      const name = String(s || "")
        .replace(/\[\d{1,2}\]/g, "")
        .replace(/[*_`"“”]/g, "")
        .replace(/\s*\((?:[^)]*)\)?\s*$/, "")
        .replace(/[\s:.,;–—-]+$/, "")
        .trim();
      if (name && name.length <= 60 && name.split(/\s+/).length <= 8 && !names.some((x) => x.toLowerCase() === name.toLowerCase())) {
        names.push(name);
      }
    };
    for (const line of String(answer || "").split("\n")) {
      const item = line.match(/^(?:\d+[.)]|[-*•])\s+(.+)$/)?.[1] || line.match(/^(?:#{2,4}\s+)?(?:\d+[.)]\s+)?(\*\*[^*]{2,60}\*\*.*)$/)?.[1];
      if (item) {
        add(item.match(/^\*\*([^*]+)\*\*/)?.[1] || item.split(/\s+[–—-]\s+|:\s|\s\(|\.\s|,\s/)[0]);
      }
    }
    if (names.length < 2) {
      // (it names them all in a sentence now and then: "You might enjoy macaroni and cheese, grilled cheese, and applesauce.")
      const said = String(answer || "").match(/\b(?:enjoy|likes?|try|are|includes?|consider|recommend|suggest):?\s+([^.:\n]*,[^.:\n]*,[^.:\n]*?)[.\n]/i)?.[1];
      if (said) {
        names.length = 0;
        said.split(/,\s*(?:and |or )?/).forEach(add);
      }
    }
    return names;
  }
  // "give me the recipe for the first one": which of the things listed that is, or ""
  const NTH = [/\b(?:first|1st|number (?:one|1)|#1)\b/i, /\b(?:second|2nd|number (?:two|2)|#2)\b/i, /\b(?:third|3rd|number (?:three|3)|#3)\b/i, /\b(?:fourth|4th|number (?:four|4)|#4)\b/i, /\b(?:fifth|5th|number (?:five|5)|#5)\b/i];
  const picksOne = (text) =>
    /\b(?:one|recipe|number|dish|film|movie|book|it|option|idea|suggestion)\b|#\d/i.test(text) && String(text).split(/\s+/).length <= 14 && (/\blast one\b/i.test(text) || NTH.some((re) => re.test(text)));
  function nthNamed(text, answer) {
    if (!picksOne(text)) {
      return "";
    }
    const n = NTH.findIndex((re) => re.test(text)),
      last = n < 0,
      names = listedNames(answer);
    return (last ? names.at(-1) : names[n]) || "";
  }

  // ----- looking -----
  const picMemo = memo(80, 60 * 60000);
  let picPause = 0; // Wikipedia asked for fewer requests: nothing more until then
  const picWords = (s) =>
    (
      String(s || "")
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/['’]s\b/g, "")
        .match(/[\p{L}\p{N}]+/gu) || []
    )
      .filter((w) => !/^(?:the|an?|and|with|of|in|on|for|to|de|la|le)$/.test(w))
      .map((w) => (w.length > 3 ? w.replace(/(?:sses|shes|ches|xes)$/, (e) => e.slice(0, -2)).replace(/ies$/, "y").replace(/([^s])s$/, "$1") : w));
  // Is a page of this title the thing by this name? Either may say a little more than the other ("Grilled cheese", "grilled cheese
  // sandwiches"), but not be about something else that shares a word.
  function samePicName(name, title) {
    const a = picWords(name),
      b = picWords(String(title).replace(/\s*\([^)]*\)\s*$/, ""));
    if (!a.length || !b.length) {
      return false;
    }
    const both = b.filter((w) => a.includes(w)).length;
    return (both === b.length && both >= a.length * 0.5) || (both === a.length && b.length <= a.length + 1 && a.length >= 2);
  }
  async function picJson(url, signal, opts = {}, again = false) {
    const known = picMemo.get(url);
    if (known) {
      return known;
    }
    const wiki = /^https:\/\/[a-z.]+\.(?:wikipedia|wikimedia)\.org\//.test(url);
    if (wiki && Date.now() < picPause) {
      return null;
    }
    const r = await fetchText(url, opts, 6000, signal);
    if (r.status === 429 && wiki) {
      picPause = Date.now() + 60000;
    }
    if (!r.ok) {
      return null;
    }
    const j = JSON.parse(r.text);
    if (j.error) {
      // (Wikipedia's search is "too busy" now and then, and says so with a 200)
      if (!again && /too-busy/.test(j.error.code || "")) {
        await waitForRetry(900, signal);
        return picJson(url, signal, opts, true);
      }
      return null;
    }
    picMemo.set(url, j);
    return j;
  }
  const WIKI = "https://en.wikipedia.org/w/api.php?";
  const wikiAsk = (what, signal) =>
    picJson(
      WIKI +
        new URLSearchParams({
          action: "query",
          format: "json",
          formatversion: "2",
          redirects: "1",
          prop: "pageimages|description|info",
          inprop: "url",
          piprop: "thumbnail",
          pithumbsize: "500",
          pilicense: "any",
          pilimit: "50",
          ...what,
        }),
      signal
    );
  // a photo or a poster, not a logo, a flag or a map
  const picOfPage = (p, name) => {
    const src = p?.thumbnail?.source || "";
    if (!/^https:\/\//.test(src) || /\.svg\b|logo|flag[ _]of|locator|_map\b|map_of|icon/i.test(decodeURIComponent(src)) || PIC_NEVER.test(`${p.title} ${p.description || ""}`)) {
      return null;
    }
    return { src, url: p.fullurl, name: name ? name[0].toUpperCase() + name.slice(1) : p.title, about: p.description || "", from: "Wikipedia", w: p.thumbnail.width || 0, h: p.thumbnail.height || 0 };
  };
  const picFile = (s) => {
    try {
      return decodeURIComponent(String(s || "")).replace(/^File:/, "").match(/([^/]+?\.(?:jpe?g|png|webp))/i)?.[1].replace(/ /g, "_").toLowerCase() || "";
    } catch {
      return "";
    }
  };
  // The photos in an article on Wikipedia, the ones named after its subject first: it has some of the subject's relatives and its skull too
  const PIC_ASIDE = /\b(?:maps?|range|distribution|charts?|graphs?|diagrams?|plans?|logo|signature|flags?|coat of arms|skulls?|skeletons?|fossils?|mating|dissect\w*|anatomy|reconstruct\w*|stamps?|grave|tomb)\b/i;
  async function articlePictures(url, name, signal) {
    const [, site, title] = String(url).match(/^(https:\/\/[a-z-]+\.wikipedia\.org)\/wiki\/([^?#]+)/) || [];
    const media = site && (await picJson(`${site}/api/rest_v1/page/media-list/${encodeURIComponent(decodeURIComponent(title))}`, signal).catch(() => null));
    const words = picWords(name),
      sure = (p) => {
        const has = picWords(p.file + " " + p.name);
        return words.every((w) => has.includes(w));
      };
    return (media?.items || [])
      .filter((x) => x.type === "image" && x.showInGallery && /\.(?:jpe?g|webp)$/i.test(x.title || "") && x.srcset?.length)
      .map((x) => {
        const file = x.title.replace(/^File:|\.\w+$/g, "").replace(/_/g, " ");
        return {
          src: x.srcset.at(-1).src.replace(/^\/\//, "https://"),
          url: `https://commons.wikimedia.org/wiki/${encodeURIComponent(x.title.replace(/ /g, "_"))}`,
          name: (x.caption?.text || file.replace(/\s*\((?:\d+|cropped\d*)\)/g, "")).replace(/\[\d+\]/g, "").replace(/\s+/g, " ").trim().slice(0, 120),
          from: "Wikipedia",
          file,
        };
      })
      .filter((p) => !PIC_ASIDE.test(p.file + " " + p.name) || PIC_ASIDE.test(name))
      .sort((x, y) => sure(y) - sure(x));
  }
  // One picture for each name. sort: what they are (PIC_SORTS); strict: only things there's a point in seeing.
  // titled: called what Wikipedia calls them, not as they were typed ("capital of peru").
  // All of them in one request, by title, then a search for one or two that came to nothing: Wikipedia takes about 15 requests a minute.
  async function namedPictures(names, { sort = null, strict = true, titled = false, signal } = {}) {
    const found = new Map();
    const called = (p, name) => (titled ? p.title.replace(/\s*\([^)]*\)\s*$/, "") : name);
    // (moved: the name as it is leads to that page, so Wikipedia has them down as the same thing)
    const fits = (p, name, moved = false) =>
      !p.missing && (moved || samePicName(name, p.title)) && (sort ? sort.desc.test(p.description || "") || !!(sort.not && !sort.not.test(p.description || "")) : !strict || (PIC_SIGHT.test(p.description || "") && !PIC_GRIM.test(p.description || "")));
    const wanted = names.filter((n) => !PIC_NEVER.test(n)).slice(0, PIC_MOST);
    if (!wanted.length) {
      return [];
    }
    const upper = (s) => s[0].toUpperCase() + s.slice(1);
    const titles = new Map(); // title asked for -> name
    for (const n of wanted) {
      const plain = upper(n.replace(/[|#<>[\]{}]/g, " ").trim());
      const low = upper(plain.toLowerCase());
      for (const t of sort && sort !== PIC_FOOD ? [`${plain} (${sort.tag})`, plain] : [plain, low, low.replace(/(?<=[^s])s$/, "")]) {
        titles.set(t, titles.get(t) || n);
      }
    }
    const q = (await wikiAsk({ titles: [...titles.keys()].join("|") }, signal))?.query;
    for (const [asked, name] of titles) {
      let t = asked,
        moved = false;
      for (const step of [q?.normalized, q?.redirects]) {
        const to = step?.find((x) => x.from === t)?.to;
        moved ||= !!to && step === q.redirects;
        t = to || t;
      }
      const p = q?.pages?.find((x) => x.title === t);
      if (p && !found.has(name) && fits(p, name, moved && !!(sort || strict))) {
        const pic = picOfPage(p, called(p, name));
        if (pic) {
          found.set(name, pic);
        } else if (p.thumbnail && wanted.length === 1) {
          // (what stands for the Eiffel Tower on Wikipedia is its logo)
          const photo = (await articlePictures(p.fullurl, name, signal))[0];
          if (photo) {
            found.set(name, { ...photo, url: p.fullurl, name: called(p, name), about: p.description || "" });
          }
        }
      }
    }
    for (const name of wanted.filter((n) => !found.has(n)).slice(0, 2)) {
      const s = (await wikiAsk({ generator: "search", gsrsearch: sort ? `${name} ${sort.tag}` : name, gsrlimit: "4" }, signal))?.query?.pages || [];
      const p = s.sort((a, b) => a.index - b.index).find((x) => fits(x, name) && picOfPage(x, name));
      if (p) {
        found.set(name, picOfPage(p, called(p, name)));
      }
    }
    return wanted.map((n) => found.get(n)).filter((p, i, all) => p && all.findIndex((x) => x?.src === p.src) === i);
  }
  const picHost = (u) => hostOf(u).replace(/^www\./, "");
  // Several pictures of one thing, for when they were asked for
  async function picturesOf(name, signal) {
    const enc = encodeURIComponent(name),
      eng = searchEngine();
    const tries = [];
    if (eng === "brave" && searchSetup("brave")) {
      tries.push(async () =>
        (
          (
            await picJson(`https://api.search.brave.com/res/v1/images/search?q=${enc}&count=12&safesearch=strict`, signal, {
              headers: { Accept: "application/json", "X-Subscription-Token": searchSetup("brave") },
            })
          )?.results || []
        ).map((x) => ({ src: x.thumbnail?.src, url: x.url, name: stripTags(x.title), from: picHost(x.url) }))
      );
    }
    if (eng === "searxng" && searchSetup("searxng")) {
      const base = searchSetup("searxng").replace(/\/+$/, "");
      tries.push(async () =>
        ((await picJson(`${base}/search?q=${enc}&format=json&categories=images&safesearch=2`, signal))?.results || []).map((x) => ({
          src: String(x.thumbnail_src || x.img_src || "").replace(/^\/\//, "https://"),
          url: x.url,
          name: stripTags(x.title),
          from: picHost(x.url),
        }))
      );
    }
    // the pictures in its own article on Wikipedia, then more from Commons if that has only a few
    tries.push(async () => {
      const lead = await namedPictures([name], { strict: false, titled: true, signal }).catch(() => []);
      const own = lead[0]?.from === "Wikipedia" ? (await articlePictures(lead[0].url, name, signal)).filter((p) => picFile(p.src) !== picFile(lead[0].src)) : [];
      if (lead.length + own.length >= 3) {
        return [...lead, ...own];
      }
      const more = await picJson(
          "https://commons.wikimedia.org/w/api.php?" +
            new URLSearchParams({
              action: "query",
              format: "json",
              formatversion: "2",
              generator: "search",
              gsrnamespace: "6",
              gsrsearch: `filetype:bitmap ${name}`,
              gsrlimit: "16",
              prop: "imageinfo",
              iiprop: "url|size|mime",
              iiurlwidth: "500",
            }),
          signal
        ).catch(() => null);
      const words = picWords(name);
      return [
        ...lead,
        ...own,
        ...(more?.query?.pages || [])
          .sort((a, b) => a.index - b.index)
          .map((p) => {
            const i = p.imageinfo?.[0] || {},
              title = p.title.replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " ");
            const has = picWords(title);
            return i.mime === "image/jpeg" && i.width >= 400 && i.height >= 300 && words.every((w) => has.includes(w))
              ? { src: i.thumburl, url: i.descriptionurl, name: title, from: "Wikimedia Commons", w: i.thumbwidth || 0, h: i.thumbheight || 0 }
              : null;
          })
          .filter(Boolean),
      ];
    });
    for (const look of tries) {
      try {
        const seen = new Set();
        const pics = (await look()).filter((p) => /^https?:\/\//.test(p.src || "") && /^https?:\/\//.test(p.url || "") && !PIC_NEVER.test(p.name) && !seen.has(p.src) && seen.add(p.src));
        if (pics.length) {
          return pics.slice(0, PIC_MOST);
        }
      } catch (e) {
        if (signal?.aborted) {
          throw e;
        }
      }
    }
    return [];
  }

  // ----- showing -----
  // A picture off the web is decoded in a process of its own, away from the browser's, where Firefox can do that
  const picAddress = (() => {
    let safe = false;
    try {
      safe = Services.io.getProtocolHandler("moz-remote-image").scheme === "moz-remote-image";
    } catch {}
    return (src) => (safe ? "moz-remote-image://?url=" + encodeURIComponent(src) : src);
  })();
  // pics: [{ src, url, name, from }]. One stands by itself, more make a row; a press opens the page it's from.
  function picturesRow(pics, still = false) {
    const row = h("div", { className: "zia-ai-pics" + (still ? " zia-ai-noanim" : "") });
    const count = () => {
      row.dataset.n = row.childElementCount;
      if (!row.childElementCount) {
        row.remove();
      }
    };
    pics.slice(0, PIC_MOST).forEach((p, i) => {
      const img = h("img", { alt: p.name, draggable: false });
      const card = h(
        "a",
        {
          className: "zia-ai-pic",
          href: "#",
          title: `${p.name}\n${p.from}`,
          style: `animation-delay: ${i * 45}ms`,
          onclick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            openLink(p.url);
          },
        },
        h("span", { className: "zia-ai-pic-frame" }, img),
        h("span", { className: "zia-ai-pic-name", textContent: p.name }),
        h("span", { className: "zia-ai-pic-from", textContent: p.from })
      );
      img.addEventListener("load", () => card.classList.add("zia-ai-pic-in"), { once: true });
      img.addEventListener("error", () => {
        card.remove();
        count();
      }, { once: true });
      img.src = picAddress(p.src);
      row.append(card);
    });
    count();
    return row;
  }
