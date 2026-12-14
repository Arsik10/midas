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
const js = (ed) => `const ED=${JSON.stringify(ed)},VER=${JSON.stringify(version)};\n` + ["text", "voice", "brain", "own", "app"].map((f) => read(`src/${f}.js`)).join("\n");
const EDITIONS = {
  simple: { web: "app", name: "Midas", ground: [58, 38, 8], colours: [[255, 246, 214], [242, 182, 50], [168, 95, 0], [134, 92, 22]], about: "Midas keeps track of your day, reminds you on time and swears at you when you slack." },
  sweat: { web: "sweat", name: "Midas Sweat", ground: [84, 10, 18], colours: [[255, 244, 204], [247, 194, 66], [192, 24, 36], [143, 98, 38]], about: "Midas with Claude, ChatGPT or Gemini inside, on your own API keys." },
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
${web ? `<meta name="description" content="${EDITIONS[ed].about}"><link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-192-full.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${EDITIONS[ed].name}">` : ""}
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

/* ---------- the logo ---------- */
// The same living sphere as in the app (Orb in src/app.js), drawn dot by dot: no background, a dark gold ring, three waves and a
// highlight. turn, from 0 to 1, is the moment of its movement; the shape at 1 is the shape at 0, so the pictures make a loop.
const FRAMES = 24;
function orb(n, colours, { turn = 0.36, size = 0.5, ground = null } = {}) {
  const [light, main, deep, ring] = colours, P = turn * 2 * Math.PI, R = n * size, c = n / 2, S = n > 300 ? 2 : 4, px = new Float32Array(n * n * 4);
  const edge = (a, k, p) => 1 + k * (Math.sin(3 * a + p) + 0.6 * Math.sin(5 * a - p) + 0.4 * Math.sin(2 * a + p));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let r = 0, g = 0, b = 0, alpha = 0;
      for (let k = 0; k < S * S; k++) {
        const X = (x + ((k % S) + 0.5) / S - c) / R, Y = (y + (Math.floor(k / S) + 0.5) / S - c) / R, far = Math.hypot(X, Y), angle = Math.atan2(Y, X);
        let col = null, a = 0;
        const lay = (colour, strength) => { if (strength <= 0) return; col = col ? mix(col, colour, strength / (strength + a * (1 - strength))) : colour; a = strength + a * (1 - strength); };
        if (ground) lay(ground, 1);
        if (far < 0.91 * edge(angle, 0.033, P + 2.2)) lay(ring, 1); // Solid, so it looks the same on a light menu as in the dark app.
        if (far < 0.79 * edge(angle, 0.021, P)) {
          const t = Math.min(1, Math.hypot(X + 0.3, Y + 0.42) / 1.22);
          lay(t < 0.42 ? mix(light, main, t / 0.42) : mix(main, deep, (t - 0.42) / 0.58), 1);
          for (let w = 0; w < 3; w++) { const at = -0.12 + w * 0.25 + Math.sin(X * 4.2 + P + w * 1.1) * 0.12; if (Math.abs(Y - at) < 0.042) lay(light, 0.42 - w * 0.1); }
          const shine = 1 - Math.hypot(X + 0.3, Y + 0.46) / 0.3;
          if (shine > 0) lay([255, 255, 255], shine * 0.85);
        }
        if (col) { r += col[0] * a; g += col[1] * a; b += col[2] * a; alpha += a; }
      }
      const at = (y * n + x) * 4;
      if (alpha) { px[at] = r / alpha; px[at + 1] = g / alpha; px[at + 2] = b / alpha; px[at + 3] = (alpha / S / S) * 255; }
    }
  return { w: n, h: n, px };
}
// Several pictures side by side in one.
function strip(list) {
  const n = list[0].w, w = n * list.length, px = new Float32Array(w * n * 4);
  list.forEach((o, i) => { for (let y = 0; y < n; y++) px.set(o.px.subarray(y * n * 4, (y + 1) * n * 4), (y * w + i * n) * 4); });
  return { w, h: n, px };
}
// The classic picture format inside Windows icons: rows from the bottom up, blue first, then a one-bit mask.
function bitmap({ w, h, px }) {
  const line = Math.ceil(w / 32) * 4, b = Buffer.alloc(40 + w * h * 4 + line * h), byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  b.writeUInt32LE(40, 0);
  b.writeInt32LE(w, 4);
  b.writeInt32LE(h * 2, 8);
  b.writeUInt16LE(1, 12);
  b.writeUInt16LE(32, 14);
  b.writeUInt32LE(w * h * 4 + line * h, 20);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = (y * w + x) * 4, to = 40 + ((h - 1 - y) * w + x) * 4;
      b[to] = byte(px[from + 2]);
      b[to + 1] = byte(px[from + 1]);
      b[to + 2] = byte(px[from]);
      b[to + 3] = byte(px[from + 3]);
      if (b[to + 3] < 128) b[40 + w * h * 4 + (h - 1 - y) * line + (x >> 3)] |= 128 >> (x & 7);
    }
  return b;
}
// A Windows icon: the same picture drawn separately for every size, so the small ones stay clear.
// Only the biggest is a PNG: some parts of Windows can't read small ones stored that way.
function ico(list) {
  const files = list.map((o) => (o.w < 256 ? bitmap(o) : png(o))), head = Buffer.alloc(6 + 16 * files.length);
  let at = head.length;
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(files.length, 4);
  files.forEach((f, i) => {
    const o = 6 + 16 * i;
    head[o] = head[o + 1] = list[i].w % 256;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(f.length, o + 8);
    head.writeUInt32LE(at, o + 12);
    at += f.length;
  });
  return Buffer.concat([head, ...files]);
}
function png({ w, h, px }) {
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
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = Math.max(0, Math.min(255, Math.round(px[y * w * 4 + x])));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/* ---------- installable web apps, and icons for the desktop ---------- */
// Phones cut their icons out of a full square, so they get one with a ground behind the sphere.
const icon = (n, full) => ({ src: `icon-${n}${full ? "-full" : ""}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: full ? "maskable" : "any" });
for (const [ed, { web, name, ground, colours, about }] of Object.entries(EDITIONS)) {
  const dir = "docs/" + web, files = ["./", "app.css", "app.js", "manifest.webmanifest", "icon-192.png", ...(ed === "sweat" ? ["ai.js"] : [])];
  for (const n of [192, 512]) {
    write(`${dir}/icon-${n}.png`, png(orb(n, colours)));
    write(`${dir}/icon-${n}-full.png`, png(orb(n, colours, { size: 0.42, ground })));
  }
  write(`out/icons/${ed}.png`, png(orb(1024, colours)));
  write(`out/icons/${ed}.ico`, ico([16, 20, 24, 32, 40, 48, 64, 128, 256].map((n) => orb(n, colours))));
  write(`out/icons/${ed}-android.png`, png(orb(432, colours, { size: 0.37 })));
  write(`out/icons/${ed}-move.png`, png(strip(Array.from({ length: FRAMES }, (_, i) => orb(32, colours, { turn: (i / FRAMES + 0.36) % 1 })))));
  write(dir + "/manifest.webmanifest", JSON.stringify({ name, short_name: name, description: about, id: "./", start_url: "./", scope: "./", display: "standalone", background_color: "#17171a", theme_color: "#17171a", icons: [icon(192), icon(512), icon(192, true), icon(512, true)] }));
  write(dir + "/sw.js", read("src/sw.js").replace("__EDITION__", ed).replace("__VERSION__", version + "-" + Date.now().toString(36)).replace('"__FILES__"', JSON.stringify(files)));
}

/* ---------- website ---------- */
write("docs/index.html", read("site/index.html").replaceAll("__REPO__", repo).replaceAll("__VERSION__", version).replace("/*__TEXT__*/", () => read("src/text.js")).replace("/*__VOICE__*/", () => read("src/voice.js")));
write("docs/.nojekyll", "");
cpSync("docs/app/icon-192.png", "docs/icon.png");
console.log(`Built Midas ${version}`);
