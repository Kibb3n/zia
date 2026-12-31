// Zia: spots Firefox's PDF viewer and dresses it in the space's colours. The styles are zia-pdf.css,
// loaded here since the viewer is a page of its own, not part of Zen's window; the colours are
// 28zc-pdf-colours.js's, asked for as the viewer opens and sent again whenever they change.
// Registered by zia.uc.js with a query string that changes every session, so Firefox never runs
// a cached copy of an older version, nor (by the same query) shows an older one's styles.
const { search: VERSION } = new URL(import.meta.url);
const SHEET_URL = `chrome://sine/content/zia/zia-pdf.css${VERSION}`;
const TOOLS_URL = `chrome://sine/content/zia/zia-pdf-tools.js${VERSION}`;

// The space's paint as a picture, to go behind the viewer. What's over it is what a chat in a tab has
// (src/ai-sidebar/css/17-full-chat.css): a shade lighter in light mode and darker in dark, and a soft light of the accent.
function sheetOf({ light, paint, flat, glow }) {
  const shade = light ? "rgba(255, 255, 255, 0.35)" : "rgba(0, 0, 0, 0.25)";
  const lightAt = (where, strength) => `radial-gradient(${where}, color-mix(in srgb, ${glow} ${strength}, transparent), transparent)`;
  const layers = [lightAt("90% 70% at 85% 0%", "11%"), lightAt("80% 60% at 10% 100%", "8%"), `linear-gradient(${shade}, ${shade})`, paint, flat]
    .filter((layer) => layer !== "none")
    .join(", ")
    .replace(/[&<"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="height: 100%; background: ${layers}"></div></foreignObject></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export class ZiaPdfChild extends JSWindowActorChild {
  #dressed = false;
  #tools = null;
  #painted = "";

  handleEvent(event) {
    // (the moment there's a page at all: dressed any later, Firefox's own look is drawn first and then jumps)
    if (event.type === "DOMDocElementInserted" && this.isViewer()) {
      this.dress();
    } else if (event.type === "pageshow" && event.persisted && this.#dressed) {
      // (gone back to: the space may have changed meanwhile)
      this.askForColours();
    }
  }

  receiveMessage({ name, data }) {
    if (name === "ZiaPdf:Colours" && this.#dressed) {
      this.paint(data);
    }
  }

  // Firefox's own viewer: its page runs from resource://pdf.js, which a
  // website's copy of PDF.js can't.
  isViewer() {
    try {
      return this.document.nodePrincipal.spec.startsWith("resource://pdf.js/");
    } catch (err) {
      return false; // (some have no address to look at)
    }
  }

  dress() {
    if (!Services.prefs.getBoolPref("zia.pdf.dia-style", true)) {
      return;
    }
    try {
      const { windowUtils } = this.contentWindow;
      windowUtils.loadSheetUsingURIString(SHEET_URL, windowUtils.AUTHOR_SHEET);
      this.document.documentElement.classList.add("ziaPdf");
      this.#dressed = true;
    } catch (err) {
      console.error("[Zia] PDF viewer:", err);
      return;
    }
    // (the colours last shared are here already; this window's own, if it's another, follow)
    this.paint(Services.cpmm.sharedData.get("ZiaPdf:Colours"));
    this.askForColours();
    // Until something's pressed it's still opening, and nothing slides: a sidebar left open is just there
    const { documentElement: root } = this.document;
    root.toggleAttribute("data-zia-opening", true);
    for (const type of ["pointerdown", "keydown"]) {
      this.contentWindow.addEventListener(type, () => root.removeAttribute("data-zia-opening"), { once: true, capture: true });
    }
    this.contentWindow.addEventListener("click", (event) => this.wantsTools(event), true);
  }

  // Option-click on ⋮: the tools are only fetched the first time, open, and see to the clicks after it themselves
  wantsTools(event) {
    if (event.altKey && !this.#tools && event.target.closest?.("#secondaryToolbarToggleButton")) {
      event.stopImmediatePropagation();
      event.preventDefault();
      this.addTools();
    }
  }

  // The page tools, run as the viewer's own page (with no more say than it has)
  addTools() {
    try {
      const win = this.contentWindow;
      this.#tools = Cu.Sandbox(win, { sandboxPrototype: win, sameZoneAs: win, wantXrays: false });
      Services.scriptloader.loadSubScript(TOOLS_URL, this.#tools);
    } catch (err) {
      console.error("[Zia] PDF viewer: page tools", err);
    }
  }

  askForColours() {
    this.sendQuery("ZiaPdf:Colours").then(
      (colours) => this.paint(colours),
      (err) => {
        // (an AbortError: the tab was closed or went elsewhere first)
        if (err?.name !== "AbortError") {
          console.error("[Zia] PDF viewer: colours", err);
        }
      }
    );
  }

  paint(colours) {
    const root = this.document?.documentElement;
    const now = JSON.stringify(colours);
    if (!root || !colours || now === this.#painted) {
      return;
    }
    this.#painted = now;
    const { light, paint, glow, ...rest } = colours;
    rest.sheet = sheetOf(colours);
    root.dataset.ziaLook = light ? "light" : "dark";
    root.toggleAttribute("data-zia-grain", Number(rest["grain-opacity"]) > 0);
    for (const [name, value] of Object.entries(rest)) {
      root.style.setProperty(`--zia-pdf-${name}`, value);
    }
  }
}
