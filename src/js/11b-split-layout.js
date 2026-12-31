  // ---------- Room for a third and fourth pane
  // Zen makes a new pane by halving the one beside it, so a third left the others uneven, and a
  // fourth was a sliver with no room for its address. Panes that shared the space evenly still do
  // with one more; and where that leaves any too thin, they go two by two. A pane that's never
  // filled leaves the others as they were.
  const PANE_MIN_WIDTH = 340;
  const PANE_MIN_HEIGHT = 240;

  // (a layout written down: Zen's own nodes are moved about and dropped as panes come and go)
  const paneOf = (tab, size) => ({ tab, size });
  const lineOf = (direction, panes, size = 100) => ({ direction, size, panes: panes.map((pane) => ({ ...pane, size: 100 / panes.length })) });
  const acrossFrom = (direction) => (direction === "row" ? "column" : "row");
  const layoutOf = (node) =>
    node.tab ? paneOf(node.tab, node.sizeInParent) : { direction: node.direction, size: node.sizeInParent, panes: node.children.map(layoutOf) };
  const tabsIn = (layout) => (layout.tab ? [layout.tab] : layout.panes.flatMap(tabsIn));

  function isEven(layout) {
    return layout.panes.every(({ size }) => Math.abs(size - 100 / layout.panes.length) < 1);
  }

  // the panes with too little room, in a box of this size
  function thinPanes(layout, width, height) {
    if (layout.tab) {
      return width < PANE_MIN_WIDTH || height < PANE_MIN_HEIGHT ? [layout.tab] : [];
    }
    const row = layout.direction === "row";
    return layout.panes.flatMap((pane) =>
      thinPanes(pane, row ? (width * pane.size) / 100 : width, row ? height : (height * pane.size) / 100)
    );
  }

  // Two by two, moving as few panes as it can: a pair that's there already stays one, and the
  // rest are read along the rows (or, for ones above each other, down the columns)
  function twoByTwo(layout, added) {
    const { direction } = layout;
    const across = acrossFrom(direction);
    const single = layout.panes.filter((pane) => pane.tab);
    const pair = layout.panes.find((pane) => pane.panes?.length === 2 && pane.panes.every((inner) => inner.tab));
    if (single.length === 2 && pair) {
      const made = lineOf(across, single);
      return lineOf(direction, layout.panes[0] === pair ? [pair, made] : [made, pair]);
    }
    const three = layout.panes.find((pane) => pane.panes?.length === 3 && pane.panes.every((inner) => inner.tab));
    if (single.length === 1 && three) {
      const moving = three.panes.find((pane) => added.includes(pane.tab)) || three.panes[2];
      const left = lineOf(across, three.panes.filter((pane) => pane !== moving));
      const joined = lineOf(across, [single[0], moving]);
      return lineOf(direction, layout.panes[0] === three ? [left, joined] : [joined, left]);
    }
    const panes = tabsIn(layout).map((tab) => paneOf(tab));
    if (panes.length === 3) {
      return lineOf(direction, [panes[0], lineOf(across, panes.slice(1))]);
    }
    return lineOf(direction, [lineOf(across, [panes[0], panes[2]]), lineOf(across, [panes[1], panes[3]])]);
  }

  // `before`: the layout without the new pane
  function layoutWithRoom(before, now, width, height) {
    const added = tabsIn(now).filter((tab) => !tabsIn(before).includes(tab));
    const evenly = (layout) => {
      if (layout.tab) {
        return layout;
      }
      const panes = layout.panes.map(evenly);
      const joined = panes.filter((pane) => added.includes(pane.tab));
      // (what they'd be without it: a new pane has taken from the one beside it only)
      return joined.length && before.direction === layout.direction && before.panes.length === panes.length - joined.length && isEven(before)
        ? lineOf(layout.direction, panes, layout.size)
        : { ...layout, panes };
    };
    const shared = evenly(now);
    const already = thinPanes(before, width, height);
    const count = tabsIn(shared).length;
    return count > 2 && count < 5 && thinPanes(shared, width, height).some((tab) => !already.includes(tab)) ? twoByTwo(shared, added) : shared;
  }

  function giveSplitsRoom() {
    const splitter = window.gZenViewSplitter;
    if (!splitter?.calculateLayoutTree || !splitter.applyGridLayout || !splitter.removeSplitters || !splitter.createEmptySplit) {
      return;
    }
    const groupOf = (tab) => splitter._data.find((group) => group.tabs.includes(tab));
    const nodesOf = (layout) => {
      // (Zen's kinds of node, which it keeps to itself, from a layout it makes)
      const line = splitter.calculateLayoutTree([layout.tab, layout.tab], "vsep");
      if (layout.tab) {
        const [leaf] = line.children;
        leaf.parent = undefined;
        leaf.sizeInParent = layout.size;
        return leaf;
      }
      line.direction = layout.direction;
      line.sizeInParent = layout.size;
      line.children = layout.panes.map(nodesOf);
      return line;
    };
    const arrange = (group, layout) => {
      group.layoutTree = nodesOf(layout);
      if (splitter._data[splitter.currentView] !== group) {
        return;
      }
      const panels = gBrowser.tabpanels;
      panels.classList.add("zen-split-view-no-transition");
      splitter.removeSplitters();
      // (the dots Zen keeps on each pane were cleared with the lines between them: this puts both back)
      splitter.activateSplitView(group);
      // (laid out now: sliding there, the new pane's search opened where it had been)
      gBrowser.selectedBrowser.getBoundingClientRect();
      panels.classList.remove("zen-split-view-no-transition");
      schedulePanes();
    };
    const makeRoom = (group, before) => {
      const { width, height } = gBrowser.tabpanels.getBoundingClientRect();
      const now = layoutOf(group.layoutTree);
      const wanted = layoutWithRoom(before, now, width, height);
      if (JSON.stringify(wanted, layoutKeys) !== JSON.stringify(now, layoutKeys)) {
        arrange(group, wanted);
      }
    };
    const layoutKeys = (key, value) => (key === "tab" ? value.linkedPanel : value);

    const { splitTabs, createEmptySplit } = splitter;
    splitter.splitTabs = function (tabs, ...rest) {
      const group = [...(tabs || [])].map(groupOf).find(Boolean);
      const count = group?.tabs.length;
      const before = group && layoutOf(group.layoutTree);
      const result = splitTabs.call(this, tabs, ...rest);
      try {
        if (group && result === group && group.tabs.length > count) {
          makeRoom(group, before);
        }
      } catch (err) {
        noteError("split layout: splitTabs", err);
      }
      return result;
    };
    splitter.createEmptySplit = function (...args) {
      const group = groupOf(gBrowser.selectedTab);
      const before = group && layoutOf(group.layoutTree);
      const result = createEmptySplit.apply(this, args);
      try {
        const tabs = before && tabsIn(before);
        if (group && group.tabs.length > tabs.length) {
          makeRoom(group, before);
          // Never filled: Zen gives its room to a neighbour, once the address bar's closed
          window.addEventListener(
            "ZenURLBarClosed",
            () =>
              setTimeout(() => {
                if (splitter._data.includes(group) && group.tabs.length === tabs.length && tabs.every((tab) => group.tabs.includes(tab))) {
                  arrange(group, before);
                }
              }, 0),
            { once: true }
          );
        }
      } catch (err) {
        noteError("split layout: createEmptySplit", err);
      }
      return result;
    };
  }

