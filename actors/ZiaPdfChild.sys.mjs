// Zia: spots Firefox's PDF viewer and dresses it in the space's colours. The styles are zia-pdf.css,
// loaded here since the viewer is a page of its own, not part of Zen's window; the colours are
// 28zc-pdf-colours.js's, asked for as the viewer opens and sent again whenever they change.
// Registered by zia.uc.js with a query string that changes every session, so Firefox never runs
// a cached copy of an older version, nor (by the same query) shows an older one's styles.
const { search: VERSION } = new URL(import.meta.url);
const SHEET_URL = `chrome://sine/content/zia/zia-pdf.css${VERSION}`;
const TOOLS_URL = `chrome://sine/content/zia/zia-pdf-tools.js${VERSION}`;

export class ZiaPdfChild extends JSWindowActorChild {
  #dressed = false;
  #tools = null;

  handleEvent(event) {
    if (event.type === "DOMContentLoaded" && this.isViewer()) {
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
    const doc = this.document;
    try {
      return (
        !!doc.getElementById("outerContainer") &&
        !!doc.getElementById("toolbarViewer") &&
        ((doc.nodePrincipal?.spec || "").startsWith("resource://pdf.js") ||
          !!doc.querySelector('script[src^="resource://pdf.js/"]'))
      );
    } catch (err) {
      return false;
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
    this.askForColours();
    this.contentWindow.addEventListener("load", () => this.addTools(), { once: true });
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
    if (!root || !colours) {
      return;
    }
    const { light, ...rest } = colours;
    root.dataset.ziaLook = light ? "light" : "dark";
    for (const [name, value] of Object.entries(rest)) {
      root.style.setProperty(`--zia-pdf-${name}`, value);
    }
  }
}
