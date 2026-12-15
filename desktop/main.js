// Midas for Windows, Mac and Linux: the web app in a window that stays by the clock when you close it.
const { app, BrowserWindow, Menu, Notification, Tray, globalShortcut, ipcMain, nativeImage, net, protocol, safeStorage, session, shell, systemPreferences, utilityProcess } = require("electron");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { chmodSync, copyFileSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const PAGE = path.join(__dirname, "app"), HOME = "midas://app/index.html", MAC = process.platform === "darwin";
const smoke = (process.argv.find((a) => a.startsWith("--smoke=")) || "").slice(8); // Build check: see smoke() below.
const TEXT = {
  en: { open: "Open Midas", add: "New task…", brief: "What’s my day?", focus: "Focus, 25 min", quit: "Quit" },
  ru: { open: "Открыть Мидаса", add: "Новое дело…", brief: "Что у меня сегодня?", focus: "Фокус, 25 мин", quit: "Выйти" },
};
const BAR = 37; // One less than the strip in app.css, so the two never overlap the page.
let win, tray, quitting = false, lang = "en", mood = "idle", wake = () => {};
// The moving logo for the icon by the clock: one wide picture with all its moments side by side. Each is made a picture of its own.
function frames(shown) {
  const size = 32, all = nativeImage.createFromPath(path.join(PAGE, "move.png")), { width } = all.getSize();
  return Array.from({ length: width / size }, (_, i) => nativeImage.createFromBuffer(all.crop({ x: i * size, y: 0, width: size, height: size }).resize({ width: shown, height: shown }).toPNG()));
}
// Windows keeps showing an old logo from its own memory, in the Start menu and on the desktop. A new file name makes it look again.
const LOGO = path.join(process.resourcesPath, "logo-2.ico");
function freshShortcuts() {
  if (process.platform !== "win32" || smoke || !existsSync(LOGO)) return;
  const roots = [path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs"), app.getPath("desktop"), path.join(app.getPath("appData"), "Microsoft", "Internet Explorer", "Quick Launch", "User Pinned", "TaskBar")];
  for (const root of roots) {
    const file = path.join(root, app.getName() + ".lnk");
    try {
      const link = existsSync(file) && shell.readShortcutLink(file);
      if (link && link.target.toLowerCase() === process.execPath.toLowerCase() && link.icon.toLowerCase() !== LOGO.toLowerCase()) shell.writeShortcutLink(file, "update", { ...link, icon: LOGO, iconIndex: 0 });
    } catch {
      // A shortcut that can't be changed keeps its old picture.
    }
  }
}

protocol.registerSchemesAsPrivileged([{ scheme: "midas", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const pretendMic = process.argv.includes("--smoke-mic"); // The second part of the build check: see check().
if (smoke) app.setPath("userData", smoke.replace(/[^\\/]*$/, "smoke-data"));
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

async function start() {
  await rebuildStorage();
  protocol.handle("midas", (request) => {
    const file = path.normalize(path.join(PAGE, decodeURIComponent(new URL(request.url).pathname)));
    return file.startsWith(PAGE + path.sep) ? net.fetch(pathToFileURL(file).toString()) : new Response("", { status: 404 });
  });
  // The page may copy your data and use the microphone, and nothing else: no camera, location or the like.
  session.defaultSession.setPermissionRequestHandler((_, name, done, { mediaTypes }) => done(name === "clipboard-sanitized-write" || (name === "media" && mediaTypes?.length === 1 && mediaTypes[0] === "audio")));

  const hidden = process.argv.includes("--hidden") || (MAC && app.getLoginItemSettings().wasOpenedAtLogin);
  win = new BrowserWindow({
    width: 1160, height: 780, minWidth: 380, minHeight: 560, show: !hidden && !smoke, title: app.getName(), backgroundColor: "#17171a", autoHideMenuBar: true,
    // No frame and no name at the top. The system still draws its own three buttons, in the colours of the theme (see "bars").
    titleBarStyle: MAC ? "hiddenInset" : "hidden", titleBarOverlay: MAC ? undefined : { color: "#17171a", symbolColor: "#f3f3f1", height: BAR },
    icon: path.join(PAGE, process.platform === "win32" ? "logo.ico" : "icon.png"),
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
  if (smoke) return void win.webContents.once("did-finish-load", pretendMic ? checkMic : check);

  freshShortcuts();
  const small = frames(MAC ? 18 : 32);
  try {
    tray = new Tray(small[0]);
    tray.setToolTip(app.getName());
    tray.on("click", () => !MAC && show());
    menu();
  } catch {
    tray = null; // Some Linux desktops have no tray. Opening Midas again brings the window back.
  }
  // The icon by the clock is the living sphere: slow while nothing happens, quick while Midas listens, thinks or talks.
  // Only that one moves. On the taskbar Windows can't keep up with a changing icon and shows pieces of it.
  let frame = 0;
  const move = () => {
    frame = (frame + 1) % small.length;
    tray?.setImage(small[frame]);
    clock = setTimeout(move, mood === "idle" ? 420 : 90);
  };
  let clock = setTimeout(move, 1000);
  wake = () => {
    clearTimeout(clock);
    move();
  };
  globalShortcut.register("CommandOrControl+Shift+Space", () => show("chat"));
}

const colour = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#17171a");
ipcMain.on("bars", (_, page, ink) => {
  if (MAC) return;
  win?.setTitleBarOverlay({ color: colour(page), symbolColor: colour(ink), height: BAR });
  win?.setBackgroundColor(colour(page));
});
/* ---------- API keys ---------- */
// Locked with the system's own encryption: DPAPI on Windows, the keychain on a Mac, the keyring on Linux. Only this user on this
// computer can open them; a copy of keys.bin is useless anywhere else.
const KEYNAMES = ["key", "key.openai", "key.gemini", "key.elevenlabs"], keyFile = () => path.join(app.getPath("userData"), "keys.bin");
// On Linux without a keyring Electron falls back to a fixed password, which protects nothing. Then the page keeps its old way.
const canLock = () => safeStorage.isEncryptionAvailable() && (process.platform !== "linux" || !["basic_text", "unknown"].includes(safeStorage.getSelectedStorageBackend()));
function readKeys() {
  let saved;
  try {
    saved = JSON.parse(readFileSync(keyFile(), "utf8"));
  } catch {
    return {};
  }
  const keys = {};
  for (const name of KEYNAMES)
    if (typeof saved[name] === "string")
      try {
        keys[name] = safeStorage.decryptString(Buffer.from(saved[name], "base64"));
      } catch {
        // Locked by another computer or account: it can't be opened here.
      }
  return keys;
}
function writeKeys(keys) {
  const saved = {}, file = keyFile();
  for (const name of KEYNAMES) if (keys[name]) saved[name] = safeStorage.encryptString(keys[name]).toString("base64");
  writeFileSync(file + ".new", JSON.stringify(saved));
  renameSync(file + ".new", file);
}
ipcMain.handle("keys:get", () => (canLock() ? readKeys() : null));

/* Older versions kept keys in the page's storage. Taking them out there leaves their text in Chromium's database files, maybe for
   months. So when a locked key's text is still found there, the page hands over everything else it keeps (storage-copy.json),
   Midas restarts, deletes the old database before anything opens it, and the preload puts everything back. */
const STORE = () => path.join(app.getPath("userData"), "Local Storage"), COPY = () => path.join(app.getPath("userData"), "storage-copy.json");
const TRIES = () => path.join(app.getPath("userData"), "storage-scrubs");
let restore = null, restoredNow = false;
function keysOnDisk() {
  const keys = Object.values(readKeys()).filter((k) => k.length > 8);
  const look = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (look(file)) return true;
        continue;
      }
      let b;
      try {
        b = readFileSync(file);
      } catch {
        continue;
      }
      const text = [b.toString("latin1"), b.toString("utf16le"), b.subarray(1).toString("utf16le")];
      if (keys.some((k) => text.some((t) => t.includes(k)))) return true;
    }
    return false;
  };
  try {
    return keys.length > 0 && look(STORE());
  } catch {
    return false;
  }
}
// Before the window opens: if a copy is waiting, the old database goes. Nothing has opened it yet in this run.
async function rebuildStorage() {
  if (!existsSync(COPY())) return;
  try {
    restore = readFileSync(COPY(), "utf8");
    JSON.parse(restore);
  } catch {
    restore = null;
    return;
  }
  for (let i = 0; i < 10; i++)
    try {
      rmSync(STORE(), { recursive: true, force: true });
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 300)); // The previous run may still be letting go of it.
    }
  restoredNow = true;
}
ipcMain.on("storage:restore", (e) => (e.returnValue = restore));
ipcMain.handle("keys:leftover", () => {
  let tries = 0;
  try {
    tries = +readFileSync(TRIES(), "utf8") || 0;
  } catch {}
  return canLock() && !restoredNow && !existsSync(COPY()) && tries < 3 && keysOnDisk();
});
ipcMain.handle("keys:scrub", (_, data) => {
  const all = JSON.parse(data);
  if (typeof all !== "object" || !all || Object.values(all).some((v) => typeof v !== "string")) throw new Error("not page storage");
  if (Object.keys(all).some((k) => /^atlas\.key/.test(k))) throw new Error("keys are still in it");
  let tries = 0;
  try {
    tries = +readFileSync(TRIES(), "utf8") || 0;
  } catch {}
  writeFileSync(TRIES(), String(tries + 1));
  writeFileSync(COPY() + ".new", data);
  renameSync(COPY() + ".new", COPY());
  app.relaunch();
  quitting = true;
  app.quit();
});
// The page has everything back: the copy goes, and with it the old text if the rebuild worked.
ipcMain.handle("storage:settled", () => {
  if (!restoredNow) return;
  rmSync(COPY(), { force: true });
  if (!keysOnDisk()) rmSync(TRIES(), { force: true });
});
ipcMain.handle("keys:set", (_, name, value) => {
  if (!canLock()) throw new Error("this computer has no lock for keys");
  if (!KEYNAMES.includes(name) || typeof value !== "string" || value.length > 500) throw new Error("not a key");
  const keys = readKeys();
  if (value) keys[name] = value;
  else delete keys[name];
  writeKeys(keys);
});

/* ---------- own voice and ears ---------- */
// models.json lists the files of the two models with their checksums. They're downloaded once, when the person asks, and kept with the app's data.
const MODELS = require("./models.json"), KINDS = ["voices", "ears"];
const store = (kind) => path.join(app.getPath("userData"), "models", kind);
const canRun = existsSync(path.join(__dirname, "node_modules", "onnxruntime-node", "bin", "napi-v6", process.platform, process.arch, "onnxruntime_binding.node"));
const have = (kind) => MODELS[kind].every((f) => existsSync(path.join(store(kind), f.name)) && statSync(path.join(store(kind), f.name)).size === f.size);
const weight = (kind) => MODELS[kind].reduce((n, f) => n + f.size, 0);
let loading = false;
async function getModel(kind) {
  if (!canRun || !KINDS.includes(kind)) throw new Error("not on this computer");
  if (loading) throw new Error("already downloading");
  loading = true;
  try {
    const dir = store(kind), all = weight(kind);
    let before = 0, shown = -1;
    mkdirSync(dir, { recursive: true });
    for (const f of MODELS[kind]) {
      const file = path.join(dir, f.name);
      if (!(existsSync(file) && statSync(file).size === f.size)) {
        const sum = await download(MODELS.from + f.name, file + ".part", (n) => {
          const percent = Math.min(99, Math.floor(((before + n) / all) * 100));
          if (percent !== shown) win?.webContents.send("model", (shown = percent));
        });
        if (sum !== f.sha256) {
          rmSync(file + ".part", { force: true });
          throw new Error("the file arrived damaged");
        }
        renameSync(file + ".part", file);
      }
      before += f.size;
    }
  } finally {
    loading = false;
  }
}
/* Each model runs in a process of its own (engine.js), started when needed and stopped after three quiet minutes to give the memory back. */
const engines = {};
function engine(kind, job) {
  const e = (engines[kind] ||= (() => {
    const it = { process: utilityProcess.fork(path.join(__dirname, "engine.js"), [], { serviceName: kind === "ears" ? "Midas hearing" : "Midas voice" }), waiting: new Map(), count: 0 };
    it.process.on("message", ({ id, result, error }) => {
      const w = it.waiting.get(id);
      it.waiting.delete(id);
      if (!it.waiting.size) it.rest = setTimeout(() => it.process.kill(), 180000);
      if (w) error ? w.reject(new Error(error)) : w.resolve(result);
    });
    it.process.on("exit", () => {
      if (engines[kind] === it) delete engines[kind];
      for (const w of it.waiting.values()) w.reject(new Error("the voice process stopped"));
    });
    return it;
  })());
  clearTimeout(e.rest);
  return new Promise((resolve, reject) => {
    e.waiting.set(++e.count, { resolve, reject });
    e.process.postMessage({ id: e.count, dir: store(kind), ...job });
  });
}
ipcMain.handle("models", () => ({ can: canRun, voices: canRun && have("voices"), ears: canRun && have("ears"), size: { voices: weight("voices"), ears: weight("ears") } }));
ipcMain.handle("models:get", (_, kind) => getModel(kind));
ipcMain.handle("models:drop", async (_, kind) => {
  if (!KINDS.includes(kind)) return;
  const e = engines[kind];
  if (e) await new Promise((r) => (e.process.once("exit", r), e.process.kill()));
  rmSync(store(kind), { recursive: true, force: true });
});
ipcMain.handle("engine", (_, { job, text, lang, voice, speed, sound }) => {
  if (job === "hear" && sound instanceof Float32Array && sound.length < 16000 * 60) return engine("ears", { job, sound });
  if (job === "say") return engine("voices", { job, text: String(text).slice(0, 600), lang: lang === "ru" ? "ru" : "en", voice: /^[MF][1-5]$/.test(voice) ? voice : "M1", speed: between(speed, 0.6, 1.6), steps: 6 });
  if (job === "warm-ears") return engine("ears", { job });
  throw new Error("unknown job");
});
ipcMain.handle("mic", () => (MAC && !smoke ? systemPreferences.askForMediaAccess("microphone") : true));

// Saves a file from the internet and returns its checksum.
async function download(url, file, progress) {
  const res = await net.fetch(url);
  if (!res.ok) throw new Error("GitHub " + res.status);
  const out = createWriteStream(file), hash = createHash("sha256");
  let done = 0;
  for await (const part of res.body) {
    hash.update(part);
    if (!out.write(part)) await new Promise((r) => out.once("drain", r));
    progress((done += part.length));
  }
  await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
  return hash.digest("hex");
}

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
    let shown = -1;
    const got = await download(url, file, (n) => {
      const percent = Math.min(100, Math.floor((n / size) * 100));
      if (percent !== shown) win?.webContents.send("update", (shown = percent));
    });
    if (got !== sum) {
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

ipcMain.on("mood", (_, name) => {
  const was = mood;
  mood = ["listen", "think", "speak"].includes(name) ? name : "idle";
  if (was === "idle" && mood !== "idle") wake();
});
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

function wavFile(sound, rate, before, after) {
  const lead = Math.round(rate * before), n = lead + sound.length + Math.round(rate * after), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  sound.forEach((x, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32000), 44 + (lead + i) * 2));
  return b;
}
/* The second part, with --smoke-mic and a sound file in place of the microphone: press the microphone, and a spoken reminder must end up saved. */
async function checkMic() {
  const result = { name: app.getName(), platform: process.platform };
  try {
    Object.assign(result, await win.webContents.executeJavaScript(`new Promise(async (r) => {
      const wait = (ms) => new Promise((f) => setTimeout(f, ms)), seen = [], box = document.querySelector('#v-today textarea'), t = Date.now();
      await wait(2000);
      const old = document.querySelectorAll('#msgs .user').length;
      document.querySelector('#v-today [data-mic]').click();
      while (Date.now() - t < 60000) {
        if (box.value && seen[seen.length - 1] !== box.value) seen.push(box.value);
        const said = [...document.querySelectorAll('#msgs .user')].slice(old).pop();
        if (said) { await wait(500); return r({ heard: said.textContent, reply: [...document.querySelectorAll('#msgs .assistant')].pop()?.textContent, whileTalking: seen.slice(0, 4), seconds: Math.round((Date.now() - t) / 1000), saved: /T18:30/.test(localStorage.getItem('atlas.items') || '') }); }
        await wait(50);
      }
      r({ heard: '', notes: document.querySelector('#notes').innerText, ask: document.querySelector('#ask').innerText });
    })`));
    result.ok = !!result.saved;
  } catch (e) {
    result.error = String(e);
  }
  writeFileSync(smoke, JSON.stringify(result, null, 1));
  app.exit(result.ok ? 0 : 1);
}

/* Run by the build on every system: `Midas --smoke=result.json` opens the finished app hidden, sends it one message,
   and writes down what happened. Uses a throwaway data folder. */
async function check() {
  const result = { name: app.getName(), version: app.getVersion(), platform: process.platform, arch: process.arch, logo: frames(32).filter((f) => f.getSize().width === 32).length };
  try {
    Object.assign(result, await win.webContents.executeJavaScript(`new Promise(r => setTimeout(() => {
      const f = document.querySelector('#v-today [data-composer]'), a = f.querySelector('textarea');
      a.value = 'call the bank tomorrow at 10'; f.requestSubmit();
      setTimeout(async () => r({ bridge: !!window.MidasDesktop, frameless: document.documentElement.classList.contains('desk') && outerHeight - innerHeight < 20, exit: !!document.querySelector('[data-exit]'), updates: await window.MidasDesktop.checkUpdate().catch(e => 'failed: ' + e.message), skin: document.documentElement.dataset.skin, ai: !!window.MidasDirect, reply: document.querySelector('#msgs .assistant')?.textContent || '', saved: (localStorage.getItem('atlas.items') || '').includes('"time":"10:00"') }), 800);
    }, 1500))`));
    // Keys: one goes into the lock through the page's own bridge, must not be readable on disk, comes back, and is removed.
    const fake = "test-not-a-real-key-" + Date.now();
    result.keys = { locked: canLock(), backend: process.platform === "linux" ? safeStorage.getSelectedStorageBackend() : "system" };
    if (result.keys.locked) {
      await win.webContents.executeJavaScript(`MidasDesktop.keys.set("key.gemini", "${fake}")`);
      result.keys.plainOnDisk = readFileSync(keyFile(), "utf8").includes(fake);
      result.keys.back = (await win.webContents.executeJavaScript("MidasDesktop.keys.get()"))["key.gemini"] === fake;
      await win.webContents.executeJavaScript(`MidasDesktop.keys.set("key.gemini", "")`);
      result.keys.gone = !(await win.webContents.executeJavaScript("MidasDesktop.keys.get()"))["key.gemini"];
    }
    const keysOk = result.keys.locked ? result.keys.back && result.keys.gone && !result.keys.plainOnDisk : process.platform === "linux";
    // The same call the page makes, for both languages. A build machine may have no Russian voice, so that one is only reported.
    result.voice = {};
    for (const [lang, text] of [["en-GB", "Good evening. You have things to do."], ["ru-RU", "Добрый вечер. Дела сами себя не сделают."]])
      result.voice[lang] = await win.webContents.executeJavaScript(`(async () => {
        const r = await MidasDesktop.speak({ text: ${JSON.stringify(text)}, lang: "${lang}", male: true, pitch: 0.9, rate: 1 });
        if (!r) return null;
        const c = new AudioContext(), b = await c.decodeAudioData(r.wav.slice().buffer);
        return { seconds: +b.duration.toFixed(2), male: r.male, sound: Math.max(...b.getChannelData(0).slice(0, b.sampleRate * 2)) > 0.02, state: c.state };
      })()`);
    // The app's own voice and ears: download both, say a sentence, and let the ears write it down.
    if (canRun) {
      const t = Date.now();
      await getModel("ears");
      await getModel("voices");
      result.download = Math.round((Date.now() - t) / 1000) + " s";
      result.heard = {};
      for (const [lang, text, want] of [["ru", "Напомни завтра в восемнадцать тридцать купить билеты.", "купить билеты"], ["en", "Remind me tomorrow to call the dentist.", "call the dentist"]])
        result.heard[lang] = await win.webContents.executeJavaScript(`(async () => {
          const s = await MidasDesktop.engine({ job: "say", text: ${JSON.stringify(text)}, lang: "${lang}", voice: "M2", speed: 1 });
          const seconds = s.sound.length / s.rate, c = new OfflineAudioContext(1, Math.ceil(seconds * 16000), 16000), b = c.createBuffer(1, s.sound.length, s.rate);
          b.copyToChannel(s.sound, 0);
          const q = c.createBufferSource(); q.buffer = b; q.connect(c.destination); q.start();
          const h = await MidasDesktop.engine({ job: "hear", sound: (await c.startRendering()).getChannelData(0) });
          return { text: h.text, good: h.text.includes(${JSON.stringify(want)}), spoke: (seconds / (s.ms / 1000)).toFixed(1) + "x real time", heard: h.ms + " ms" };
        })()`);
      result.own = result.heard.ru.good && result.heard.en.good;
      // For the second part: the same sentence as a sound file, with quiet around it.
      const said = await engine("voices", { job: "say", text: "Напомни завтра в восемнадцать тридцать купить билеты.", lang: "ru", voice: "M2", speed: 1, steps: 6 });
      writeFileSync(smoke.replace(/[^\\/]*$/, "speech.wav"), wavFile(said.sound, said.rate, 1.5, 12));
    } else result.own = process.platform === "darwin"; // Macs with Intel chips use the system's voice.
    const spoke = result.voice["en-GB"];
    result.ok = (process.platform === "linux" || (spoke && spoke.seconds > 1 && spoke.sound)) && result.bridge && result.frameless && result.exit && /^(\d+\.\d+\.\d+$|failed: .*GitHub (403|429))/.test(result.updates) /* GitHub limits its own build machines */ && result.saved && result.reply.length > 5 && result.logo === 24 && result.own && keysOk && result.ai === (result.name === "Midas Sweat");
  } catch (e) {
    result.error = String(e);
  }
  writeFileSync(smoke, JSON.stringify(result, null, 1));
  app.exit(result.ok ? 0 : 1);
}
