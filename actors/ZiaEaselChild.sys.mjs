// The page's side of putting screenshots on easels (28za-easel-screenshots.js): an Easel button
// beside Copy and Download on what's selected with the browser's screenshot tool, and how the
// page is scrolled, to show that piece of it live on the easel, scrolled as it was.
const BUTTON = "zia-easel";
const SVG = "http://www.w3.org/2000/svg";
const SQUIGGLE = "M2.2 6.6C3.6 4.4 6 2.2 7 3c1.3 1-3.6 5.5-2.7 6.5 1 1.1 5-4.9 6.3-3.9 1.2.9-3.1 5-2.2 6 .9.9 3.2-2.4 4.3-1.7.8.5-.1 1.7.3 2.1.3.3.7.2 1-.1";

export class ZiaEaselChild extends JSWindowActorChild {
  receiveMessage({ name, data }) {
    const win = this.contentWindow;
    if (!win) {
      return null;
    }
    if (name === "Zia:EaselScroll") {
      win.scrollTo({ left: Number(data?.x) || 0, top: Number(data?.y) || 0, behavior: "instant" });
      return null;
    }
    return name === "Zia:EaselPage" ? this.page(win) : null;
  }

  page(win) {
    const { scrollWidth, scrollHeight } = win.document.scrollingElement || win.document.documentElement;
    return { x: win.scrollX, y: win.scrollY, w: win.innerWidth, h: win.innerHeight, wide: scrollWidth, tall: scrollHeight };
  }

  // (told of each step of a selection by the screenshot tool, its first as it opens)
  handleEvent() {
    if (!Services.prefs.getBoolPref("zia.features.easels", true) || this.browsingContext.usePrivateBrowsing) {
      return;
    }
    const overlay = this.manager.getActor("ScreenshotsComponent").overlay;
    const copy = overlay?.content && overlay.copyButton;
    if (!copy || overlay.getElementById(BUTTON)) {
      return;
    }
    const doc = this.document;
    const button = doc.createElement("button");
    button.id = BUTTON;
    button.className = "screenshots-button";
    button.title = "Put this on an easel";
    const svg = doc.createElementNS(SVG, "svg");
    for (const [name, value] of Object.entries({ viewBox: "0 0 16 16", width: 16, height: 16, fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round" })) {
      svg.setAttribute(name, value);
    }
    svg.style.pointerEvents = "none";
    const line = doc.createElementNS(SVG, "path");
    line.setAttribute("d", SQUIGGLE);
    svg.append(line);
    const label = doc.createElement("label");
    label.textContent = "Easel";
    button.append(svg, label);
    copy.after(button);

    // The tool keeps every event on the page to itself and acts on its own buttons by name, so
    // this one's are taken on their way to it
    if (!Object.hasOwn(overlay, "handleEvent")) {
      const handle = overlay.handleEvent;
      overlay.handleEvent = (event) => {
        const mine = event.originalTarget?.closest?.(`#${BUTTON}`);
        const pressed = event.type === "click" || event.type === "touchend" || (event.type === "keydown" && (event.key === "Enter" || event.key === " "));
        if (mine && pressed) {
          this.choose(overlay, mine);
        } else {
          handle.call(overlay, event);
        }
      };
    }
  }

  choose(overlay, button) {
    const win = this.contentWindow;
    const { left, bottom } = button.getBoundingClientRect();
    this.sendAsyncMessage("Zia:EaselShot", {
      region: { ...overlay.selectionRegion.dimensions, devicePixelRatio: win.devicePixelRatio },
      page: this.page(win),
      at: { x: left, y: bottom },
    });
  }
}
