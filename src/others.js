// ChatGPT (OpenAI Responses API) and Gemini (generateContent), called straight from the app with the person's own key.
// Both do what direct.js does for Claude: stream the text, run the app's tools when asked, and carry on until there is an answer.
const ROUNDS = 8;

async function send(url, { headers, body, signal }) {
  let res;
  try {
    res = await fetch(url, { method: body ? "POST" : "GET", headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body), signal });
  } catch (e) {
    throw e.name === "AbortError" ? { code: "cancelled", message: "" } : { code: "offline", message: e.message };
  }
  if (res.ok) return res;
  const said = [].concat(await res.json().catch(() => null))[0]; // Google sometimes puts it in a list.
  const error = said?.error || [].concat(said?.detail)[0] || {}; // ElevenLabs calls it "detail".
  const why = String(error.status || error.code || "");
  const badKey = (res.status === 401 && !/permission/.test(why)) || JSON.stringify(error.details || "").includes("API_KEY_INVALID");
  throw { code: badKey ? "bad_key" : res.status === 429 || res.status === 402 ? "rate_limited" : "upstream_error", status: res.status, why, message: error.message || error.msg || "HTTP " + res.status };
}

// Server-sent events: one JSON object per "data:" block.
async function* events(res) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer = (buffer + (value || "")).replace(/\r\n/g, "\n");
      if (done) buffer += "\n\n";
      let end;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const data = buffer.slice(0, end).split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
        buffer = buffer.slice(end + 2);
        if (data && data !== "[DONE]") yield JSON.parse(data);
      }
      if (done) return;
    }
  } catch (e) {
    throw e?.name === "AbortError" ? { code: "cancelled", message: "" } : e?.code ? e : { code: "offline", message: String(e?.message || e) };
  }
}

async function runTool(tools, name, input) {
  const tool = tools.find((t) => t.name === name);
  try {
    if (!tool) throw new Error("There is no tool called " + name);
    return await tool.execute(typeof input === "string" ? JSON.parse(input || "{}") : input || {});
  } catch (e) {
    return { error: String(e?.message || e) };
  }
}

// Shows text as it grows and keeps what earlier rounds said.
function speaker(onText) {
  let before = "", now = "";
  return {
    add(s) {
      now += s;
      onText?.({ text: before + now });
    },
    next() {
      if (now) before += now + "\n\n";
      now = "";
    },
    get text() {
      return (before + now).trim();
    },
  };
}

/* ---------- ChatGPT ---------- */
const openaiHeaders = (key) => ({ authorization: "Bearer " + key });
const reasons = (model) => /^(gpt-([5-9]|\d\d)|o\d)/.test(model);

async function openai({ key, model, stable, live, messages, tools = [], onText, signal, effort = "low" }) {
  const out = speaker(onText);
  const input = messages.map((m) => ({ role: m.role, content: m.content }));
  try {
    for (let round = 0; round < ROUNDS; round++) {
      const res = await send("https://api.openai.com/v1/responses", {
        headers: openaiHeaders(key),
        signal,
        body: {
          model,
          instructions: live ? stable + "\n\n" + live : stable,
          input,
          stream: true,
          store: false, // Nothing is kept on the server, so each round sends everything back, reasoning included.
          max_output_tokens: 16000,
          ...(reasons(model) ? { reasoning: { effort }, include: ["reasoning.encrypted_content"] } : {}),
          ...(tools.length ? { tools: tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.inputSchema, strict: false })) } : {}),
        },
      });
      const items = [];
      let final = null, refused = false;
      for await (const e of events(res)) {
        if (e.type === "response.output_text.delta") out.add(e.delta);
        else if (e.type === "response.refusal.delta") refused = true;
        else if (e.type === "response.output_item.done") items.push(e.item);
        else if (e.type === "response.completed" || e.type === "response.incomplete") final = e.response || {};
        else if (e.type === "response.failed") throw { code: /rate_limit|quota/.test(e.response?.error?.code) ? "rate_limited" : "upstream_error", message: e.response?.error?.message || "failed" };
        else if (e.type === "error") throw { code: "upstream_error", message: e.message || e.error?.message || "error" };
      }
      if (refused) throw { code: "refused", message: "" };
      if (!final) throw { code: "offline", message: "The connection closed early" };
      const output = final.output?.length ? final.output : items;
      const calls = output.filter((i) => i.type === "function_call");
      out.next();
      if (final.status === "incomplete" || !calls.length) break;
      input.push(...output);
      for (const c of calls) input.push({ type: "function_call_output", call_id: c.call_id, output: JSON.stringify(await runTool(tools, c.name, c.arguments)) });
    }
    return { text: out.text, model };
  } catch (e) {
    throw { code: e.code || "upstream_error", message: e.message || String(e), text: out.text };
  }
}

/* ---------- Gemini ---------- */
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
// Gemini takes a subset of OpenAPI here: no additionalProperties, and enum only for strings.
const plain = (s) => {
  const { additionalProperties, ...o } = s;
  if (o.enum && o.type !== "string") delete o.enum;
  if (o.properties) o.properties = Object.fromEntries(Object.entries(o.properties).map(([k, v]) => [k, plain(v)]));
  return o;
};
const BLOCKED = ["SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "RECITATION"];

async function gemini({ key, model, stable, live, messages, tools = [], onText, signal, effort = "low" }) {
  const out = speaker(onText);
  const contents = messages.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content }] }));
  try {
    for (let round = 0; round < ROUNDS; round++) {
      const res = await send(`${BASE}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        headers: { "x-goog-api-key": key },
        signal,
        body: {
          systemInstruction: { parts: [{ text: live ? stable + "\n\n" + live : stable }] },
          contents,
          generationConfig: { maxOutputTokens: 16000, ...(/^gemini-([3-9]|\d\d)/.test(model) ? { thinkingConfig: { thinkingLevel: effort } } : {}) },
          ...(tools.length ? { tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: plain(t.inputSchema) })) }] } : {}),
        },
      });
      // Every part goes back exactly as it came: Gemini signs them and rejects a function result without the signature.
      const parts = [];
      let finish = "";
      for await (const e of events(res)) {
        if (e.error) throw { code: e.error.code === 429 ? "rate_limited" : "upstream_error", message: e.error.message };
        if (e.promptFeedback?.blockReason) throw { code: "refused", message: "" };
        const c = e.candidates?.[0];
        for (const p of c?.content?.parts || []) {
          parts.push(p);
          if (p.text && !p.thought) out.add(p.text);
        }
        if (c?.finishReason) finish = c.finishReason;
      }
      if (BLOCKED.includes(finish)) throw { code: "refused", message: "" };
      const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);
      out.next();
      if (!calls.length) {
        if (!out.text) throw { code: "upstream_error", message: "Empty answer" + (finish ? " (" + finish + ")" : "") };
        break;
      }
      contents.push({ role: "model", parts });
      const results = [];
      for (const c of calls) results.push({ functionResponse: { name: c.name, ...(c.id ? { id: c.id } : {}), response: await runTool(tools, c.name, c.args) } });
      contents.push({ role: "user", parts: results });
    }
    return { text: out.text, model };
  } catch (e) {
    throw { code: e.code || "upstream_error", message: e.message || String(e), text: out.text };
  }
}

/* ---------- Gemini's voices ---------- */
async function geminiSay({ key, text, voice, style, signal }) {
  const ask = (extra) =>
    send("https://generativelanguage.googleapis.com/v1beta/interactions", {
      headers: { "x-goog-api-key": key },
      signal,
      body: {
        model: "gemini-3.8-flash-tts",
        input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style }] }] }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice }] },
        ...extra,
      },
    });
  // Asks Google not to keep the text. If a voice request can't carry that, it goes without.
  const res = await ask({ store: false }).catch((e) => {
    if (e.status !== 400 || e.code === "bad_key") throw e;
    return ask({});
  });
  const parts = ((await res.json()).steps || []).filter((s) => s.type === "model_output").flatMap((s) => s.content || []).filter((c) => c.type === "audio" && c.data);
  if (!parts.length) throw { code: "refused", message: "no sound came back" };
  const raw = Uint8Array.from(atob(parts[parts.length - 1].data), (c) => c.charCodeAt(0));
  return String.fromCharCode(...raw.slice(0, 4)) === "RIFF" ? raw : wav(raw, 24000);
}
// Puts a WAV header on plain 16-bit mono sound.
function wav(pcm, rate) {
  const b = new Uint8Array(44 + pcm.length), v = new DataView(b.buffer), s = (o, t) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  s(0, "RIFF"); s(8, "WAVEfmt "); s(36, "data");
  for (const [o, n] of [[4, 36 + pcm.length], [16, 16], [24, rate], [28, rate * 2], [40, pcm.length]]) v.setUint32(o, n, true);
  for (const [o, n] of [[20, 1], [22, 1], [32, 2], [34, 16]]) v.setUint16(o, n, true);
  b.set(pcm, 44);
  return b;
}

/* ---------- ElevenLabs' voices ---------- */
const XI = "https://api.elevenlabs.io";
// Every voice in the person's account, with what their owner says about them. Also how a key is checked.
async function xiVoices(key) {
  const all = [];
  let next = "";
  for (let page = 0; page < 5; page++) {
    const j = await (await send(`${XI}/v2/voices?page_size=100${next ? "&next_page_token=" + encodeURIComponent(next) : ""}`, { headers: { "xi-api-key": key } })).json();
    for (const v of j.voices || []) all.push({ id: v.voice_id, name: String(v.name || v.voice_id), about: [...Object.values(v.labels || {}), v.description].filter(Boolean).join(", ").slice(0, 200), cloned: v.category === "cloned" });
    next = j.has_more && j.next_page_token;
    if (!next) break;
  }
  return all;
}
// Eleven v4 acts out a note in square brackets. If the account can't use it, the older model reads the plain text.
async function xiSay({ key, text, voice, act, lang, signal }) {
  const ask = (body) =>
    send(`${XI}/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, { headers: { "xi-api-key": key }, signal, body: { voice_settings: { stability: 0.4, similarity_boost: 0.8 }, ...body } });
  const res = await ask({ text: `[${act}] ${text}`, model_id: "eleven_v4", language_code: lang }).catch((e) => {
    if (![400, 403, 422].includes(e.status) || /permission|voice/.test(e.why)) throw e;
    return ask({ text, model_id: "eleven_multilingual_v2" });
  });
  return new Uint8Array(await res.arrayBuffer());
}

// Listing models checks a key without spending anything.
async function checkOpenai(key) {
  try {
    await send("https://api.openai.com/v1/models", { headers: openaiHeaders(key) });
  } catch (e) {
    if (e.status !== 403) throw e; // A restricted key may chat but not list models.
  }
}
const checkGemini = (key) => send(BASE + "?pageSize=1", { headers: { "x-goog-api-key": key } });

export const others = { openai: { ask: openai, check: checkOpenai }, gemini: { ask: gemini, check: checkGemini }, say: geminiSay, xiSay, xiVoices };
