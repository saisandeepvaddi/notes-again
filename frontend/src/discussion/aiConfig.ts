import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { deleteFetcher, getFetcher, postFetcher, putFetcher } from "@/utils/fetchers";

export const AI_PROVIDERS = [
  { value: "openai", label: "OpenAI", model: "gpt-4.1-mini" },
  { value: "anthropic", label: "Anthropic", model: "claude-haiku-4-5" },
  { value: "compatible", label: "OpenAI-compatible (local or other)", model: "" },
] as const;
export type AiProviderChoice = (typeof AI_PROVIDERS)[number]["value"];

const ViewSchema = z.object({
  enabled: z.boolean().default(false),
  configured: z.boolean(),
  provider: z.enum(["openai", "anthropic"]).optional(),
  model: z.string().optional(),
  base_url: z.string().nullable().optional(),
  has_key: z.boolean().optional(),
});
export type AiConfigView = z.infer<typeof ViewSchema>;

export const choiceOf = (view: AiConfigView): AiProviderChoice =>
  view.base_url ? "compatible" : (view.provider ?? "openai");

export const providerLabel = (view: AiConfigView | undefined) =>
  !view?.configured
    ? "your provider"
    : view.base_url
      ? new URL(view.base_url).host
      : view.provider === "anthropic"
        ? "Anthropic"
        : "OpenAI";

export interface AiConfigInput {
  choice: AiProviderChoice;
  model: string;
  baseUrl: string;
  apiKey: string;
}

const KEY = ["ai-config"];

export function useAiConfig() {
  return useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      getFetcher("/ai/config", { signal })().then((v) => ViewSchema.parse(v)),
  });
}

export function useSaveAiConfig() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AiConfigInput) =>
      putFetcher("/ai/config")(
        JSON.stringify({
          provider: input.choice === "anthropic" ? "anthropic" : "openai",
          model: input.model.trim(),
          base_url: input.choice === "compatible" ? input.baseUrl.trim() : null,
          api_key: input.apiKey.trim() || null,
        }),
      ).then((v) => ViewSchema.parse(v)),
    onSuccess: (view) => client.setQueryData(KEY, view),
  });
}

export function useAiEnabled(): boolean {
  return useAiConfig().data?.enabled === true;
}

export function useSetAiEnabled() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) =>
      putFetcher("/ai/enabled")(JSON.stringify({ enabled })).then((v) => ViewSchema.parse(v)),
    onSuccess: (view) => {
      client.setQueryData(KEY, view);
      void client.invalidateQueries({ queryKey: ["ai-threads"] });
    },
  });
}

export function useRemoveAiData() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => deleteFetcher("/ai/data")().then((v) => ViewSchema.parse(v)),
    onSuccess: (view) => {
      client.setQueryData(KEY, view);
      client.removeQueries({ queryKey: ["ai-threads"] });
    },
  });
}

export function useForgetAiConfig() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => deleteFetcher("/ai/config")(),
    onSuccess: (view) => client.setQueryData(KEY, ViewSchema.parse(view)),
  });
}

export function useTestAiConfig() {
  return useMutation({ mutationFn: () => postFetcher("/ai/test")() });
}
