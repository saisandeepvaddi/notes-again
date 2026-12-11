import { z } from "zod";

export const CUSTOM = "compatible";

export const CatalogSchema = z.object({
  providers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      wire: z.enum(["openai", "anthropic", "responses"]),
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
  provider: z.enum(["openai", "anthropic", "responses"]).optional(),
  model: z.string().optional(),
  base_url: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  has_key: z.boolean().optional(),
  account: z.string().nullable().optional(),
  signed_out: z.boolean().optional(),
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
        : view.provider === "responses"
          ? "ChatGPT"
          : "OpenAI";

export const CHATGPT = "chatgpt";

export const SIGN_INS = [
  { service: CHATGPT, label: "Continue with ChatGPT" },
  { service: "openrouter", label: "Sign in with OpenRouter" },
] as const;
export type SignInService = (typeof SIGN_INS)[number]["service"];

export const SIGN_IN_HEADING = "Sign in with an account";

export const formHeading = (choice: string) =>
  choice === CHATGPT ? "Your ChatGPT plan" : "Or use an API key";

export const SIGN_IN_NOTE =
  "No key to type. ChatGPT uses your Plus or Pro plan; OpenRouter bills your OpenRouter credits and offers models from many companies, Claude included. Anthropic does not let other apps use a Claude subscription.";

export const SignInStartSchema = z.object({ attempt: z.string(), url: z.string() });
export const SignInStatusSchema = z.object({
  status: z.enum(["pending", "done", "error"]),
  message: z.string().optional(),
});

export const canSignIn = (service: SignInService, origin: string) => {
  const match = /^(https?):\/\/([^/:]+)/i.exec(origin);
  if (!match) return false;
  const local = match[2] === "127.0.0.1" || match[2] === "localhost";
  return service === CHATGPT ? local && match[1] === "http" : local || match[1] === "https";
};

export async function waitForSignIn(
  check: () => Promise<z.infer<typeof SignInStatusSchema>>,
  cancelled: () => boolean,
  pause: () => Promise<unknown> = () => new Promise((resolve) => setTimeout(resolve, 1500)),
) {
  for (let attempt = 0; attempt < 400 && !cancelled(); attempt += 1) {
    await pause();
    const result = await check().catch(() => ({ status: "pending" as const, message: undefined }));
    if (result.status === "done") return true;
    if (result.status === "error") throw new Error(result.message ?? "Sign-in did not finish.");
  }
  return false;
}
