import { writeFileSync } from "node:fs";

const FEATURED = [
  "openrouter",
  "openai",
  "anthropic",
  "google",
  "xai",
  "mistral",
  "deepseek",
  "groq",
  "togetherai",
  "fireworks-ai",
  "cerebras",
  "moonshotai",
  "zai",
  "minimax",
  "alibaba",
  "nvidia",
  "huggingface",
  "ollama-cloud",
  "vercel",
  "lmstudio",
];

const source = await (await fetch("https://models.dev/api.json")).json();
const out = {};
for (const id of FEATURED) {
  const provider = source[id];
  if (!provider) continue;
  const models = {};
  for (const [key, model] of Object.entries(provider.models)) {
    if (model.status === "deprecated" || !model.tool_call) continue;
    models[key] = {
      name: model.name,
      release_date: model.release_date,
      tool_call: true,
      modalities: { output: model.modalities?.output },
    };
  }
  out[id] = {
    name: provider.name,
    npm: provider.npm,
    api: provider.api,
    doc: provider.doc,
    models,
  };
}
writeFileSync(
  new URL("../server/src/discussion/catalog-snapshot.json", import.meta.url),
  JSON.stringify(out) + "\n",
);
