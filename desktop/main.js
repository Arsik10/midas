// Midas for Windows, Mac and Linux: the web app in a window that stays by the clock when you close it.
const { app, BrowserWindow, Menu, Notification, Tray, globalShortcut, ipcMain, nativeImage, net, protocol, session, shell } = require("electron");
const { mkdtempSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const PAGE = path.join(__dirname, "app"), HOME = "midas://app/index.html", MAC = process.platform === "darwin";
const smoke = (process.argv.find((a) => a.startsWith("--smoke=")) || "").slice(8); // Build check: see smoke() below.
const TEXT = {
  en: { open: "Open Midas", add: "New task…", brief: "What’s my day?", focus: "Focus, 25 min", quit: "Quit" },
  ru: { open: "Открыть Мидаса", add: "Новое дело…", brief: "Что у меня сегодня?", focus: "Фокус, 25 мин", quit: "Выйти" },
};
let win, tray, quitting = false, lang = "en";

protocol.registerSchemesAsPrivileged([{ scheme: "midas", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (smoke) app.setPath("userData", mkdtempSync(path.join(app.getPath("temp"), "midas-")));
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
    icon: path.join(PAGE, "icon.png"),
    // No throttling: reminders have to fire while the window is hidden.
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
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

ipcMain.on("notify", (_, { title, body }) => {
  const n = new Notification({ title: String(title).slice(0, 80), body: String(body).slice(0, 300), icon: MAC ? undefined : path.join(PAGE, "icon.png") });
  n.on("click", () => show());
  n.show();
});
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
      setTimeout(() => r({ bridge: !!window.MidasDesktop, ai: !!window.MidasDirect, reply: document.querySelector('#msgs .assistant')?.textContent || '', saved: (localStorage.getItem('atlas.items') || '').includes('"time":"10:00"') }), 800);
    }, 1500))`));
    result.ok = result.bridge && result.saved && result.reply.length > 5 && result.tray === 64 && result.ai === (result.name === "Midas Sweat");
  } catch (e) {
    result.error = String(e);
  }
  writeFileSync(smoke, JSON.stringify(result, null, 1));
  app.exit(result.ok ? 0 : 1);
}
