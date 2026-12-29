  // ---------- Apple Intelligence: the local server (Mac only) ----------
  // A mod can't call Apple's on-device model directly, so it goes through a small server on this Mac. There are two:
  //   1. `fm serve`, Apple's own, part of macOS 27. Nothing to install. Its terms have to be accepted once (sudo fm license), which only
  //      the user can do; until then, and on macOS 26, it can't be used.
  //   2. AFM Server, a separate menu bar app.
  // The first is used whenever it can be. It is started here when it's needed and stops with the browser. The second is somebody's app
  // with an icon in their menu bar, so it's theirs to open: it's only opened from here once they've asked for that (openafm).
  const runTool = async (command, args, ms = 6000) => {
    // a short command's exit code and output
    const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
    const proc = await Subprocess.call({ command, arguments: args, stderr: "stdout" });
    const timer = setTimeout(() => {
      try {
        proc.kill();
      } catch {}
    }, ms);
    let out = "";
    try {
      for (let s; (s = await proc.stdout.readString());) {
        out += s;
      }
    } catch {}
    const { exitCode } = await proc.wait();
    clearTimeout(timer);
    return { exitCode, out };
  };
  // "ready" (its terms are accepted), "terms" (it's here, but they aren't) or "none" (not on this Mac)
  let fmStateAt = 0,
    fmStateWas = "";
  async function fmState(fresh) {
    if (!HAS_APPLE) {
      return "none";
    }
    if (!fresh && fmStateWas && Date.now() - fmStateAt < (fmStateWas === "ready" ? 36e5 : 20000)) {
      return fmStateWas;
    }
    let s = "none";
    try {
      if (await IOUtils.exists(FM_BIN)) {
        const r = await runTool(FM_BIN, ["license", "--status"]);
        s = r.exitCode === 0 && !/not agreed/i.test(r.out) ? "ready" : "terms";
      }
    } catch (e) {
      console.warn("[Zia] AI sidebar: couldn't check for Apple's fm tool", e);
    }
    fmStateAt = Date.now();
    fmStateWas = s;
    return s;
  }
  const setVia = (v) => {
    if (pref("applevia", "afm") !== v) {
      setPref("applevia", v);
      console.log("[Zia] AI sidebar: Apple Intelligence through", v === "fm" ? "macOS's own fm server" : "AFM Server");
    }
  };
  // Is it really Apple's server that answers on the port? (its model list has "system" in it)
  async function fmHealthy(ms = 1500) {
    try {
      const txt = await Promise.race([
        httpGet(FM_BASE + "/models"),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
      ]);
      return /"id"\s*:\s*"system"/.test(txt);
    } catch {
      return false;
    }
  }
  // Starts `fm serve`, for this Mac only (127.0.0.1). It runs under a tiny shell script that waits for its input to close, which
  // happens when the browser quits or crashes, and then stops the server, so nothing is left running.
  // (not descriptor 3: Firefox watches that one to know whether the process is alive, and kills the script when it's taken over)
  const FM_KEEPER =
    'exec 9<&0; "$1" serve --host 127.0.0.1 --port "$2" </dev/null >/dev/null 2>&1 9<&- & p=$!; (cat <&9 >/dev/null; kill "$p" 2>/dev/null) & exec 9<&-; wait "$p"';
  async function launchFm() {
    try {
      const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
      const proc = await Subprocess.call({
        command: "/bin/sh",
        arguments: ["-c", FM_KEEPER, "sh", FM_BIN, String(FM_PORT)],
        stderr: "ignore",
      });
      let over = false;
      proc.wait().then(
        ({ exitCode }) => {
          over = true;
          afmOkAt = 0;
          try {
            proc.stdin.close(true);
          } catch {}
          console.log("[Zia] AI sidebar: fm serve ended", exitCode);
        },
        () => {
          over = true;
        }
      );
      for (let waited = 0; waited < 15000 && !over; waited += 250) {
        await new Promise((r) => setTimeout(r, 250));
        if (await fmHealthy(1000)) {
          return true;
        }
      }
      if (!over) {
        try {
          proc.stdin.close(true);
        } catch {}
      }
    } catch (e) {
      console.warn("[Zia] AI sidebar: couldn't start fm serve", e);
    }
    return false;
  }
  // AFM Server isn't opened by itself unless its setting is on. (Not the mod's old "afmautostart": that one was on for everybody, and
  // Sine wrote it into their preferences, so it says nothing about what anyone wants.)
  const OPEN_AFM = "openafm";
  const opensAfm = () => bool(OPEN_AFM, false);
  const AFM_RELEASES = "https://github.com/Techopolis/afm-server/releases";
  const afmIsLocalHere = () => /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(afmModel().base);
  const afmHealthUrl = () =>
    afmModel()
      .base.replace(/\/v1\/?$/, "")
      .replace(/\/+$/, "") + "/debug/health";
  let afmOkAt = 0,
    afmStarting = null;
  async function afmHealthy(ms = 1500) {
    try {
      const key = afmModel().key;
      const txt = await Promise.race([
        httpGet(afmHealthUrl(), key ? { authorization: `Bearer ${key}`, "x-api-key": key } : {}),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
      ]);
      return /"status"\s*:\s*"ok"/i.test(txt) || /\bok\b/i.test(txt);
    } catch {
      return false;
    }
  }
  // Something answers there, though not to the health check: an older AFM Server, or another server put at its address
  async function afmAnswers(ms = 1500) {
    const { base, key } = afmModel();
    try {
      await Promise.race([
        httpGet(base + "/models", key ? { authorization: `Bearer ${key}`, "x-api-key": key } : {}),
        new Promise((_, rej) => setTimeout(() => rej(new TypeError("timeout")), ms)),
      ]);
      return true;
    } catch (e) {
      return !(e instanceof TypeError) && !/timed out/i.test(String(e?.message));
    }
  }
  // Where AFM Server's app is on this Mac, "" when it isn't in either Applications folder
  async function afmApp() {
    const home = Services.dirsvc.get("Home", Ci.nsIFile).path;
    for (const dir of ["/Applications", PathUtils.join(home, "Applications")]) {
      for (const name of ["afm-server.app", "AFM Server.app"]) {
        const path = PathUtils.join(dir, name);
        if (await IOUtils.exists(path).catch(() => false)) {
          return path;
        }
      }
    }
    return "";
  }
  // Opens it in the background: -g doesn't bring it to the front, -j opens it hidden. Only that one app, and nothing else.
  async function launchAfm() {
    try {
      const path = await afmApp();
      if (path) {
        return (await runTool("/usr/bin/open", ["-g", "-j", path], 15000)).exitCode === 0;
      }
    } catch (e) {
      console.warn("[Zia] AI sidebar: couldn't open AFM Server", e);
    }
    return false;
  }
  // Opens it and waits for its server, which loads the model first: usually a few seconds
  async function startAfm() {
    if (!(await launchAfm())) {
      return false;
    }
    for (let waited = 0; waited < 25000; waited += 500) {
      await new Promise((r) => setTimeout(r, 500));
      if (await afmHealthy(1000)) {
        afmOkAt = Date.now();
        return true;
      }
    }
    return false;
  }
  // Makes sure a server is up before Apple Intelligence is used. Resolves to "ok" (already running), "started" (it was started
  // and is now ready), "terms" (Apple's own server only needs its terms accepted, and AFM Server isn't running either), "stopped"
  // (AFM Server is what's needed, and it isn't running) or "skip" (not applicable). Calls at the same time share one start, and a recent good health check
  // is trusted for 30 seconds so ordinary messages wait for nothing.
  let afmLaunching = false;
  const afmWaiters = new Set(); // "starting" callbacks of everyone waiting on the current check
  async function ensureAfm(onStarting) {
    if (!HAS_APPLE) {
      return "skip";
    }
    if (Date.now() - afmOkAt < 30000) {
      return "ok";
    }
    if (onStarting) {
      if (afmLaunching) {
        onStarting();
      } else {
        afmWaiters.add(onStarting);
      }
    }
    // one check-and-start at a time: everyone who asks meanwhile waits for the same answer (and nothing is launched twice)
    afmStarting ||= (async () => {
      const starting = () => {
        afmLaunching = true;
        for (const f of afmWaiters) {
          try {
            f();
          } catch {}
        }
      };
      const fm = pref("appleengine", "auto") === "afm" ? "none" : await fmState();
      if (fm === "ready") {
        if (await fmHealthy()) {
          setVia("fm");
          return "ok";
        }
        starting();
        if (await launchFm()) {
          setVia("fm");
          return "started";
        }
      }
      setVia("afm");
      if (!afmIsLocalHere()) {
        return "skip";
      }
      if ((await afmHealthy()) || (await afmAnswers())) {
        return "ok";
      }
      if (opensAfm() && (await afmApp())) {
        starting();
        if (await startAfm()) {
          return "started";
        }
      }
      return fm === "terms" ? "terms" : "stopped";
    })()
      .then((r) => {
        if (r === "ok" || r === "started") {
          afmOkAt = Date.now();
        }
        return r;
      })
      .finally(() => {
        afmStarting = null;
        afmLaunching = false;
        afmWaiters.clear();
      });
    return afmStarting;
  }

  async function* sseEvents(chunkIter) {
    let buf = "";
    for await (const c of chunkIter) {
      buf += c;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) {
          continue;
        }
        const d = line.slice(5).trim();
        if (!d || d === "[DONE]") {
          continue;
        }
        try {
          yield JSON.parse(d);
        } catch {}
      }
    }
  }

