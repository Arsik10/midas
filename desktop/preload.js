// The only things the page can ask of the computer.
const { contextBridge, ipcRenderer } = require("electron");
// After Midas rebuilt the page's storage (see main.js), everything is put back before the page reads it.
let restored = false;
try {
  const copy = ipcRenderer.sendSync("storage:restore");
  if (copy) {
    const all = JSON.parse(copy);
    for (const k in all) localStorage.setItem(k, all[k]);
    restored = true;
  }
} catch {
  // Nothing to put back.
}
contextBridge.exposeInMainWorld("MidasDesktop", {
  mac: process.platform === "darwin",
  setBars: (page, ink) => ipcRenderer.send("bars", page, ink),
  mood: (name) => ipcRenderer.send("mood", name),
  hide: () => ipcRenderer.send("hide"),
  quit: () => ipcRenderer.send("quit"),
  checkUpdate: () => ipcRenderer.invoke("update:check"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  onUpdate: (run) => ipcRenderer.on("update", (_, percent) => run(percent)),
  models: () => ipcRenderer.invoke("models"),
  getModel: (kind) => ipcRenderer.invoke("models:get", kind),
  dropModel: (kind) => ipcRenderer.invoke("models:drop", kind),
  onModel: (run) => ipcRenderer.on("model", (_, percent) => run(percent)),
  engine: (job) => ipcRenderer.invoke("engine", job),
  allowMic: () => ipcRenderer.invoke("mic"),
  keys: { get: () => ipcRenderer.invoke("keys:get"), set: (name, value) => ipcRenderer.invoke("keys:set", name, value), leftover: () => ipcRenderer.invoke("keys:leftover"), scrub: (all) => ipcRenderer.invoke("keys:scrub", all), settled: () => ipcRenderer.invoke("storage:settled") },
  restored,
  canLogin: process.platform !== "linux",
  notify: ({ title, body }) => ipcRenderer.send("notify", { title, body }),
  speak: (what) => ipcRenderer.invoke("speak", what),
  setLang: (lang) => ipcRenderer.send("lang", lang),
  getLogin: () => ipcRenderer.invoke("login:get"),
  setLogin: (on) => ipcRenderer.invoke("login:set", on),
  onCommand: (run) => ipcRenderer.on("command", (_, name) => run(name)),
});
