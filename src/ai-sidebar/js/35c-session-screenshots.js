    // ----- a screenshot of the page, for a question its text can't answer (29b-screenshots.js) -----
    let shot = null, // { kind, mime, b64, key: the page it's of, model: whom it was taken for }
      shotTimer = null;
    const dropShot = () => {
      clearTimeout(shotTimer);
      shotTimer = null;
      shot = null;
    };
    const canLook = () => !full && !!page && !page.none && canSeeFiles() && shotAllowed(srcUrl()) && !pageMoved();
    // the one there is, while it's still of this page and for this model
    const shotNow = () => (shot && shot.key === srcKey() && shot.model === activeModel().id && canLook() ? shot : null);
    async function lookAtPage(flow) {
      if (!canLook()) {
        return false;
      }
      const m = activeModel(),
        key = srcKey();
      const step = flow.begin("Taking a screenshot of the page", {
        kind: "read",
        ico: "camera",
        done: staysHere(m) ? "Looked at a screenshot of the page" : `Sent ${m.name} a screenshot of the page`,
      });
      const cap = await captureBrowser(src.linkedBrowser);
      if (!cap || closed || key !== srcKey()) {
        step.drop();
        return false;
      }
      dropShot();
      shot = { kind: "image", mime: "image/jpeg", b64: cap.b64, key, model: m.id };
      shotTimer = setTimeout(dropShot, SHOT_KEEP);
      step.done();
      return true;
    }
    const SHOT_NOTE =
      "\n\n(The picture is a screenshot of the page: the part they had in view. Use it for whatever the page's text leaves out: charts, pictures, colours, what's where. Read names and numbers off it exactly. If the answer is in neither, say so.)";
