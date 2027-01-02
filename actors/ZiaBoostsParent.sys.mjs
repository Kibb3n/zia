import { ZiaBoosts } from "chrome://sine/content/zia/boosts/ZiaBoosts.sys.mjs?v=2";

export class ZiaBoostsParent extends JSWindowActorParent {
  receiveMessage(message) {
    return message.name === "ZiaBoosts:Get" ? ZiaBoosts.lookForContext(this.browsingContext) : null;
  }
}
