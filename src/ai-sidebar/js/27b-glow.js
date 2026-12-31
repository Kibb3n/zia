  // ---------- the light round the message box, and then round what the assistant is doing ----------
  // A soft glow in the colours of the page's own icon, going slowly round: at the message box while there are words in it, and once
  // they're sent at the pill that says what the assistant is doing (06b-glow.css). A box with nothing in it has nothing round it.
  const iconPalettes = new Map(); // icon -> (a promise of) its colours, "grey", or "" when it can't be read

  // The icon's colours where they are round its middle ({ at: 0 to 1, n: how much of it there is, hsl }): Instagram's yellow stays at the bottom left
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
          const plain = stops.every((s) => hueApart(s.hsl[0], stops[0].hsl[0]) < 20);
          resolve(
            plain
              ? [0, 0.25, 0.5, 0.75].map((at, i) => {
                  const [hue, sat, light] = stops[0].hsl;
                  return { at, n: 4 - i, hsl: [hue + [0, 12, 0, -12][i], sat, light + [16, 0, -14, 0][i]] };
                })
              : stops
          );
        } catch {
          resolve("");
        }
      };
      img.src = url;
    });
  }
  // hue in degrees, saturation and lightness in %, as bright as a glow needs to be
  function ringHsl(r, g, b) {
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      d = max - min || 1;
    const hue = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const l = (max + min) / 510;
    const s = d / 255 / (1 - Math.abs(2 * l - 1) || 1);
    return [(hue * 60 + 360) % 360, Math.min(100, Math.max(70, s * 100)), Math.min(64, Math.max(52, l * 100))];
  }

  const hueApart = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
  function iconColours(url) {
    if (!url) {
      return Promise.resolve("");
    }
    if (iconPalettes.size > 90) {
      iconPalettes.clear();
    }
    if (!iconPalettes.has(url)) {
      iconPalettes.set(url, readRingPalette(url));
    }
    return iconPalettes.get(url);
  }
  // Those of one icon or several as a conic gradient's stops, "grey" when none has a colour, or "" when none could be read. One icon's go
  // where they are in it; several share the round between them, with the two main colours of each
  async function ringStops(urls) {
    const read = await Promise.all(urls.map(iconColours));
    const lists = read.filter((l) => Array.isArray(l));
    if (!lists.length) {
      return read.includes("grey") ? "grey" : "";
    }
    let list = lists[0];
    if (lists.length > 1) {
      const colours = lists.flatMap((l) => {
        const [main, ...rest] = [...l].sort((a, b) => b.n - a.n);
        const other = rest.find((s) => hueApart(s.hsl[0], main.hsl[0]) > 30);
        return other ? [main, other] : [main];
      });
      // (each holds for half its share before it goes over into the next, or there would be more blend than colour)
      list = colours.flatMap(({ hsl }, i) => [0.25, 0.75].map((part) => ({ hsl, at: (i + part) / colours.length })));
    }
    const css = (s, turn = 0) =>
      `hsl(${s.hsl[0].toFixed(0)} ${s.hsl[1].toFixed(0)}% ${s.hsl[2].toFixed(0)}%) ${((s.at + turn) * 360).toFixed(0)}deg`;
    // (the last and the first again past each end, so it closes without a seam)
    return [css(list.at(-1), -1), ...list.map((s) => css(s)), css(list[0], 1)].join(", ");
  }

  // The icon of a site in the web results, as a small picture, or "". The browser only has icons of sites you've been to, and hands out a grey
  // globe for the rest. mayAsk: the assistant is opening a page there itself, so the site can be asked for its icon as well (no cookies go
  // with it, as none go with the page)
  const siteIcons = new Map();
  function iconPicture(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onerror = () => resolve("");
      img.onload = () => {
        try {
          const canvas = h("canvas", { width: 32, height: 32 });
          canvas.getContext("2d").drawImage(img, 0, 0, 32, 32);
          resolve(canvas.toDataURL());
        } catch {
          resolve("");
        }
      };
      img.src = src;
    });
  }
  let greyGlobe = null;
  async function askSiteIcon(url, mayAsk) {
    greyGlobe ||= iconPicture("page-icon:https://nowhere.invalid/");
    const known = await iconPicture("page-icon:" + url);
    if (known && known !== (await greyGlobe)) {
      return known;
    }
    if (!mayAsk || !/^https?:/i.test(url)) {
      return "";
    }
    const usual = await fetchIcon(new URL("/favicon.ico", url).href);
    if (usual) {
      return usual;
    }
    // not where it usually is: the page says where, once it has been read
    const link = await Promise.race([iconLink(hostOf(url)).promise, new Promise((r) => setTimeout(r, 8000))]);
    return link ? fetchIcon(link) : "";
  }
  async function fetchIcon(at) {
    try {
      const res = await fetch(at, { credentials: "omit", signal: AbortSignal.timeout(4000) });
      const blob = res.ok ? await res.blob() : null;
      if (!blob?.size || blob.size > 400000) {
        return "";
      }
      const local = URL.createObjectURL(blob);
      const picture = await iconPicture(local);
      URL.revokeObjectURL(local);
      return picture;
    } catch {
      return "";
    }
  }
  // where a site's pages say its icon is (from the ones the assistant reads: 16-google-docs.js)
  const iconLinks = new Map();
  function iconLink(host) {
    if (!iconLinks.has(host)) {
      if (iconLinks.size > 200) {
        iconLinks.clear();
      }
      iconLinks.set(host, Promise.withResolvers());
    }
    return iconLinks.get(host);
  }
  function noteIconLink(url, base, html) {
    let at = "";
    for (const [tag] of html.slice(0, 300000).matchAll(/<link\b[^>]*>/gi)) {
      const value = (name) => {
        const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
        return m ? m[1] || m[2] || m[3] || "" : "";
      };
      if (/^(?:shortcut )?icon$|^apple-touch-icon$/i.test(value("rel").trim())) {
        try {
          at = new URL(value("href").replace(/&amp;/g, "&"), base || url).href;
        } catch {}
        if (at.startsWith("https:")) {
          break;
        }
        at = "";
      }
    }
    iconLink(hostOf(url)).resolve(at);
  }
  function siteIcon(url, mayAsk) {
    const key = hostOf(url) + (mayAsk ? "" : "|known");
    if (siteIcons.size > 120) {
      siteIcons.clear();
    }
    if (!siteIcons.has(key)) {
      const asked = askSiteIcon(url, mayAsk);
      siteIcons.set(key, asked);
      asked.then((picture) => picture || siteIcons.delete(key)); // (none this time: it may answer the next)
    }
    return siteIcons.get(key);
  }

  // What the ring wears: the colours of these icons. New ones come up over the old
  function makeRingPaint(ring) {
    let key = null;
    return async (urls) => {
      const want = urls.filter(Boolean).join("|");
      if (want === key) {
        return;
      }
      key = want;
      const stops = await ringStops(urls.filter(Boolean));
      if (key !== want) {
        return;
      }
      const layer = h("i", { className: stops === "grey" ? "zia-ai-ring-grey" : "" });
      if (stops && stops !== "grey") {
        layer.style.setProperty("--ring-stops", stops);
      }
      const old = [...ring.children];
      ring.append(layer);
      if (!motionOK() || !ring.getClientRects().length) {
        old.forEach((o) => o.remove());
        return;
      }
      layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: "ease-in-out" }).onfinish = () =>
        old.forEach((o) => o.remove());
    };
  }

  // box: what it goes round. It's a ring of those colours, out of focus, and only what's outside the box shows
  const GLOW_OUT_MS = 450;
  function makeGlow(box) {
    const ring = h("div", { className: "zia-ai-ring" }, h("i"));
    const el = h("div", { className: "zia-ai-halo", hidden: true }, h("div", {}, ring));
    el.setAttribute("aria-hidden", "true");
    box.prepend(el);
    let on = false,
      timer = 0;
    return {
      wear: makeRingPaint(ring),
      set(want) {
        if (want === on) {
          return;
        }
        on = want;
        clearTimeout(timer);
        if (on) {
          el.hidden = false;
          void el.offsetWidth; // (so it fades in from nothing)
        } else {
          timer = setTimeout(() => (el.hidden = true), GLOW_OUT_MS);
        }
        el.classList.toggle("zia-ai-lit", on);
      },
    };
  }

