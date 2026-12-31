// The window's side of ZiaPdfChild: the colours of the space the PDF is in, from 28zc-pdf-colours.js.
export class ZiaPdfParent extends JSWindowActorParent {
  receiveMessage({ name }) {
    return name === "ZiaPdf:Colours" ? this.browsingContext.top.embedderElement?.ownerDocument.defaultView.ZiaPdfColours?.() : null;
  }
}
