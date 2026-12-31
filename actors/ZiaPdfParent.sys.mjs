// The window's side of ZiaPdfChild: the colours of the space the PDF is in, from 28zc-pdf-colours.js.
export class ZiaPdfParent extends JSWindowActorParent {
  receiveMessage({ name }) {
    const browser = this.browsingContext.top.embedderElement;
    return name === "ZiaPdf:Colours" ? browser?.ownerDocument.defaultView.ZiaPdfColours?.(browser) : null;
  }
}
