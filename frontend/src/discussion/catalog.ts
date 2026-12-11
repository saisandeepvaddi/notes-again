import { z } from "zod";

export const CUSTOM = "compatible";

export const CatalogSchema = z.object({
  providers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      wire: z.enum(["openai", "anthropic"]),
      base_url: z.string().nullable(),
      doc: z.string().nullable(),
      models: z.array(
        z.object({ id: z.string(), name: z.string(), released: z.string().nullable() }),
      ),
    }),
  ),
  updated_at: z.string().nullable(),
});
export type Catalog = z.infer<typeof CatalogSchema>;
export type CatalogProvider = Catalog["providers"][number];

export const AiConfigSchema = z.object({
  enabled: z.boolean().default(false),
  configured: z.boolean(),
  provider: z.enum(["openai", "anthropic"]).optional(),
  model: z.string().optional(),
  base_url: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  has_key: z.boolean().optional(),
});
export type AiConfigView = z.infer<typeof AiConfigSchema>;

export interface AiConfigInput {
  choice: string;
  model: string;
  baseUrl: string;
  apiKey: string;
}

export const EMPTY_INPUT: AiConfigInput = { choice: "openai", model: "", baseUrl: "", apiKey: "" };

export const choiceOf = (view: AiConfigView) =>
  view.source ?? (view.base_url ? CUSTOM : (view.provider ?? "openai"));

export const inputFor = (view: AiConfigView): AiConfigInput => ({
  choice: choiceOf(view),
  model: view.model ?? "",
  baseUrl: view.base_url ?? "",
  apiKey: "",
});

export const switchProvider = (choice: string): AiConfigInput => ({
  choice,
  model: "",
  baseUrl: choice === CUSTOM ? "http://localhost:11434/v1" : "",
  apiKey: "",
});

export const providerOptions = (catalog: Catalog | undefined) => [
  ...(catalog?.providers.map((provider) => ({ value: provider.id, label: provider.name })) ?? []),
  { value: CUSTOM, label: "Other OpenAI-compatible server" },
];

export const modelOptions = (provider: CatalogProvider | undefined) =>
  provider?.models.map((model) => ({ value: model.id, label: model.name, detail: model.id })) ?? [];

export function configBody(input: AiConfigInput, provider: CatalogProvider | undefined) {
  if (input.choice !== CUSTOM && !provider)
    throw new Error("The provider list has not loaded yet. Try again in a moment.");
  if (!input.model.trim()) throw new Error("Choose a model.");
  return {
    provider: provider?.wire ?? "openai",
    model: input.model.trim(),
    base_url: provider ? provider.base_url : input.baseUrl.trim(),
    api_key: input.apiKey.trim() || null,
    source: input.choice,
  };
}

export const providerLabel = (view: AiConfigView | undefined) =>
  !view?.configured
    ? "your provider"
    : view.base_url
      ? (/^[a-z]+:\/\/([^/]+)/i.exec(view.base_url)?.[1] ?? view.base_url)
      : view.provider === "anthropic"
        ? "Anthropic"
        : "OpenAI";
