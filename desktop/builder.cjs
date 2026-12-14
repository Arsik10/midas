// electron-builder settings for one edition: EDITION=simple or EDITION=sweat. Run `node build.mjs` in the folder above first.
const { cpSync, readFileSync, rmSync } = require("node:fs");
const sweat = process.env.EDITION === "sweat", ed = sweat ? "sweat" : "simple", file = sweat ? "Midas-Sweat" : "Midas";
rmSync("app", { recursive: true, force: true });
cpSync("../out/assets/" + ed, "app", { recursive: true });
cpSync("../out/icons/" + ed + ".png", "app/icon.png");
cpSync("../out/icons/" + ed + "-tray.png", "app/tray.png");
const name = sweat ? "Midas Sweat" : "Midas";
module.exports = {
  appId: sweat ? "app.midas.sweat" : "app.midas",
  productName: name,
  extraMetadata: { name: sweat ? "midas-sweat" : "midas", productName: name, version: JSON.parse(readFileSync("../site.json", "utf8")).version },
  directories: { output: "dist" },
  files: ["main.js", "preload.js", "app/**"],
  extraResources: [{ from: "speak.ps1", to: "speak.ps1" }],
  icon: "app/icon.png",
  electronLanguages: ["en", "en-US", "ru"],
  win: { target: [{ target: "nsis", arch: ["x64"] }], artifactName: file + "-Windows.exe" },
  nsis: { oneClick: true, perMachine: false },
  // Signed "ad hoc": enough for Apple chips to run it, though macOS still asks the first time.
  mac: { target: [{ target: "dmg", arch: ["universal"] }], artifactName: file + "-Mac.dmg", identity: "-", hardenedRuntime: false, category: "public.app-category.productivity" },
  linux: { target: [{ target: "AppImage", arch: ["x64"] }], artifactName: file + "-Linux.AppImage", executableName: sweat ? "midas-sweat" : "midas", category: "Office" },
  publish: null,
};
