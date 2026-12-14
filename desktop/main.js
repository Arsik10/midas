// Midas for Windows, Mac and Linux: the web app in a window that stays by the clock when you close it.
const { app, BrowserWindow, Menu, Notification, Tray, globalShortcut, ipcMain, nativeImage, net, protocol, session, shell } = require("electron");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { chmodSync, copyFileSync, createWriteStream, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const PAGE = path.join(__dirname, "app"), HOME = "midas://app/index.html", MAC = process.platform === "darwin";
const smoke = (process.argv.find((a) => a.startsWith("--smoke=")) || "").slice(8); // Build check: see smoke() below.
const TEXT = {
  en: { open: "Open Midas", add: "New task…", brief: "What’s my day?", focus: "Focus, 25 min", quit: "Quit" },
  ru: { open: "Открыть Мидаса", add: "Новое дело…", brief: "Что у меня сегодня?", focus: "Фокус, 25 мин", quit: "Выйти" },
};
const BAR = 37; // One less than the strip in app.css, so the two never overlap the page.
let win, tray, quitting = false, lang = "en";

protocol.registerSchemesAsPrivileged([{ scheme: "midas", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (smoke) app.setPath("userData", mkdtempSync(path.join(app.getPath("temp"), "midas-")));
if (process.platform === "linux") app.commandLine.appendSwitch("enable-speech-dispatcher");
if (process.platform === "win32") app.setAppUserModelId(app.getName() === "Midas Sweat" ? "app.midas.sweat" : "app.midas");

function show(command) {
  if (!win) return;
  win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
  if (command) win.webContents.send("command", command);
}
function menu() {
  const t = TEXT[lang];
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: t.open, click: () => show() },
    { label: t.add, click: () => show("new") },
    { label: t.brief, click: () => show("brief") },
    { label: t.focus, click: () => show("focus") },
    { type: "separator" },
    { label: t.quit, click: () => app.quit() },
  ]));
}
const login = () => (process.platform === "linux" ? false : app.getLoginItemSettings({ args: ["--hidden"] }).openAtLogin);

function start() {
  protocol.handle("midas", (request) => {
    const file = path.normalize(path.join(PAGE, decodeURIComponent(new URL(request.url).pathname)));
    return file.startsWith(PAGE + path.sep) ? net.fetch(pathToFileURL(file).toString()) : new Response("", { status: 404 });
  });
  // The page needs no camera, location or the like. Copying your data is the one thing it may ask for.
  session.defaultSession.setPermissionRequestHandler((_, name, done) => done(name === "clipboard-sanitized-write"));

  const hidden = process.argv.includes("--hidden") || (MAC && app.getLoginItemSettings().wasOpenedAtLogin);
  win = new BrowserWindow({
    width: 1160, height: 780, minWidth: 380, minHeight: 560, show: !hidden && !smoke, title: app.getName(), backgroundColor: "#17171a", autoHideMenuBar: true,
    // No frame and no name at the top. The system still draws its own three buttons, in the colours of the theme (see "bars").
    titleBarStyle: MAC ? "hiddenInset" : "hidden", titleBarOverlay: MAC ? undefined : { color: "#17171a", symbolColor: "#f3f3f1", height: BAR },
    icon: path.join(PAGE, "icon.png"),
    // No throttling: reminders have to fire while the window is hidden.
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" },
  });
  if (!MAC) win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("page-title-updated", (e) => e.preventDefault());
  win.on("close", (e) => {
    if (quitting || smoke) return;
    e.preventDefault();
    win.hide();
  });
  // The page never learns by itself that it's hidden, because it isn't slowed down then.
  const tell = () => win.webContents.send("command", win.isVisible() ? "shown" : "hidden");
  win.on("show", tell);
  win.on("hide", tell);
  win.webContents.on("did-finish-load", tell);
  win.loadURL(HOME);
  if (smoke) return void win.webContents.once("did-finish-load", check);

  try {
    tray = new Tray(nativeImage.createFromPath(path.join(PAGE, "tray.png")).resize({ width: MAC ? 18 : 32, height: MAC ? 18 : 32 }));
    tray.setToolTip(app.getName());
    tray.on("click", () => !MAC && show());
    menu();
  } catch {
    tray = null; // Some Linux desktops have no tray. Opening Midas again brings the window back.
  }
  globalShortcut.register("CommandOrControl+Shift+Space", () => show("chat"));
}

const colour = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#17171a");
ipcMain.on("bars", (_, page, ink) => {
  if (MAC) return;
  win?.setTitleBarOverlay({ color: colour(page), symbolColor: colour(ink), height: BAR });
  win?.setBackgroundColor(colour(page));
});
/* ---------- updates ---------- */
// The newest release on GitHub, and this edition's file in it. Nothing but that address is ever downloaded or run.
const REPO = "Arsik10/midas", KIND = { win32: "Windows.exe", darwin: "Mac.dmg", linux: "Linux.AppImage" }[process.platform];
async function latest() {
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: "application/vnd.github+json" }, cache: "no-store" });
  if (!res.ok) throw new Error("GitHub " + res.status);
  const { tag_name, assets } = await res.json(), version = String(tag_name).replace(/^v/, "");
  const file = assets.find((a) => a.name === (app.getName() === "Midas Sweat" ? "Midas-Sweat-" : "Midas-") + KIND);
  if (!/^\d+\.\d+\.\d+$/.test(version) || !file?.browser_download_url.startsWith(`https://github.com/${REPO}/releases/download/`) || !/^sha256:[0-9a-f]{64}$/.test(file.digest)) throw new Error("no file for this system");
  return { version, url: file.browser_download_url, name: file.name, size: file.size, sum: file.digest.slice(7) };
}
let updating = false;
async function update() {
  if (updating) throw new Error("already downloading");
  updating = true;
  try {
    const { url, name, size, sum } = await latest(), file = path.join(mkdtempSync(path.join(app.getPath("temp"), "midas-update-")), name);
    const res = await net.fetch(url);
    if (!res.ok) throw new Error("GitHub " + res.status);
    const out = createWriteStream(file), hash = createHash("sha256");
    let done = 0, shown = -1;
    for await (const part of res.body) {
      hash.update(part);
      if (!out.write(part)) await new Promise((r) => out.once("drain", r));
      done += part.length;
      const percent = Math.min(100, Math.floor((done / size) * 100));
      if (percent !== shown) win?.webContents.send("update", (shown = percent));
    }
    await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
    if (hash.digest("hex") !== sum) {
      rmSync(file, { force: true });
      throw new Error("the file arrived damaged");
    }
    if (process.platform === "win32") {
      // The installer waits for Midas to close, replaces it and opens it again.
      spawn(file, ["/S", "--updated", "--force-run"], { detached: true, stdio: "ignore" }).unref();
      setTimeout(() => app.quit(), 700);
      return "run";
    }
    if (process.platform === "linux" && process.env.APPIMAGE) {
      const next = process.env.APPIMAGE + ".new";
      copyFileSync(file, next);
      chmodSync(next, 0o755);
      renameSync(next, process.env.APPIMAGE);
      app.relaunch({ execPath: process.env.APPIMAGE, args: [] });
      setTimeout(() => app.quit(), 700);
      return "run";
    }
    await shell.openPath(file);
    return "open";
  } finally {
    updating = false;
  }
}
ipcMain.handle("update:check", async () => (await latest()).version);
ipcMain.handle("update:install", update);

ipcMain.on("hide", () => win?.hide());
ipcMain.on("quit", () => app.quit());
ipcMain.on("notify", (_, { title, body }) => {
  const n = new Notification({ title: String(title).slice(0, 80), body: String(body).slice(0, 300), icon: MAC ? undefined : path.join(PAGE, "icon.png") });
  n.on("click", () => show());
  n.show();
});
/* Speech with the voices the system already has, as a WAV the page can add its effects to. Works offline.
   Windows goes through speak.ps1, a Mac through "say", Linux through espeak-ng if it's installed. Answers null when there is no voice. */
const run = (file, args, input = "") =>
  new Promise((resolve) => {
    let out = "";
    const p = spawn(file, args, { windowsHide: true, stdio: ["pipe", "pipe", "ignore"], timeout: 25000 });
    p.on("error", () => resolve(null));
    p.on("close", (code) => resolve(code === 0 ? out.trim() : null));
    p.stdout.on("data", (d) => (out += d));
    p.stdin.on("error", () => {});
    p.stdin.end(input);
  });
const between = (n, low, high) => Math.min(high, Math.max(low, Number(n) || 1));
async function speech({ text, lang, male, pitch, rate }) {
  text = String(text).slice(0, 2000);
  lang = ["ru-RU", "en-GB", "en-US"].includes(lang) ? lang : "en-US";
  pitch = between(pitch, 0.5, 1.5);
  rate = between(rate, 0.5, 2);
  const dir = mkdtempSync(path.join(app.getPath("temp"), "midas-voice-")), file = path.join(dir, "voice.wav");
  try {
    let man = null;
    if (process.platform === "win32") {
      const ps = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
      const got = await run(ps, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(process.resourcesPath, "speak.ps1"), "-Out", file, "-Lang", lang, "-Gender", male ? "Male" : "Female", "-Rate", rate.toFixed(2), "-Pitch", pitch.toFixed(2)], text);
      if (got) man = got.startsWith("Male");
    } else if (MAC) {
      const all = ((await run("/usr/bin/say", ["-v", "?"])) || "").split("\n").map((l) => /^(.+?)\s+([a-z]{2})_([A-Z]{2})\s+#/.exec(l)).filter(Boolean).map((m) => ({ name: m[1], lang: m[2] + "-" + m[3] }));
      const MEN = /^(Daniel|Yuri|Alex|Evan|Tom|Nathan|Aaron|Oliver|Reed|Rocko|Eddy|Fred|Arthur)\b/, WOMEN = /^(Samantha|Milena|Katya|Karen|Moira|Tessa|Kate|Serena|Ava|Allison|Susan|Flo|Sandy|Shelley)\b/, NICE = /^(Daniel|Yuri|Alex|Evan|Samantha|Milena|Ava)\b/;
      const score = (v) => ((male ? MEN : WOMEN).test(v.name) ? 8 : 0) + (v.lang === lang ? 3 : 0) + (NICE.test(v.name) ? 2 : 0);
      const v = all.filter((x) => x.lang.slice(0, 2) === lang.slice(0, 2)).sort((a, b) => score(b) - score(a))[0];
      if (v && (await run("/usr/bin/say", ["-v", v.name, "-r", String(Math.round(178 * rate)), "-o", file, "--file-format=WAVE", "--data-format=LEI16@22050", "-f", "-"], text)) !== null) man = MEN.test(v.name);
    } else {
      const name = (lang === "ru-RU" ? "ru" : lang.toLowerCase()) + (male ? "" : "+f3");
      if ((await run("espeak-ng", ["-v", name, "-s", String(Math.round(165 * rate)), "-p", String(Math.round(45 * pitch)), "-w", file, "--stdin"], text)) !== null) man = !!male;
    }
    return man === null ? null : { wav: new Uint8Array(readFileSync(file)), male: man };
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
ipcMain.handle("speak", (_, what) => speech(what || {}));
ipcMain.on("lang", (_, l) => {
  lang = l === "ru" ? "ru" : "en";
  menu();
});
ipcMain.handle("login:get", login);
ipcMain.handle("login:set", (_, on) => {
  app.setLoginItemSettings({ openAtLogin: !!on, args: ["--hidden"] });
  return login();
});

if (!smoke && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => show());
  app.on("activate", () => show());
  app.on("before-quit", () => (quitting = true));
  app.on("will-quit", () => globalShortcut.unregisterAll());
  app.on("window-all-closed", () => {});
  app.whenReady().then(start);
}

/* Run by the build on every system: `Midas --smoke=result.json` opens the finished app hidden, sends it one message,
   and writes down what happened. Uses a throwaway data folder. */
async function check() {
  const result = { name: app.getName(), version: app.getVersion(), platform: process.platform, arch: process.arch, tray: nativeImage.createFromPath(path.join(PAGE, "tray.png")).getSize().width };
  try {
    Object.assign(result, await win.webContents.executeJavaScript(`new Promise(r => setTimeout(() => {
      const f = document.querySelector('#v-today [data-composer]'), a = f.querySelector('textarea');
      a.value = 'call the bank tomorrow at 10'; f.requestSubmit();
      setTimeout(async () => r({ bridge: !!window.MidasDesktop, frameless: document.documentElement.classList.contains('desk') && outerHeight - innerHeight < 20, exit: !!document.querySelector('[data-exit]'), updates: await window.MidasDesktop.checkUpdate().catch(e => 'failed: ' + e.message), skin: document.documentElement.dataset.skin, ai: !!window.MidasDirect, reply: document.querySelector('#msgs .assistant')?.textContent || '', saved: (localStorage.getItem('atlas.items') || '').includes('"time":"10:00"') }), 800);
    }, 1500))`));
    // The same call the page makes, for both languages. A build machine may have no Russian voice, so that one is only reported.
    result.voice = {};
    for (const [lang, text] of [["en-GB", "Good evening. You have things to do."], ["ru-RU", "Добрый вечер. Дела сами себя не сделают."]])
      result.voice[lang] = await win.webContents.executeJavaScript(`(async () => {
        const r = await MidasDesktop.speak({ text: ${JSON.stringify(text)}, lang: "${lang}", male: true, pitch: 0.9, rate: 1 });
        if (!r) return null;
        const c = new AudioContext(), b = await c.decodeAudioData(r.wav.slice().buffer);
        return { seconds: +b.duration.toFixed(2), male: r.male, sound: Math.max(...b.getChannelData(0).slice(0, b.sampleRate * 2)) > 0.02, state: c.state };
      })()`);
    const spoke = result.voice["en-GB"];
    result.ok = (process.platform === "linux" || (spoke && spoke.seconds > 1 && spoke.sound)) && result.bridge && result.frameless && result.exit && /^(\d+\.\d+\.\d+$|failed: .*GitHub (403|429))/.test(result.updates) /* GitHub limits its own build machines */ && result.saved && result.reply.length > 5 && result.tray === 64 && result.ai === (result.name === "Midas Sweat");
  } catch (e) {
    result.error = String(e);
  }
  writeFileSync(smoke, JSON.stringify(result, null, 1));
  app.exit(result.ok ? 0 : 1);
}
