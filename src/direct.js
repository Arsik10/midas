// Talks to Claude straight from the app, with the person's own API key. ChatGPT and Gemini are in others.js.
// Only the sweat edition has this: the simple one has no AI, and on claude.ai Claude answers through the page itself.
import Anthropic from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { others } from "./others.js";

const client = (key) => new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });

// Haiku has no server-side fallback model; the others retry a declined request on another Claude model.
const fallback = (model) =>
  model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };

function explain(error) {
  if (error instanceof Anthropic.APIUserAbortError) return { code: "cancelled", message: "" };
  if (error instanceof Anthropic.AuthenticationError) return { code: "bad_key", message: error.message };
  if (error instanceof Anthropic.PermissionDeniedError) return { code: "bad_key", message: error.message };
  if (error instanceof Anthropic.RateLimitError) return { code: "rate_limited", message: error.message };
  if (error instanceof Anthropic.APIConnectionError) return { code: "offline", message: error.message };
  if (error instanceof Anthropic.APIError)
    return { code: "upstream_error", message: error.error?.error?.message || error.message };
  return { code: error?.code || "upstream_error", message: String(error?.message || error) };
}

async function ask({ key, model, stable, live, messages, tools = [], onText, signal, effort = "low" }) {
  const params = {
    model,
    max_tokens: 16000,
    // The rules and tools never change between turns, so they are cached; today's data follows them.
    system: [
      { type: "text", text: stable, cache_control: { type: "ephemeral" } },
      ...(live ? [{ type: "text", text: live }] : []),
    ],
    messages,
    output_config: { effort },
    ...fallback(model),
  };
  let before = "";
  const watch = (stream) => {
    let now = "";
    stream.on("text", (delta) => {
      now += delta;
      onText?.({ text: before + now });
    });
    return stream.finalMessage().then((message) => {
      if (message.stop_reason === "refusal") throw { code: "refused", message: "" };
      if (now) before += now + "\n\n";
      return message;
    });
  };
  try {
    let last;
    if (tools.length) {
      const runner = client(key).beta.messages.toolRunner(
        {
          ...params,
          stream: true,
          max_iterations: 8,
          thread: false, // Send the whole conversation each time, so none of it is kept on the server.
          tools: tools.map((t) =>
            betaTool({
              name: t.name,
              description: t.description,
              inputSchema: t.inputSchema,
              run: async (input) => JSON.stringify(await t.execute(input)),
            }),
          ),
        },
        { signal },
      );
      for await (const stream of runner) last = await watch(stream);
    } else {
      last = await watch(client(key).beta.messages.stream(params, { signal }));
    }
    return { text: before.trim(), model: last?.model };
  } catch (error) {
    throw { ...explain(error), text: before.trim() };
  }
}

// Checks a key without spending tokens.
async function check(key) {
  try {
    await client(key).models.list({ limit: 1 });
  } catch (error) {
    throw explain(error);
  }
}

const all = { claude: { ask, check }, ...others };
window.MidasDirect = { say: others.say, xiSay: others.xiSay, xiVoices: others.xiVoices, ask: ({ provider, ...o }) => all[provider].ask(o), check: (provider, key) => all[provider].check(key) };
