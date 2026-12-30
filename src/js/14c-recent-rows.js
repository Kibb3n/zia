  // ---------- The list with nothing typed: where you were
  // Firefox fills it with its new tab page's shortcuts, the same few sites each time and a letter
  // or two away anyway. Unless "Longer pop-up list" is on, it has the tabs you were in last, in any
  // space, then pages you've been to that aren't open now. Firefox's stay for when there's neither.
  // The look is in 18b-simple-pop-up.css. Used elsewhere: registerRecentRows, unregisterRecentRows,
  // watchRecentRows.
  const RECENT_PROVIDER = "ProviderZiaRecent";
  const SHORTCUTS_PROVIDER = "UrlbarProviderTopSites";
  const RECENT_TABS = 3;
  // (pages looked through for ones worth a row: a day on one site is a lot of its pages)
  const RECENT_PAGES_READ = 400;

  const withoutRef = (spec) => spec.replace(/#.*$/, "");
  const splitOf = (tab) => (tab.group?.hasAttribute?.("split-view-group") ? tab.group : null);

  // The window's other tabs, the last one seen first
  function recentTabs(win) {
    const { gBrowser, gZenWorkspaces: spaces } = win;
    const front = gBrowser.selectedTab;
    const seen = new Set([front.linkedBrowser?.currentURI?.spec]);
    return [...(spaces?.allStoredTabs || gBrowser.tabs)]
      .filter((tab) => {
        const spec = tab.linkedBrowser?.currentURI?.spec;
        return (
          tab !== front &&
          !tab.closing &&
          spec &&
          !NEW_TAB_PAGES.has(spec) &&
          !tab.hasAttribute("zen-empty-tab") &&
          !tab.hasAttribute("zen-glance-tab") &&
          // (beside the page in front, it's in view already)
          !(splitOf(tab) && splitOf(tab) === splitOf(front)) &&
          !(!tab.hasAttribute("zen-essential") && spaces?.isSpaceLocked?.(tab.getAttribute("zen-workspace-id")))
        );
      })
      // (not lastAccessed: a tab opened in the background has that from the start)
      .sort((a, b) => (b.lastSeenActive || 0) - (a.lastSeenActive || 0))
      .filter((tab) => {
        const { spec } = tab.linkedBrowser.currentURI;
        return !seen.has(spec) && seen.add(spec);
      });
  }

  // Pages from your history, the latest first and one from each site: not what's open, what the
  // foot's Reopen brings back, a site's front page or a list of search results
  async function recentPages(win, count) {
    const spaces = win.gZenWorkspaces;
    // (history doesn't say which space a page was in)
    if (count < 1 || spaces?.getWorkspaces?.()?.some((space) => spaces.isSpaceLocked?.(space.uuid))) {
      return [];
    }
    const skip = new Set([...(spaces?.allStoredTabs || win.gBrowser.tabs)].map((tab) => withoutRef(tab.linkedBrowser?.currentURI?.spec || "")));
    const closed = win.SessionStore?.getClosedTabCount?.(win) && win.SessionStore.getClosedTabData(win)[0]?.state;
    skip.add(withoutRef(closed?.entries?.[(closed.index || closed.entries.length) - 1]?.url || ""));
    const search = Services.search || ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
    const db = await PlacesUtils.promiseDBConnection();
    const rows = await db.executeCached(
      `SELECT url, title, last_visit_date FROM moz_places
       WHERE last_visit_date NOTNULL AND hidden = 0 AND title <> ''
       ORDER BY last_visit_date DESC LIMIT ${RECENT_PAGES_READ}`
    );
    const sites = new Set();
    const pages = [];
    for (const row of rows) {
      const url = row.getResultByName("url");
      const { protocol, host, pathname, search: query } = URL.parse(url) || {};
      const site = host?.replace(/^www\./, "");
      if (!/^https?:$/.test(protocol) || (pathname === "/" && !query) || sites.has(site) || skip.has(withoutRef(url)) || search.parseSubmissionURL(url)?.engine) {
        continue;
      }
      sites.add(site);
      pages.push({ url, title: row.getResultByName("title"), lastVisit: row.getResultByName("last_visit_date") / 1000 });
      if (pages.length === count) {
        break;
      }
    }
    return pages;
  }

  async function recentRows({ isPrivate, currentPage, maxResults }) {
    const win = Services.wm.getMostRecentWindow("navigator:browser");
    const most = maxResults || SIMPLE_POP_UP_ROWS;
    const rows = [];
    // (the page in front first while the bar has its address: Return goes to that, as ever)
    if (currentPage && win.gURLBar.value && !win.document.getElementById("urlbar").hasAttribute("zen-newtab")) {
      rows.push({ url: currentPage, title: win.gBrowser.selectedTab.label });
    }
    const tabs = recentTabs(win);
    const room = most - rows.length;
    let pages = [];
    if (!isPrivate) {
      try {
        pages = await recentPages(win, room - Math.min(tabs.length, RECENT_TABS));
      } catch (err) {
        noteError("address bar: recent pages", err);
      }
    }
    if (!tabs.length && !pages.length) {
      return [];
    }
    for (const tab of tabs.slice(0, room - pages.length)) {
      rows.push({ tab: true, url: tab.linkedBrowser.currentURI.spec, title: tab.label, image: tab.getAttribute("image"), container: tab.userContextId });
    }
    return [...rows, ...pages];
  }

  // One for every window, like the colour answer (28p-address-bar-commands.js)
  function registerRecentRows({ manager, UrlbarProvider, UrlbarResult, UrlbarShared }) {
    unregisterRecentRows(manager);
    // (asked for by both providers below, as each decides whether it's wanted)
    const found = new WeakMap();
    const rowsFor = (queryContext) => {
      if (!simplePopUp()) {
        return [];
      }
      if (!found.has(queryContext)) {
        found.set(queryContext, recentRows(queryContext).catch((err) => (noteError("address bar: recent rows", err), [])));
      }
      return found.get(queryContext);
    };
    const nothingTyped = (queryContext) => !queryContext.searchString && !queryContext.restrictSource && !queryContext.restrictInSearchMode();

    class ProviderZiaRecent extends UrlbarProvider {
      get type() {
        return UrlbarShared.PROVIDER_TYPE.PROFILE;
      }

      // (the shortcuts' own, which keeps the rest of what's shown for typed words out)
      getPriority() {
        return 1;
      }

      async isActive(queryContext) {
        return nothingTyped(queryContext) && (await rowsFor(queryContext)).length > 0;
      }

      async startQuery(queryContext, addCallback) {
        const { RESULT_TYPE, RESULT_SOURCE } = UrlbarShared;
        (await rowsFor(queryContext)).forEach(({ tab, url, title, image, container, lastVisit }, i) => {
          const web = /^https?:/.test(url);
          const payload = { url, title, icon: !web && image ? image : `page-icon:${url}`, frecency: 100 - i };
          if (tab && container) {
            payload.userContext = { id: container };
          }
          if (lastVisit) {
            payload.lastVisit = lastVisit;
          }
          const source = tab ? RESULT_SOURCE.TABS : lastVisit ? RESULT_SOURCE.HISTORY : RESULT_SOURCE.OTHER_LOCAL;
          addCallback(this, new UrlbarResult({ type: tab ? RESULT_TYPE.TAB_SWITCH : RESULT_TYPE.URL, source, payload }));
        });
      }
    }

    const shortcuts = manager.getProvider(SHORTCUTS_PROVIDER);
    if (shortcuts) {
      const original = shortcuts.isActive;
      shortcuts.ziaOriginalIsActive = original;
      shortcuts.isActive = async function (queryContext, ...rest) {
        return (await original.call(this, queryContext, ...rest)) && !(await rowsFor(queryContext)).length;
      };
    }
    const provider = new ProviderZiaRecent();
    manager.registerProvider(provider);
    return provider;
  }

  function unregisterRecentRows(manager) {
    const existing = manager.getProvider(RECENT_PROVIDER);
    if (existing) {
      manager.unregisterProvider(existing);
    }
    const shortcuts = manager.getProvider(SHORTCUTS_PROVIDER);
    if (shortcuts?.ziaOriginalIsActive) {
      delete shortcuts.isActive;
      delete shortcuts.ziaOriginalIsActive;
    }
  }

  // What each row says at its end: the space a tab is in, if it's another, or when you were on a page
  function watchRecentRows() {
    const results = document.getElementById("urlbar-results");
    if (!results) {
      return;
    }
    const mark = (el, name, value) => {
      if (!value) {
        el.removeAttribute(name);
      } else if (el.getAttribute(name) !== value) {
        el.setAttribute(name, value);
      }
    };
    const spaceOf = (url) => {
      const spaces = window.gZenWorkspaces;
      const tab = recentTabs(window).find((one) => one.linkedBrowser.currentURI.spec === url);
      const id = tab && !tab.hasAttribute("zen-essential") && tab.getAttribute("zen-workspace-id");
      return id && id !== spaces?.activeWorkspace ? spaces?.getWorkspaceFromId(id)?.name : "";
    };
    new MutationObserver(() => {
      for (const row of results.querySelectorAll(".urlbarView-row")) {
        const { providerName, payload } = row.result || {};
        const recent = providerName === RECENT_PROVIDER;
        const tab = recent && row.getAttribute("type") === "switchtab";
        const inner = row.querySelector(".urlbarView-row-inner");
        if (inner) {
          mark(inner, "zia-space", tab && spaceOf(payload.url));
          mark(inner, "zia-when", recent && !tab && payload.lastVisit && easelWhen(payload.lastVisit));
        }
      }
    }).observe(results, { childList: true, subtree: true, attributes: true, attributeFilter: ["type"] });
  }

