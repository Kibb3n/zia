// The window's side of ZiaEaselChild: hands a selection to 28za-easel-screenshots.js.
export class ZiaEaselParent extends JSWindowActorParent {
  receiveMessage({ name, data }) {
    const browser = this.browsingContext.top.embedderElement;
    if (name === "Zia:EaselShot" && browser) {
      browser.ownerDocument.defaultView.ZiaEasels?.shot(browser, data);
    }
  }
}
