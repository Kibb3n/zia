  // A tab taken to another space by the spaces' icons at the foot of the sidebar. Zen opened a
  // space the moment one was brushed, and only if the pointer was on the icon itself: one on the
  // way to another opened first, and between two nothing happened. Here the nearest icon takes
  // the tab and lights up: let go and it's moved there, wait a moment and that space opens with
  // the tab still in hand, to be put where it's wanted.
  const SPACE_HOLD_MS = 450;

  function spaceIconNear(point) {
    const strip = document.querySelector("zen-workspace-icons");
    const box = strip && !strip.hasAttribute("dont-show") ? boundsOf(strip) : null;
    if (!box?.width || !box.height) {
      return null;
    }
    // (in a row, or one above another when the sidebar's only icons; a row's reach goes down to
    // the window's edge)
    const upright = root.getAttribute("zen-sidebar-expanded") !== "true";
    const reach = upright ? { x: 12, top: 4, bottom: 4 } : { x: 12, top: 8, bottom: Math.max(8, window.innerHeight - box.bottom) };
    if (
      point.x < box.left - reach.x || point.x > box.right + reach.x ||
      point.y < box.top - reach.top || point.y > box.bottom + reach.bottom
    ) {
      return null;
    }
    let nearest = null;
    let least = Infinity;
    for (const icon of strip.querySelectorAll("toolbarbutton[zen-workspace-id]")) {
      const own = boundsOf(icon);
      const away = upright ? Math.abs(point.y - own.top - own.height / 2) : Math.abs(point.x - own.left - own.width / 2);
      if (own.width && away < least) {
        least = away;
        nearest = icon;
      }
    }
    return nearest;
  }

  // What's being dragged, if it can go to another space: a tab, a split or a folder of this
  // window's. (An essential is in every space of its container, and a tab group stays put.)
  function draggedToSpace(event) {
    const data = event.dataTransfer;
    if (!data?.mozItemCount || data.mozTypesAt(0)[0] !== "application/x-moz-tabbrowser-tab") {
      return null;
    }
    const item = data.mozGetDataAt("application/x-moz-tabbrowser-tab", 0);
    if (item?.ownerDocument !== document) {
      return null;
    }
    if (gBrowser.isTabGroupLabel?.(item)) {
      return item.group?.isZenFolder ? item : null;
    }
    return item.hasAttribute("zen-essential") || item.group?.hasAttribute?.("zen-essential") ? null : item;
  }

  // Dropped on another space's icon: moved there, and that space opened on it. True if it was.
  function dropOnSpaceIcon(event, { tab, folder }) {
    const spaces = window.gZenWorkspaces;
    const id = draggedToSpace(event) && spaceIconNear({ x: event.clientX, y: event.clientY })?.getAttribute("zen-workspace-id");
    if (!id || id === spaces.activeWorkspace) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    const tabs = tab?.multiselected ? gBrowser.selectedTabs.filter((each) => !each.hasAttribute("zen-essential")) : [tab];
    setTimeout(() => {
      try {
        if (folder) {
          window.gZenFolders.changeFolderToSpace(folder, id);
          return;
        }
        spaces.moveTabsToWorkspace([...tabs], id);
        spaces.lastSelectedWorkspaceTabs[id] = tab;
        spaces.changeWorkspaceWithID(id).then(() => {
          if (tab.isConnected && spaces.activeWorkspace === id) {
            gBrowser.selectedTab = tab;
          }
        });
      } catch (err) {
        noteError("tab to space", err);
      }
    }, 0);
    return true;
  }

  function watchTabsToSpaces() {
    const spaces = window.gZenWorkspaces;
    if (!spaces?.workspaceEnabled) {
      return;
    }
    let target = null;
    let timer = 0;
    let space = null;
    let edgeSpent = false;
    const leave = () => {
      clearTimeout(timer);
      timer = 0;
      target?.removeAttribute("zia-drop-space");
      target = null;
    };

    // Held at either side of the sidebar, Zen goes on to the next space, and went on through
    // them all until the pointer left: the tab could be put down in one with another showing.
    // One each time it's taken to the edge, and none if that's where it was picked up (a tab
    // held by its icon is that near).
    const oneSpaceAtTheEdge = (point) => {
      const box = boundsOf(document.getElementById("navigator-toolbox"));
      const near = Services.prefs.getIntPref("zen.workspaces.dnd-switch-padding", 20);
      // (twice as far to have left it, so a hand that wavers on the line hasn't)
      const atEdge = Math.min(Math.abs(point.x - box.left), Math.abs(point.x - box.right)) <= near * 2;
      if (space !== spaces.activeWorkspace) {
        space = spaces.activeWorkspace;
        edgeSpent = true;
      }
      edgeSpent &&= atEdge;
      if (edgeSpent) {
        gBrowser.tabContainer.tabDragAndDrop?.clearSpaceSwitchTimer?.();
      }
    };

    window.addEventListener("dragstart", () => {
      space = null;
    }, true);
    window.addEventListener("dragover", (event) => {
      if (!featureOn("dia-tab-drag") || !draggedToSpace(event)) {
        return;
      }
      const point = { x: event.clientX, y: event.clientY };
      oneSpaceAtTheEdge(point);
      const icon = spaceIconNear(point);
      if (!icon) {
        leave();
        return;
      }
      // (Zen's own, which would open it at once)
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      gBrowser.tabContainer.tabDragAndDrop?.clearSpaceSwitchTimer?.();
      if (icon === target) {
        return;
      }
      leave();
      target = icon;
      icon.setAttribute("zia-drop-space", "true");
      const id = icon.getAttribute("zen-workspace-id");
      if (id !== spaces.activeWorkspace) {
        timer = setTimeout(() => spaces.changeWorkspaceWithID(id), SPACE_HOLD_MS);
      }
    }, true);
    window.addEventListener("dragleave", (event) => {
      if (!event.relatedTarget) {
        leave();
      }
    }, true);
    // (Zen's wait at the edge outlived a drop that Zia placed: the tab was put down, and half a
    // second later the sidebar went on to the next space without it)
    const over = () => {
      leave();
      gBrowser.tabContainer.tabDragAndDrop?.clearSpaceSwitchTimer?.();
    };
    window.addEventListener("drop", over, true);
    window.addEventListener("dragend", over, true);
  }
