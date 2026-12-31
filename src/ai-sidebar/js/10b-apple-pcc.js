  // ---------- Apple's Private Cloud Compute (Mac only, and off unless its setting is on) ----------
  // macOS 27's `fm serve` has a second model, "pcc": Apple's larger one, on Apple's servers. macOS only lets it be used from Terminal, so
  // that's where its server runs: in a window of its own, started when something is asked and closed 10 minutes after the last question
  // or when the browser quits.
  // The script Terminal runs is put in place by the user, once, with a line to paste (pccNote). Zia can't do that part: macOS doesn't
  // open scripts that a browser wrote, and that check is left alone. Zia only ever opens the script when it's word for word the one below.
  const PCC_PORT = 11437,
    PCC_ROOT = `http://127.0.0.1:${PCC_PORT}`;
  // It ends when fm does, when the browser is gone, when apple-pcc.on is taken away, or when nothing has been asked for 10 minutes (that
  // file is written again at every question). fm has to have the window as its output: without it, macOS refuses.
  const PCC_SCRIPT = String.raw`#!/bin/zsh -f
# Runs Apple's own "fm serve" so that Zia, in Zen, can use Apple's Private Cloud Compute model.
# Zia opens this when you ask that model something. It closes itself 10 minutes after your last question, or when Zen quits.
# To remove it, delete this file.
zmodload zsh/datetime zsh/stat
title="Zia: Apple Private Cloud Compute"
printf '\e]0;%s\a\e[2t' $title
on=$0:A:h/apple-pcc.on
read -r browser opened < $on
[[ $browser == <1-> ]] || exit 1
print "Zia is using Apple's Private Cloud Compute through this window. It closes by itself; closing it now stops the model."
/usr/bin/fm serve --host 127.0.0.1 --port 11437 &
server=$!
trap 'kill $server; exit' HUP INT TERM
while kill -0 $server && kill -0 $browser && zstat -A used +mtime $on && (( EPOCHSECONDS - used[1] < 600 )); do
  sleep 3
done 2>/dev/null
kill $server 2>/dev/null
wait $server 2>/dev/null
rm -f $on
# close this window, and Terminal too if it was only opened for this and has no other window
nohup /usr/bin/osascript - $TTY $title "$opened" >/dev/null 2>&1 <<'END' &!
on run {mine, title, opened}
  delay 1
  tell application "Terminal"
    set others to 0
    repeat with w in (get windows)
      try
        if tty of tab 1 of w is mine and name of w contains title then
          close w saving no
        else
          set others to others + 1
        end if
      end try
    end repeat
    if opened is "opened" and others is 0 then quit
  end tell
end run
END
exit 0
`;
  const usesPcc = () => HAS_APPLE && bool("pcc", false);
  const pccModel = () => ({
    id: "apple-pcc",
    name: "Apple Private Cloud Compute",
    model: "pcc",
    type: "openai",
    builtin: true,
    pcc: true,
    vision: true,
    base: PCC_ROOT + "/v1",
    key: "",
  });
  const pccDir = () => PathUtils.join(Services.dirsvc.get("Home", Ci.nsIFile).path, "Library", "Application Support", "Zia");
  const pccHelper = () => PathUtils.join(pccDir(), "apple-pcc.command");
  const pccOn = () => PathUtils.join(pccDir(), "apple-pcc.on");
  const pccHelperReady = () =>
    IOUtils.readUTF8(pccHelper()).then(
      (s) => s === PCC_SCRIPT,
      () => false
    );
  // The line to paste. The script waits in the profile folder; the line copies it to where Terminal can open it.
  async function pccSetupLine() {
    const from = PathUtils.join(PathUtils.profileDir, "zia-apple-pcc.txt");
    await IOUtils.writeUTF8(from, PCC_SCRIPT);
    const q = (s) => `'${s.replaceAll("'", `'\\''`)}'`;
    return `mkdir -p ${q(pccDir())} && cat ${q(from)} > ${q(pccHelper())} && chmod 700 ${q(pccHelper())}`;
  }
  // "ready", "limit" (today's use of it is up), "off" (nothing answers there) or, in its own words, why macOS won't have it
  async function pccHealth(ms = 2000) {
    try {
      const txt = await Promise.race([
        httpGet(PCC_ROOT + "/health"),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
      ]);
      const m = JSON.parse(txt).models?.find((x) => x.name === "pcc");
      if (!m) {
        return { state: "refused", why: "This Mac's version of Apple's fm tool doesn't have it." };
      }
      return m.quota?.limit_reached
        ? { state: "limit" }
        : m.available
          ? { state: "ready" }
          : { state: "refused", why: m.reason || "" };
    } catch {
      return { state: "off" };
    }
  }
  const stopPcc = () => IOUtils.remove(pccOn(), { ignoreAbsent: true }).catch(() => {});
  async function startPcc() {
    const running = (await runTool("/usr/bin/pgrep", ["-x", "Terminal"])).exitCode === 0;
    await IOUtils.writeUTF8(pccOn(), `${Services.appinfo.processID} ${running ? "" : "opened"}\n`);
    // -g: not to the front. -j: hidden, and only when Terminal is being opened for this, so nobody's own windows are
    const how = running ? ["-g"] : ["-g", "-j"];
    if ((await runTool("/usr/bin/open", [...how, "-a", "Terminal", pccHelper()], 15000)).exitCode !== 0) {
      await stopPcc();
      return { state: "off" };
    }
    let h = { state: "off" };
    for (let waited = 0; waited < 20000 && h.state === "off"; waited += 400) {
      await new Promise((r) => setTimeout(r, 400));
      h = await pccHealth(1500);
    }
    return h.state === "ready" ? { state: "started" } : h;
  }
  // Has it ready before it's asked something. "ok", "started", "helper" (the line hasn't been pasted yet), "terms" (Apple's terms aren't
  // accepted), "none" (needs macOS 27), "limit", "refused" (with why) or "off" (it didn't start)
  let pccStarting = null;
  async function ensurePcc(onStarting) {
    const h = await pccHealth();
    if (h.state === "ready") {
      // counts as used, so it stays for another 10 minutes (left alone if the server isn't the one started here)
      if (await IOUtils.exists(pccOn())) {
        await IOUtils.writeUTF8(pccOn(), `${Services.appinfo.processID}\n`);
      }
      return { state: "ok" };
    }
    if (h.state !== "off") {
      return h;
    }
    const fm = await fmState(true);
    if (fm !== "ready") {
      return { state: fm };
    }
    if (!(await pccHelperReady())) {
      return { state: "helper" };
    }
    onStarting?.();
    pccStarting ||= startPcc()
      .catch((e) => {
        console.warn("[Zia] AI sidebar: couldn't start Private Cloud Compute", e);
        return { state: "off" };
      })
      .finally(() => {
        pccStarting = null;
      });
    return pccStarting;
  }
  const pccError = ({ state, why }) =>
    ({
      helper: "it isn't set up yet; ask it something in the AI sidebar to see how",
      terms: "Apple's terms aren't accepted yet; ask it something in the AI sidebar to see how",
      none: "it needs macOS 27",
      limit: "you've reached Apple's limit for it. Try again later, or use another model",
      refused: `macOS won't let it be used here. ${why || ""}`.trim(),
      off: "its server didn't start in Terminal",
    })[state];
