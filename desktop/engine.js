// Midas's own voice and ears. Runs in a process of its own, on the person's computer, with two free models the app downloads once:
//   voices  Supertonic 3, ten voices, Russian and English (OpenRAIL-M)
//   ears    GigaAM Multilingual, which writes down Russian, English and Uzbek (MIT)
// Nothing said or heard here leaves the computer. main.js starts this when it's needed and stops it when it's been quiet.
const ort = require("onnxruntime-node");
const { readFileSync } = require("node:fs");
const { availableParallelism } = require("node:os");
const path = require("node:path");

const threads = Math.max(1, Math.min(6, Math.ceil(availableParallelism() * 0.6)));
const open = (file) => ort.InferenceSession.create(file, { executionProviders: ["cpu"], graphOptimizationLevel: "all", intraOpNumThreads: threads, enableCpuMemArena: false });
const floats = (data, dims) => new ort.Tensor("float32", data, dims);
const longs = (list, dims) => new ort.Tensor("int64", BigInt64Array.from(list, BigInt), dims);
const ones = (n) => floats(new Float32Array(n).fill(1), [1, 1, n]);
const first = (result) => Object.values(result)[0];

/* ---------- voices ---------- */
let voices;
async function loadVoices(dir) {
  const [config, index, styles] = ["tts.json", "unicode_indexer.json", "styles.json"].map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
  const part = {};
  for (const name of ["duration_predictor", "text_encoder", "vector_estimator", "vocoder"]) part[name] = await open(path.join(dir, name + ".onnx"));
  const tensor = ({ dims, data }) => floats(new Float32Array(new Uint8Array(Buffer.from(data, "base64")).buffer), dims);
  return { part, index, rate: config.ae.sample_rate, size: config.ae.base_chunk_size * config.ttl.chunk_compress_factor, depth: config.ttl.latent_dim * config.ttl.chunk_compress_factor, style: Object.fromEntries(Object.entries(styles).map(([k, v]) => [k, { ttl: tensor(v.ttl), dp: tensor(v.dp) }])) };
}
function plainText(s) {
  s = s.normalize("NFKD").replace(/\p{Extended_Pictographic}/gu, "").replace(/[–—‑]/g, "-").replace(/[“”«»"]/g, "").replace(/[’‘`]/g, "'").replace(/[_|/#\[\]{}<>*]/g, " ").replace(/\s+([,.!?;:])/g, "$1").replace(/\s+/g, " ").trim();
  return /[.!?;:,)…]$/.test(s) ? s : s + ".";
}
async function say({ dir, text, lang, voice, speed, steps }) {
  const v = await (voices ||= loadVoices(dir)), style = v.style[voice] || v.style.M1;
  const chars = Array.from(`<${lang}>${plainText(text)}</${lang}>`, (c) => v.index[c.codePointAt(0)] ?? -1);
  const text_ids = longs(chars, [1, chars.length]), text_mask = ones(chars.length);
  const seconds = first(await v.part.duration_predictor.run({ text_ids, style_dp: style.dp, text_mask })).data[0] / speed;
  const text_emb = first(await v.part.text_encoder.run({ text_ids, style_ttl: style.ttl, text_mask }));
  const length = Math.ceil((seconds * v.rate) / v.size), noise = new Float32Array(v.depth * length);
  for (let i = 0; i < noise.length; i += 2) {
    const r = Math.sqrt(-2 * Math.log(1 - Math.random())), a = 2 * Math.PI * Math.random();
    noise[i] = r * Math.cos(a);
    if (i + 1 < noise.length) noise[i + 1] = r * Math.sin(a);
  }
  let noisy_latent = floats(noise, [1, v.depth, length]);
  const latent_mask = ones(length), total_step = floats(Float32Array.of(steps), [1]);
  for (let i = 0; i < steps; i++) noisy_latent = first(await v.part.vector_estimator.run({ noisy_latent, text_emb, style_ttl: style.ttl, latent_mask, text_mask, current_step: floats(Float32Array.of(i), [1]), total_step }));
  const sound = first(await v.part.vocoder.run({ latent: noisy_latent })).data;
  return { sound: new Float32Array(sound.subarray(0, Math.min(sound.length, Math.floor(seconds * v.rate)))), rate: v.rate };
}

/* ---------- ears ---------- */
const FFT = 320, HOP = 160, MEL = 64, BINS = FFT / 2 + 1;
let ears, tables;
async function loadEars(dir) {
  const vocab = [];
  for (const line of readFileSync(path.join(dir, "multilingual_vocab.txt"), "utf8").split("\n")) if (line.trim()) vocab[+line.slice(line.lastIndexOf(" ") + 1)] = line.slice(0, line.lastIndexOf(" "));
  return { model: await open(path.join(dir, "multilingual_ctc.int8.onnx")), vocab, blank: vocab.indexOf("<blk>") };
}
// The picture of the sound the model was trained on: 64 mel bands, 100 times a second.
function melPicture(x) {
  if (!tables) {
    const cos = new Float32Array(FFT), sin = new Float32Array(FFT), hann = new Float32Array(FFT), bank = [];
    for (let i = 0; i < FFT; i++) {
      cos[i] = Math.cos((2 * Math.PI * i) / FFT);
      sin[i] = Math.sin((2 * Math.PI * i) / FFT);
      hann[i] = 0.5 - 0.5 * cos[i];
    }
    const top = 2595 * Math.log10(1 + 8000 / 700), f = Array.from({ length: MEL + 2 }, (_, i) => 700 * (10 ** ((top * i) / (MEL + 1) / 2595) - 1));
    for (let m = 0; m < MEL; m++) {
      const band = [];
      for (let k = 0; k < BINS; k++) {
        const hz = (k * 8000) / (BINS - 1), weight = Math.min((hz - f[m]) / (f[m + 1] - f[m]), (f[m + 2] - hz) / (f[m + 2] - f[m + 1]));
        if (weight > 0) band.push([k, weight]);
      }
      bank.push(band);
    }
    tables = { cos, sin, hann, bank };
  }
  const { cos, sin, hann, bank } = tables, frames = Math.floor((x.length - FFT) / HOP) + 1, out = new Float32Array(MEL * frames);
  const power = new Float32Array(BINS), even = new Float32Array(FFT / 2), odd = new Float32Array(FFT / 2);
  for (let t = 0; t < frames; t++) {
    // A real signal's spectrum needs only the sums and differences of mirrored samples.
    const at = t * HOP, start = x[at] * hann[0], middle = x[at + FFT / 2] * hann[FFT / 2];
    for (let i = 1; i < FFT / 2; i++) {
      const a = x[at + i] * hann[i], b = x[at + FFT - i] * hann[FFT - i];
      even[i] = a + b;
      odd[i] = a - b;
    }
    for (let k = 0; k < BINS; k++) {
      let re = start + (k & 1 ? -middle : middle), im = 0;
      for (let i = 1, j = k; i < FFT / 2; i++, j += k) {
        if (j >= FFT) j %= FFT;
        re += even[i] * cos[j];
        im += odd[i] * sin[j];
      }
      power[k] = re * re + im * im;
    }
    for (let m = 0; m < MEL; m++) {
      let sum = 0;
      for (const [k, weight] of bank[m]) sum += power[k] * weight;
      out[m * frames + t] = Math.log(Math.min(1e9, Math.max(1e-9, sum)));
    }
  }
  return { out, frames };
}
async function hear({ dir, sound }) {
  const e = await (ears ||= loadEars(dir));
  if (sound.length < 16000) {
    const longer = new Float32Array(16000);
    longer.set(sound);
    sound = longer;
  }
  const { out, frames } = melPicture(sound), { log_probs } = await e.model.run({ features: floats(out, [1, MEL, frames]), feature_lengths: longs([frames], [1]) });
  const { data, dims } = log_probs, n = dims[2];
  let text = "", last = -1;
  for (let t = 0; t < dims[1]; t++) {
    let best = 0;
    for (let i = 1; i < n; i++) if (data[t * n + i] > data[t * n + best]) best = i;
    if (best !== last && best !== e.blank) text += e.vocab[best];
    last = best;
  }
  return { text: text.replace(/▁/g, " ").replace(/\s+/g, " ").trim() };
}

// One job after another, in the order they came.
let line = Promise.resolve();
process.parentPort.on("message", ({ data: { id, job, ...what } }) => {
  line = line.then(async () => {
    try {
      const started = performance.now(), result = job === "say" ? await say(what) : job === "hear" ? await hear(what) : job === "warm-voices" ? (await (voices ||= loadVoices(what.dir)), {}) : (await (ears ||= loadEars(what.dir)), {});
      process.parentPort.postMessage({ id, result: { ...result, ms: Math.round(performance.now() - started) } });
    } catch (e) {
      voices = ears = null;
      process.parentPort.postMessage({ id, error: String(e?.message || e).slice(0, 200) });
    }
  });
});
