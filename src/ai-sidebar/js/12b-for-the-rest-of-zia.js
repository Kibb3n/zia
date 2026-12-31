  // ---------- the sidebar's models, for the rest of Zia ----------
  // Renaming downloads (tidy-downloads/) asks them too, so a model is only ever set up here. "active" is whichever the sidebar is
  // using; one that has since been removed counts as that too.
  const modelFor = (id) => allModels().find((m) => m.id === id) || activeModel();
  const modelChoices = () => allModels().map((m) => ({ value: m.id, label: m.name }));

  // One question, one answer, outside any chat. picture: a JPEG as a data: address, left out for a model that can't see
  // pictures. pictureNote: added to the question when the picture goes with it.
  async function askModel({ system, text, picture = "", pictureNote = "", model: id = "active" }, signal) {
    let m = modelFor(id);
    if (m.noModel) {
      throw new Error("add a model in the AI sidebar first");
    }
    if (provider(m) === "apple") {
      const state = await ensureAfm();
      if (state === "terms" || state === "stopped") {
        throw new Error(
          state === "terms"
            ? "Apple Intelligence's terms aren't accepted yet; open the AI sidebar to see how"
            : "AFM Server isn't running"
        );
      }
      m = modelFor(id); // (it may have moved between Apple's own server and AFM Server)
    }
    if (m.pcc) {
      const r = await ensurePcc();
      if (r.state !== "ok" && r.state !== "started") {
        throw new Error(`couldn't use ${m.name}: ${pccError(r)}`);
      }
    }
    if (!llmReady(m)) {
      throw new Error(`${m.name} needs an API key; add it in the AI sidebar`);
    }
    const ask = (withPicture) => {
      const b64 = withPicture ? picture.split(",")[1] : "";
      const files = b64 ? [{ kind: "image", mime: "image/jpeg", b64 }] : [];
      return askOnce(system, apiContent(b64 ? text + pictureNote : text, files, m), signal, true, undefined, m);
    };
    try {
      if (picture && m.vision) {
        try {
          return await ask(true);
        } catch (e) {
          // the picture was refused, or was too much for the on-device model: asked again with the words alone
          const status = responseStatus(e);
          const refused = status >= 400 && status < 500 && ![401, 403, 429].includes(status);
          if (signal?.aborted || !(refused || e.afmStandIn)) {
            throw e;
          }
        }
      }
      return await ask(false);
    } catch (e) {
      if (signal?.aborted) {
        throw new Error(`${m.name} took too long`);
      }
      if (e instanceof TypeError) {
        if (provider(m) === "apple") {
          afmOkAt = 0;
        } // check it again next time instead of trusting the last check
        throw new Error(`couldn't reach ${m.name}`);
      }
      throw new Error(userFacingError(e, m));
    }
  }

