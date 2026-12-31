    // ----- pictures in an answer (26b-pictures.js finds them) -----
    let picsNote = "", // told to the model when the pictures they asked for are already there
      picsAsk = ""; // what the small model is asked in place of "show me pictures of…": it says it can't, with the pictures right above
    const answerBefore = (m) => convo.slice(0, Math.max(0, convo.indexOf(m))).findLast((x) => x.role === "assistant")?.content || "";
    // which of the things in the last answer a message picks out ("the recipe for the first one")
    const pickedOne = (m) => (m && !m.fromSkill ? nthNamed(m.content || "", answerBefore(m)) : "");
    // Pictures asked for in so many words, or null when they weren't
    async function askedPictures(m, signal) {
      let name = pictureAsk(m?.content);
      if (!name || !picturesOn() || m.fromSkill || m.manage) {
        return null;
      }
      const picked = pickedOne(m);
      if (picked) {
        name = picked;
      } else if (name === "it") {
        // of what was being talked about: the things just listed, or the subject of the last question that had one
        const users = convo.slice(0, convo.indexOf(m)).filter((x) => x.role === "user" && !x.fromSkill);
        const names = listedNames(answerBefore(m)),
          root = leansOn(users.at(-1)) || users.at(-1)?.content || "";
        const subject = (x) => {
          const asked = pictureAsk(x.content);
          return (asked !== "it" && asked) || pictureDish(x.content) || pictureSubject(x.content);
        };
        if (names.length > 1 && !subject({ content: root })) {
          return { name: "", pics: await namedPictures(names, { sort: picSort(root), strict: false, signal }) };
        }
        name = users.map(subject).filter(Boolean).at(-1) || "";
      }
      return name ? { name, pics: await picturesOf(name, signal) } : null;
    }
    // Pictures nobody asked for, where they help: of the things an answer lists, the dish it's a recipe for, or who or what it's about
    async function fittingPictures(m, answer, signal) {
      const text = m?.content || "";
      if (!picturesOn() || !text || m.fromSkill || m.manage || m.formats?.length || isWriting(m) || PIC_NEVER.test(text) || isRefusal(answer)) {
        return [];
      }
      const root = leansOn(m) || text,
        picked = pickedOne(m),
        dish = pictureDish(text) || (isFoodAsk(text) && ONE_DISH.test(text) ? picked : "");
      if (dish) {
        return namedPictures([dish], { sort: PIC_FOOD, titled: true, signal });
      }
      if (ONE_DISH.test(text)) {
        return []; // (what a recipe lists is its ingredients)
      }
      const subject = picked || pictureSubject(text);
      if (subject) {
        const pics = await namedPictures([subject], { sort: picked ? picSort(root) : null, titled: true, signal });
        return pics.filter((p) => picked || picAgrees(p, answer));
      }
      if (PIC_GRIM.test(root) || !(wantsThings(root) || isFoodAsk(root) || LISTS_SIGHTS.test(root))) {
        return [];
      }
      const names = listedNames(answer);
      const pics = names.length > 1 ? await namedPictures(names, { sort: picSort(root), signal }) : [];
      return pics.length > 1 ? pics : []; // (one out of five looks like it's the pick of them)
    }
    // Puts them in the answer and keeps them with the chat. top: above the words (they were asked for)
    function showPictures(block, pics, top) {
      if (!pics?.length) {
        return;
      }
      block.querySelector(".zia-ai-pics")?.remove();
      const answers = block.querySelectorAll(".zia-ai-answer"),
        row = picturesRow(pics, block.classList.contains("zia-ai-noanim"));
      if (top) {
        answers[0].before(row);
      } else {
        [...answers].at(-1).after(row);
      }
    }
    const keptPictures = (pics) => pics.map(({ src, url, name, from }) => ({ src, url, name, from }));
