// Builds two editions from src/, each for the web and for the packaged apps, plus a page for claude.ai:
//   simple  Midas: understands plain commands by itself. No AI, no keys, no connections.
//   sweat   Midas Sweat: Claude, ChatGPT or Gemini, with the person's own API keys.
//   docs/            the website, with the web apps in docs/app (simple) and docs/sweat. GitHub Pages serves this folder.
//   out/assets/<ed>  the same apps for Android (build-apk.ps1) and for the desktop (desktop/)
//   out/artifact/    one self-contained page for claude.ai, where Claude needs no API key
import { build } from "esbuild";
import { deflateSync } from "node:zlib";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const { repo, version } = JSON.parse(readFileSync("site.json", "utf8"));
const read = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const write = (f, s) => {
  mkdirSync(f.slice(0, f.lastIndexOf("/")), { recursive: true });
  writeFileSync(f, s);
};
for (const d of ["docs", "out"]) rmSync(d, { recursive: true, force: true });

const css = read("src/app.css");
const body = read("src/app.html");
const js = (ed) => `const ED=${JSON.stringify(ed)},VER=${JSON.stringify(version)};\n` + ["text", "voice", "brain", "app"].map((f) => read(`src/${f}.js`)).join("\n");
const EDITIONS = {
  simple: { web: "app", name: "Midas", ground: [23, 23, 26], about: "Midas keeps track of your day, reminds you on time and swears at you when you slack." },
  sweat: { web: "sweat", name: "Midas Sweat", ground: [92, 12, 20], about: "Midas with Claude, ChatGPT or Gemini inside, on your own API keys." },
};
const fonts =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600;700&family=Russo+One&family=Tektur:wght@400;500;600&display=swap">';

/* ---------- claude.ai page ---------- */
write(
  "out/artifact/index.html",
  `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Midas</title>
<meta name="claude:search" content="Midas is a personal voice assistant and day planner: chat with Claude and it manages your schedule, tasks, projects, habits, reminders and focus sessions, and it scolds you, swearing if you allow it, when you skip things. You pick the Claude model. It speaks English and Russian and, on a PC, sits in the system tray with a wake word and hotkey. Five themes around a glowing voice orb: day, night, red and gold, neon and soft green. Similar to JARVIS or Siri.">
<script type="application/json" id="claude-artifacts-manifest">{"permissions":["full-access","shortcuts","notifications","menu-bar"]}</script>
${fonts}
<style>
${css}</style>
</head>
<body>
${body}<script type="text/plain" id="pysrc">
${read("src/listener.py")}</script>
<script>
{
${js("claude")}}
</script>
</body>
</html>
`,
);

/* ---------- the two editions ---------- */
// The page can hold API keys, so it runs only its own scripts and talks only to the AI companies. The simple edition talks to nobody;
// the Android one only asks GitHub whether there is a newer version.
const AI_HOSTS = " https://api.anthropic.com https://api.openai.com https://generativelanguage.googleapis.com https://api.elevenlabs.io";
const csp = (ed, web) =>
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; " +
  `img-src 'self' data:; connect-src 'self'${ed === "sweat" ? AI_HOSTS : ""}${web ? "" : " https://api.github.com"}; ` +
  "manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'";
const page = (ed, web) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp(ed, web)}">
<meta name="referrer" content="no-referrer">
<title>${EDITIONS[ed].name}</title>
${web ? `<meta name="description" content="${EDITIONS[ed].about}"><link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${EDITIONS[ed].name}">` : ""}
${fonts}
<link rel="stylesheet" href="app.css">
</head>
<body>
${body}${ed === "sweat" ? '<script src="ai.js"></script>\n' : ""}<script src="app.js"></script>
</body>
</html>
`;
const bundle = await build({
  entryPoints: ["src/direct.js"],
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: "es2020",
  legalComments: "eof",
  write: false,
});
for (const ed in EDITIONS)
  for (const web of [true, false]) {
    const dir = web ? "docs/" + EDITIONS[ed].web : "out/assets/" + ed;
    write(dir + "/index.html", page(ed, web));
    write(dir + "/app.css", css);
    write(dir + "/app.js", `{\n${js(ed)}}\n`);
    if (ed === "sweat") write(dir + "/ai.js", bundle.outputFiles[0].text);
  }

/* ---------- icons ---------- */
function png(n, pad, ground) {
  const crc = (b) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const head = Buffer.alloc(4), tail = Buffer.alloc(4), b = Buffer.concat([Buffer.from(type), data]);
    head.writeUInt32BE(data.length);
    tail.writeUInt32BE(crc(b));
    return Buffer.concat([head, b, tail]);
  };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const s = [[0, [255, 246, 214]], [0.5, [242, 182, 50]], [1, [168, 95, 0]]];
  const raw = Buffer.alloc(n * (n * 4 + 1)), c = n / 2, R = n * pad;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const px = x + 0.5, py = y + 0.5, d = Math.hypot(px - c, py - c);
      const t = Math.min(1, Math.hypot(px - c + R * 0.34, py - c + R * 0.42) / (R * 1.45));
      const k = t < 0.5 ? mix(s[0][1], s[1][1], t * 2) : mix(s[1][1], s[2][1], t * 2 - 1);
      const glow = Math.max(0, 1 - Math.max(0, d - R) / (R * 0.45)) ** 2 * 0.3;
      const rgb = mix(mix(ground, s[1][1], glow), k, Math.min(1, Math.max(0, R - d + 0.5)));
      raw.set([...rgb.map(Math.round), 255], y * (n * 4 + 1) + 1 + x * 4);
    }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0);
  ihdr.writeUInt32BE(n, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
/* ---------- installable web apps, and icons for the desktop ---------- */
const icon = (n) => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any maskable" });
for (const [ed, { web, name, ground, about }] of Object.entries(EDITIONS)) {
  const dir = "docs/" + web, files = ["./", "app.css", "app.js", "manifest.webmanifest", "icon-192.png", ...(ed === "sweat" ? ["ai.js"] : [])];
  write(dir + "/icon-192.png", png(192, 0.34, ground));
  write(dir + "/icon-512.png", png(512, 0.34, ground));
  write("out/icons/" + ed + ".png", png(1024, 0.34, ground));
  write("out/icons/" + ed + "-tray.png", png(64, 0.42, ground));
  write(dir + "/manifest.webmanifest", JSON.stringify({ name, short_name: name, description: about, id: "./", start_url: "./", scope: "./", display: "standalone", background_color: "#17171a", theme_color: "#17171a", icons: [icon(192), icon(512)] }));
  write(dir + "/sw.js", read("src/sw.js").replace("__EDITION__", ed).replace("__VERSION__", version + "-" + Date.now().toString(36)).replace('"__FILES__"', JSON.stringify(files)));
}

/* ---------- website ---------- */
write("docs/index.html", read("site/index.html").replaceAll("__REPO__", repo).replaceAll("__VERSION__", version).replace("/*__TEXT__*/", () => read("src/text.js")).replace("/*__VOICE__*/", () => read("src/voice.js")));
write("docs/.nojekyll", "");
cpSync("docs/app/icon-192.png", "docs/icon.png");
console.log(`Built Midas ${version}`);
