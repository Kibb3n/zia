  // ---------- the ring round the message box while the assistant thinks and writes ----------
  // The ring the open essential has, in the colours of the page's own icon, going round the box. It draws itself out of the send
  // button both ways till its ends meet, and runs back into it once the answer is finished (06b-thinking-ring.css).
  const RING_IN_MS = 750;
  const RING_OUT_MS = 480;
  const ringPalettes = new Map(); // icon -> its colours as gradient stops, "grey", or "" when it can't be read

  // The icon's colours where they are round its middle, as stops for a conic gradient: Instagram's yellow stays at the bottom left
  // and its purple at the top right. Slices with no colour of their own are left to blend from the ones beside them.
  function readRingPalette(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onerror = () => resolve("");
      img.onload = () => {
        try {
          const size = 32,
            slices = 12;
          const canvas = h("canvas", { width: size, height: size });
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, size, size);
          const { data } = ctx.getImageData(0, 0, size, size);
          const sums = Array.from({ length: slices }, () => ({ n: 0, r: 0, g: 0, b: 0 }));
          let seen = 0;
          for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
              const i = (y * size + x) * 4;
              const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
              if (a < 128) {
                continue;
              }
              seen++;
              const max = Math.max(r, g, b),
                sat = max ? (max - Math.min(r, g, b)) / max : 0;
              if (sat < 0.25 || max < 50) {
                continue;
              } // white, grey and black have no colour to give
              const turn = Math.atan2(x + 0.5 - size / 2, size / 2 - y - 0.5) / (2 * Math.PI); // from the top, clockwise
              const s = sums[Math.round((turn + 1) * slices) % slices];
              s.n += sat;
              s.r += r * sat;
              s.g += g * sat;
              s.b += b * sat;
            }
          }
          const total = sums.reduce((n, s) => n + s.n, 0);
          if (!seen) {
            resolve("");
            return;
          }
          if (total < seen * 0.03) {
            resolve("grey");
            return;
          }
          const stops = sums
            .map((s, i) => ({ at: i / slices, n: s.n, hsl: s.n ? ringHsl(s.r / s.n, s.g / s.n, s.b / s.n) : null }))
            .filter((s) => s.n > (total / slices) * 0.15);
          // one colour all over would go round without seeming to move: a lighter and a deeper side to it
          const plain = stops.every((s) => Math.abs(((s.hsl[0] - stops[0].hsl[0] + 540) % 360) - 180) < 20);
          const list = plain
            ? [0, 0.25, 0.5, 0.75].map((at, i) => {
                const [hue, sat, light] = stops[0].hsl;
                return { at, hsl: [hue + [0, 12, 0, -12][i], sat, light + [16, 0, -14, 0][i]] };
              })
            : stops;
          const css = (s, turn = 0) =>
            `hsl(${s.hsl[0].toFixed(0)} ${s.hsl[1].toFixed(0)}% ${s.hsl[2].toFixed(0)}%) ${((s.at + turn) * 360).toFixed(0)}deg`;
          // (the last and the first again past each end, so it closes without a seam)
          resolve([css(list.at(-1), -1), ...list.map((s) => css(s)), css(list[0], 1)].join(", "));
        } catch {
          resolve("");
        }
      };
      img.src = url;
    });
  }
  // hue in degrees, saturation and lightness in %, as bright as a thin ring needs to be
  function ringHsl(r, g, b) {
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      d = max - min || 1;
    const hue = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const l = (max + min) / 510;
    const s = d / 255 / (1 - Math.abs(2 * l - 1) || 1);
    return [(hue * 60 + 360) % 360, Math.min(100, Math.max(70, s * 100)), Math.min(64, Math.max(52, l * 100))];
  }

  // box: the message box; from: what the ring comes out of
  function makeThinkingRing(box, from) {
    // the ring, and the light it throws on what's round the box: the same ring again, thicker and out of focus
    const el = h(
      "div",
      { className: "zia-ai-rings", hidden: true },
      h("div", { className: "zia-ai-ring-glow" }, h("div", {}, h("div", { className: "zia-ai-ring" }, h("i")))),
      h("div", { className: "zia-ai-ring" }, h("i"))
    );
    el.setAttribute("aria-hidden", "true");
    box.prepend(el);
    let on = false,
      level = 0, // how much of the ring is drawn, 0 to 1
      raf = 0,
      iconUrl = null;
    const draw = (v) => {
      level = v;
      el.style.setProperty("--ring-level", v.toFixed(4));
      el.hidden = !on && v === 0;
    };
    // (frame by frame: a transition of the property needs it registered with @property, which a mod's sheets can't count on. It
    // always starts from where the ring is, so one stopped half drawn runs back from there)
    const run = () => {
      cancelAnimationFrame(raf);
      const start = level,
        to = on ? 1 : 0,
        ms = (on ? RING_IN_MS : RING_OUT_MS) * Math.abs(to - start);
      if (!motionOK() || ms < 1) {
        draw(to);
        return;
      }
      const ease = on ? (t) => 1 - (1 - t) ** 3 : (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
      let t0 = 0;
      const step = (now) => {
        t0 ||= now;
        const t = Math.min(1, (now - t0) / ms);
        draw(t < 1 ? start + (to - start) * ease(t) : to);
        if (t < 1) {
          raf = requestAnimationFrame(step);
        }
      };
      raf = requestAnimationFrame(step);
    };
    const paint = (url) => {
      if (url === iconUrl) {
        return;
      }
      iconUrl = url;
      const use = (stops) => {
        if (iconUrl !== url) {
          return;
        }
        el.classList.toggle("zia-ai-ring-grey", stops === "grey");
        if (stops && stops !== "grey") {
          el.style.setProperty("--ring-stops", stops);
        } else {
          el.style.removeProperty("--ring-stops");
        }
      };
      if (!url || ringPalettes.has(url)) {
        use(url ? ringPalettes.get(url) : "");
        return;
      }
      readRingPalette(url).then((stops) => {
        if (ringPalettes.size > 60) {
          ringPalettes.clear();
        }
        ringPalettes.set(url, stops);
        use(stops);
      });
    };
    return {
      // the page's icon, now and as it changes (only read while the ring is out)
      setIcon(url) {
        if (on) {
          paint(url || "");
        }
      },
      set(want, url) {
        if (want === on) {
          return;
        }
        on = want;
        if (on) {
          paint(url || "");
          el.hidden = false;
          if (!level && box.clientWidth) {
            const b = box.getBoundingClientRect(),
              f = from.getBoundingClientRect();
            const x = f.left + f.width / 2 - b.left - b.width / 2,
              y = f.top + f.height / 2 - b.top - b.height / 2;
            el.style.setProperty("--ring-from", `${((Math.atan2(x, -y) * 180) / Math.PI).toFixed(1)}deg`);
          }
        }
        run();
      },
    };
  }

