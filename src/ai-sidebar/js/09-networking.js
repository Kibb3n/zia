  // ---------- offline extractive summarizer ----------
  function extractive(text, n = 6) {
    const sents = (text.replace(/\s+/g, " ").match(/[^.!?。！？]+[.!?。！？]+/g) || [])
      .map((s) => s.trim())
      .filter((s) => s.length > 30 && s.length < 400);
    if (sents.length <= n) {
      return sents.map((s) => "- " + s).join("\n");
    }
    const stop = new Set(
      "the and for with that this from which who his her their has have had not but also than then into over after before are was were been its they you your".split(
        " "
      )
    );
    const words = (s) => (s.toLowerCase().match(/[\p{L}']{3,}/gu) || []).filter((w) => !stop.has(w));
    const freq = new Map();
    for (const s of sents) {
      for (const w of words(s)) {
        freq.set(w, (freq.get(w) || 0) + 1);
      }
    }
    return sents
      .map((s, i) => {
        const ws = words(s);
        const score =
          (ws.reduce((a, w) => a + freq.get(w), 0) / Math.sqrt(ws.length || 1)) * (i < sents.length * 0.3 ? 1.15 : 1);
        return { s, i, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, n)
      .sort((a, b) => a.i - b.i)
      .map((x) => "- " + x.s)
      .join("\n");
  }

  // ---------- networking ----------
  const httpError = (status, body) => {
    let msg = String(body);
    try {
      const j = JSON.parse(msg);
      msg = (Array.isArray(j) ? j[0] : j)?.error?.message || msg;
    } catch {}
    return (
      `${status} ${msg.replace(/\s+/g, " ").slice(0, 300)}` +
      (status === 401 || status === 403 ? " (check the API key / access settings of your AI server)" : "")
    );
  };
  // Google's 429 names the quotas that ran out (in the message, past where httpError cuts it, and in its details). "limit: 0" means
  // the key's plan has no quota for that model at all (on the free tier: a model the free tier doesn't include), so it fails from the
  // very first request and neither waiting nor retrying helps. A per-day quota resets at midnight Pacific time.
  const quotaOf = (err) => {
    if (!err || Number(err.code) !== 429) {
      return null;
    }
    const msg = String(err.message || ""),
      details = Array.isArray(err.details) ? err.details : [];
    const violations = details.flatMap((d) => (Array.isArray(d?.violations) ? d.violations : []));
    const ids =
      violations.map((v) => `${v.quotaId || ""} ${v.quotaMetric || ""} ${v.description || ""}`).join(" ") + " " + msg;
    const delay = parseFloat(details.find((d) => /RetryInfo$/.test(d?.["@type"] || ""))?.retryDelay);
    // "* Quota exceeded for metric: …_requests, limit: 20, model: …, description: Generate content requests per day limit exceeded…"
    const rpd = [...msg.matchAll(/metric:\s*\S*requests\S*,\s*limit:\s*(\d+),[^\n]*per day/gi)].map((m) =>
      Number(m[1])
    )[0];
    return {
      zero: [...msg.matchAll(/\blimit:\s*(\d+)/g)].some((m) => Number(m[1]) === 0),
      rpd: Number.isFinite(rpd) ? rpd : null, // requests per day, when that is the quota that ran out
      daily: /PerDay|per day/i.test(ids),
      free: /free.?tier/i.test(ids),
      model:
        violations.find((v) => v.quotaDimensions?.model)?.quotaDimensions.model ||
        (msg.match(/\bmodel:\s*([\w.-]+)/) || [])[1] ||
        "",
      retryMs: Number.isFinite(delay) && delay > 0 ? delay * 1000 : 0,
    };
  };
  const httpFailure = (status, body, retryAfter) => {
    const e = new Error(httpError(status, body));
    e.status = Number(status);
    const seconds = Number(retryAfter);
    const date = Date.parse(retryAfter || "");
    if (Number.isFinite(seconds) && seconds > 0) {
      e.retryAfterMs = seconds * 1000;
    } else if (Number.isFinite(date)) {
      e.retryAfterMs = Math.max(0, date - Date.now());
    }
    if (e.status === 429) {
      try {
        const j = JSON.parse(String(body));
        e.quota = quotaOf((Array.isArray(j) ? j[0] : j)?.error);
      } catch {}
      if (!e.retryAfterMs && e.quota?.retryMs) {
        e.retryAfterMs = e.quota.retryMs;
      }
    }
    return e;
  };
  const responseStatus = (e) => Number(e?.status || (String(e?.message || e).match(/^(\d{3})\b/) || [])[1]);
  const waitText = (ms) =>
    ms >= 5400000
      ? `about ${Math.round(ms / 3600000)} hours`
      : ms >= 3000000
        ? "about an hour"
        : ms >= 90000
          ? `about ${Math.round(ms / 60000)} minutes`
          : `${Math.max(1, Math.round(ms / 1000))} seconds`;
  const userFacingError = (e, m = activeModel()) => {
    const message = String(e?.message || e);
    if (responseStatus(e) === 429 && provider(m) === "gemini") {
      const q = e?.quota,
        name = q?.model || m.model || "this model";
      if (q?.zero) {
        return q.free
          ? `${name} isn't included in the Gemini API's free tier: Google gives this key a limit of 0 for it, so it fails every time, however little you've used. Choose a model the free tier includes, such as Newest Flash, or turn on billing for this key's project in Google AI Studio.`
          : `Google gives this key's project no quota for ${name} (a limit of 0), so it fails every time, however little you've used. Choose another model, or raise its limit in Google AI Studio.`;
      }
      if (q?.daily) {
        return `You've used today's Gemini quota for ${name}. It resets at midnight Pacific time${q.retryMs ? `, in ${waitText(q.retryMs)}` : ""}. Until then, choose another model (each has its own quota), or turn on billing in Google AI Studio.`;
      }
      if (q) {
        return `Too many requests to ${name} in the last minute for this key's Gemini plan. Try again in ${q.retryMs ? waitText(q.retryMs) : "a minute"}, or choose another model.`;
      }
      return "Google has rate-limited this Gemini API project. Check this model's limits in Google AI Studio. If its quota is exhausted or set to zero, wait for its reset, choose a model with available quota, or enable Gemini API billing; the sidebar can't override Google's limits.";
    }
    if (responseStatus(e) === 429) {
      return "This model is rate-limited right now. The sidebar retried automatically. Try again shortly, switch models, or check your provider's quota.";
    }
    return message;
  };

  // Keep both key headers for compatibility with AFM Server builds that use either name.
  const authHeaders = (m) => (apiKey(m) ? { authorization: `Bearer ${apiKey(m)}`, "x-api-key": apiKey(m) } : {});

  async function* fetchChunks(url, headers, body, signal) {
    const res = await fetch(url, { method: "POST", signal, headers, body });
    if (!res.ok) {
      throw httpFailure(res.status, await res.text(), res.headers?.get?.("Retry-After"));
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      yield dec.decode(value, { stream: true });
    }
  }

  // Raw browser channel: unlike fetch(), it adds no Origin / Sec-Fetch-* headers, which some
  // local servers (like afm-server) may reject with 403.
  async function* channelChunks(url, headers, body, signal) {
    const { NetUtil } = ChromeUtils.importESModule("resource://gre/modules/NetUtil.sys.mjs");
    let ch;
    try {
      ch = NetUtil.newChannel({ uri: url, loadUsingSystemPrincipal: true }).QueryInterface(Ci.nsIHttpChannel);
      const sis = Cc["@mozilla.org/io/string-input-stream;1"].createInstance(Ci.nsIStringInputStream);
      sis.setUTF8Data(body);
      ch.QueryInterface(Ci.nsIUploadChannel2).explicitSetUploadStream(sis, "application/json", -1, "POST", false);
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() !== "content-type") {
          ch.setRequestHeader(k, v, false);
        }
      }
    } catch (e) {
      e.channelSetup = true;
      throw e;
    }

    const queue = [];
    let wake = null,
      done = false,
      failure = null,
      status = 0,
      full = "",
      retryAfter = "";
    const ping = () => {
      wake?.();
      wake = null;
    };
    const dec = new TextDecoder();
    const listener = {
      QueryInterface: ChromeUtils.generateQI(["nsIStreamListener", "nsIRequestObserver"]),
      onStartRequest() {
        try {
          status = ch.responseStatus;
        } catch {}
      },
      onDataAvailable(_req, stream, _offset, count) {
        const bin = NetUtil.readInputStreamToString(stream, count);
        const txt = dec.decode(
          Uint8Array.from(bin, (c) => c.charCodeAt(0)),
          { stream: true }
        );
        full += txt;
        if (status < 400) {
          queue.push(txt);
          ping();
        }
      },
      onStopRequest(_req, code) {
        try {
          retryAfter = ch.getResponseHeader("Retry-After");
        } catch {}
        if (signal.aborted) {
          failure = new DOMException("aborted", "AbortError");
        } else if (!Components.isSuccessCode(code) && !status) {
          failure = new TypeError("network error");
        }
        done = true;
        ping();
      },
    };
    signal.addEventListener(
      "abort",
      () => {
        try {
          ch.cancel(Components.results.NS_BINDING_ABORTED);
        } catch {}
      },
      { once: true }
    );
    try {
      ch.asyncOpen(listener);
    } catch (e) {
      e.channelSetup = true;
      throw e;
    }

    try {
      for (;;) {
        while (queue.length) {
          yield queue.shift();
        }
        if (done) {
          break;
        }
        await new Promise((r) => (wake = r));
      }
    } finally {
      if (!done) {
        try {
          ch.cancel(Components.results.NS_BINDING_ABORTED);
        } catch {}
      }
    } // whoever was reading has enough: the server can stop writing
    if (failure) {
      throw failure;
    }
    if (status >= 400) {
      throw httpFailure(status, full, retryAfter);
    }
  }

  async function* chunks(url, headers, body, signal, m) {
    if (isLocal(m)) {
      try {
        yield* channelChunks(url, headers, body, signal);
        return;
      } catch (e) {
        if (!e.channelSetup) {
          throw e;
        }
        console.warn("[Zia] AI sidebar: channel transport unavailable, using fetch", e);
      }
    }
    yield* fetchChunks(url, headers, body, signal);
  }

  // Providers can return a transient 429 before streaming starts. Retry with a short bounded
  // backoff, respecting Retry-After when available, then let the UI explain any remaining quota limit.
  function waitForRetry(ms, signal) {
    if (signal?.aborted) {
      return Promise.reject(new DOMException("aborted", "AbortError"));
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(new DOMException("aborted", "AbortError"));
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      if (signal?.aborted) {
        onAbort();
      }
    });
  }
  async function* resilientChunks(url, headers, body, signal, m, maxRetries = 1) {
    for (let attempt = 0; ; attempt++) {
      try {
        yield* chunks(url, headers, body, signal, m);
        return;
      } catch (e) {
        if (e.status !== 429 || attempt >= maxRetries || signal?.aborted) {
          throw e;
        }
        // no quota for this model at all, today's quota used up, or a longer wait than is worth sitting through: a retry can't help
        if (e.quota?.zero || e.quota?.daily || e.retryAfterMs > 10000) {
          throw e;
        }
        const delay = Math.min(10000, Math.max(1000, e.retryAfterMs || 1000 * 2 ** attempt));
        await waitForRetry(delay, signal);
      }
    }
  }

  // GET (used to list a server's models). Local servers go through a raw channel, like the chat requests.
  async function httpGet(url, headers = {}) {
    if (!LOCAL_RE.test(url)) {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      const txt = await res.text();
      if (!res.ok) {
        throw new Error(httpError(res.status, txt));
      }
      return txt;
    }
    const { NetUtil } = ChromeUtils.importESModule("resource://gre/modules/NetUtil.sys.mjs");
    return new Promise((resolve, reject) => {
      let ch,
        full = "",
        status = 0;
      try {
        ch = NetUtil.newChannel({ uri: url, loadUsingSystemPrincipal: true }).QueryInterface(Ci.nsIHttpChannel);
        for (const [k, v] of Object.entries(headers)) {
          ch.setRequestHeader(k, v, false);
        }
      } catch (e) {
        reject(e);
        return;
      }
      const timer = setTimeout(() => {
        try {
          ch.cancel(Components.results.NS_BINDING_ABORTED);
        } catch {}
        reject(new Error("timed out"));
      }, 8000);
      const dec = new TextDecoder();
      try {
        ch.asyncOpen({
          QueryInterface: ChromeUtils.generateQI(["nsIStreamListener", "nsIRequestObserver"]),
          onStartRequest() {
            try {
              status = ch.responseStatus;
            } catch {}
          },
          onDataAvailable(_r, stream, _o, count) {
            const bin = NetUtil.readInputStreamToString(stream, count);
            full += dec.decode(
              Uint8Array.from(bin, (c) => c.charCodeAt(0)),
              { stream: true }
            );
          },
          onStopRequest(_r, code) {
            clearTimeout(timer);
            if (status >= 400) {
              reject(new Error(httpError(status, full)));
            } else if (!Components.isSuccessCode(code) && !status) {
              reject(new TypeError("network error"));
            } else {
              resolve(full);
            }
          },
        });
      } catch (e) {
        clearTimeout(timer);
        reject(e);
      }
    });
  }

