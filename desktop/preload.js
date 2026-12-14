// The only things the page can ask of the computer.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("MidasDesktop", {
  mac: process.platform === "darwin",
  setBars: (page, ink) => ipcRenderer.send("bars", page, ink),
  hide: () => ipcRenderer.send("hide"),
  quit: () => ipcRenderer.send("quit"),
  checkUpdate: () => ipcRenderer.invoke("update:check"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  onUpdate: (run) => ipcRenderer.on("update", (_, percent) => run(percent)),
  canLogin: process.platform !== "linux",
  notify: ({ title, body }) => ipcRenderer.send("notify", { title, body }),
  speak: (what) => ipcRenderer.invoke("speak", what),
  setLang: (lang) => ipcRenderer.send("lang", lang),
  getLogin: () => ipcRenderer.invoke("login:get"),
  setLogin: (on) => ipcRenderer.invoke("login:set", on),
  onCommand: (run) => ipcRenderer.on("command", (_, name) => run(name)),
});
