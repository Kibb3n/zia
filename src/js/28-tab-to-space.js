  // A tab taken to another space by the spaces' icons at the foot of the sidebar. Zen opened a
  // space the moment one was brushed, and only if the pointer was on the icon itself: one on the
  // way to another opened first, and between two nothing happened. Here the nearest icon takes
  // the tab and lights up: let go and it's moved there, wait a moment and that space opens with
  // the tab still in hand, to be put where it's wanted.
  const SPACE_HOLD_MS = 300;
  const SPACE_BELOW = 70; // let go this far under the window still counts as on the icons

  // (`lit`: the one lit now, which keeps the tab till another is clearly nearer, or a hand that
  // wavers between two never held either)

  function spaceIconNear(point, lit = null) {
    const strip = document.querySelector("zen-workspace-icons");
    const box = strip && !strip.hasAttribute("dont-show") ? boundsOf(strip) : null;
    if (!box?.width || !box.height) {
      return null;
    }
    // (in a row, or one above another when the sidebar's only icons; a row reaches right across
    // the sidebar, and down past the window's edge)
    const upright = root.getAttribute("zen-sidebar-expanded") !== "true";
    const sidebar = upright ? box : boundsOf(document.getElementById("navigator-toolbox"));
    const aside = upright ? 12 : 0;
    const above = (upright ? 4 : 8) + (lit ? 12 : 0);
    const bottom = upright ? box.bottom + 4 : Math.max(box.bottom, window.innerHeight) + SPACE_BELOW;
    if (
      point.x < Math.min(box.left, sidebar.left) - aside || point.x > Math.max(box.right, sidebar.right) + aside ||
      point.y < box.top - above || point.y > bottom
    ) {
      return null;
    }
    let nearest = null;
    let least = Infinity;
    for (const icon of strip.querySelectorAll("toolbarbutton[zen-workspace-id]")) {
      const own = boundsOf(icon);
      const away =
        (upright ? Math.abs(point.y - own.top - own.height / 2) : Math.abs(point.x - own.left - own.width / 2)) - (icon === lit ? 8 : 0);
      if (own.width && away < least) {
        least = away;
        nearest = icon;
      }
    }
    return nearest;
  }

  // (a drag's end says where it was on the screen, not always where in the window)
  const screenPointOf = (event) => ({ x: event.screenX - window.mozInnerScreenX, y: event.screenY - window.mozInnerScreenY });
  // Let go under the window, just below the spaces' icons: Firefox took it for a tab torn off,
  // into a window of its own.
  const letGoBelow = (event) => {
    const point = screenPointOf(event);
    return root.getAttribute("zen-sidebar-expanded") === "true" && point.y >= window.innerHeight - 1 && !!spaceIconNear(point);
  };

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
    // (a split comes as its group's own label, which doesn't show)
    if (gBrowser.isTabGroupLabel?.(item)) {
      const { group } = item;
      return group?.isZenFolder || (group?.hasAttribute("split-view-group") && !group.hasAttribute("zen-essential")) ? item : null;
    }
    return item.hasAttribute("zen-essential") || item.group?.hasAttribute?.("zen-essential") ? null : item;
  }

  // The tab open before the press that began a drag: that opens the tab it's on, so the space a
  // tab was taken out of had none open, and came up empty the next time. It goes back to this one.
  let openBeforePress = null;
  function leaveOpenTab(space, gone) {
    const open = window.gZenWorkspaces.lastSelectedWorkspaceTabs;
    if (!gone.includes(open[space])) {
      return;
    }
    const before = openBeforePress;
    const stays =
      before?.isConnected && !before.closing && !gone.includes(before) &&
      (before.hasAttribute("zen-essential") || before.getAttribute("zen-workspace-id") === space);
    if (stays) {
      open[space] = before;
    } else {
      delete open[space];
    }
  }

  // A folder moved into another space, at the top of its pinned tabs as a tab is. (Zen's own way
  // opens that space too, and moves the folder again once it has.)
  function folderToSpace(folder, id) {
    const pinned = window.gZenWorkspaces.workspaceElement(id)?.pinnedTabsContainer;
    if (!pinned) {
      return;
    }
    window.gZenFolders.changeFolderToSpace(folder, id, { hasDndSwitch: true });
    gBrowser.zenHandleTabMove(folder, () => pinned.insertBefore(folder, pinned.firstChild));
    gBrowser.tabContainer._invalidateCachedTabs();
  }

  // Dropped on another space's icon: moved there, and that space opened on it. True if it was.
  function dropOnSpaceIcon(event, { tab, folder, split, party, space }) {
    const spaces = window.gZenWorkspaces;
    const lit = document.querySelector("zen-workspace-icons [zia-drop-space]");
    const id = draggedToSpace(event) && spaceIconNear(screenPointOf(event), lit)?.getAttribute("zen-workspace-id");
    if (!id || id === spaces.activeWorkspace) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    const tabs = folder ? [...folder.tabs] : party || (split ? [...split.tabs] : [tab]);
    setTimeout(() => {
      try {
        if (folder) {
          folderToSpace(folder, id);
        } else {
          spaces.moveTabsToWorkspace([...tabs], id);
          spaces.lastSelectedWorkspaceTabs[id] = tab;
        }
        spaces.changeWorkspaceWithID(id).then(() => {
          leaveOpenTab(space, tabs);
          if (!folder && tab.isConnected && spaces.activeWorkspace === id) {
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

    window.addEventListener("mousedown", () => {
      openBeforePress = gBrowser.selectedTab;
    }, true);
    window.addEventListener("dragstart", () => {
      space = null;
    }, true);
    window.addEventListener("dragover", (event) => {
      if (!featureOn("dia-tab-drag") || !draggedToSpace(event)) {
        return;
      }
      const point = { x: event.clientX, y: event.clientY };
      oneSpaceAtTheEdge(point);
      const icon = spaceIconNear(point, target);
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
      // (out under the icons, it's still held over the one that's lit)
      if (!event.relatedTarget && !(target && letGoBelow(event))) {
        leave();
      }
    }, true);
    // (taken right away from the window, through there: no longer held. Only the tab itself
    // hears of it by then.)
    window.addEventListener("drag", (event) => {
      if (target && (event.screenX || event.screenY) && !spaceIconNear(screenPointOf(event), target)) {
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
