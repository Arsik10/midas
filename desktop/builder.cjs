// electron-builder settings for one edition: EDITION=simple or EDITION=sweat. Run `node build.mjs` in the folder above first.
const { cpSync, readFileSync, rmSync } = require("node:fs");
const sweat = process.env.EDITION === "sweat", ed = sweat ? "sweat" : "simple", file = sweat ? "Midas-Sweat" : "Midas";
rmSync("app", { recursive: true, force: true });
cpSync("../out/assets/" + ed, "app", { recursive: true });
cpSync("../out/icons/" + ed + ".png", "app/icon.png");
for (const n of [32, 96]) cpSync("../out/icons/" + ed + "-move-" + n + ".png", "app/move-" + n + ".png");
cpSync("mic.js", "app/mic.js");
const name = sweat ? "Midas Sweat" : "Midas";
module.exports = {
  appId: sweat ? "app.midas.sweat" : "app.midas",
  productName: name,
  extraMetadata: { name: sweat ? "midas-sweat" : "midas", productName: name, version: JSON.parse(readFileSync("../site.json", "utf8")).version },
  directories: { output: "dist" },
  files: [
    "main.js", "preload.js", "engine.js", "models.json", "app/**",
    // The runtime comes for every system; each app takes only its own.
    ...["win32", "darwin", "linux"].filter((p) => p !== process.platform).map((p) => "!node_modules/onnxruntime-node/bin/napi-v6/" + p),
    "!node_modules/onnxruntime-node/bin/napi-v6/{win32,linux}/arm64", "!node_modules/onnxruntime-node/bin/**/{dxcompiler,dxil}.dll", "!node_modules/onnxruntime-node/{lib,script,__commit.txt}", "!**/*.{map,ts,md}",
  ],
  asarUnpack: ["node_modules/onnxruntime-node/bin/**"],
  extraResources: [{ from: "speak.ps1", to: "speak.ps1" }],
  icon: "app/icon.png",
  electronLanguages: ["en", "en-US", "ru"],
  win: { target: [{ target: "nsis", arch: ["x64"] }], artifactName: file + "-Windows.exe" },
  nsis: { oneClick: true, perMachine: false },
  // Signed "ad hoc": enough for Apple chips to run it, though macOS still asks the first time.
  mac: { target: [{ target: "dmg", arch: ["universal"] }], artifactName: file + "-Mac.dmg", identity: "-", hardenedRuntime: false, category: "public.app-category.productivity", x64ArchFiles: "**/onnxruntime-node/bin/**", extendInfo: { NSMicrophoneUsageDescription: "Midas listens only while you use its microphone. Your voice stays on this computer." } },
  linux: { target: [{ target: "AppImage", arch: ["x64"] }], artifactName: file + "-Linux.AppImage", executableName: sweat ? "midas-sweat" : "midas", category: "Office" },
  publish: null,
};
