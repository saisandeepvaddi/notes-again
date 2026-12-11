import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import {
  AiConfigSchema,
  CatalogSchema,
  configBody,
  type AiConfigInput,
  type AiConfigView,
  type CatalogProvider,
} from "@web/discussion/catalog";
import { api } from "@/api/client";

const KEY = ["ai-config"];
const LEGACY_KEY = "notes-again.discussion.v1";
const LegacySchema = z.object({
  provider: z.enum(["openai", "anthropic"]),
  model: z.string().min(1),
  apiKey: z.string().min(1),
});

const setEnabled = (enabled: boolean) =>
  api(AiConfigSchema, "/ai/enabled", { method: "PUT", body: { enabled } });

async function moveSavedKey(view: AiConfigView) {
  const raw = await SecureStore.getItemAsync(LEGACY_KEY);
  if (!raw) return view;
  let next = view;
  const old = LegacySchema.safeParse(JSON.parse(raw));
  if (old.success && !view.configured) {
    next = await api(AiConfigSchema, "/ai/config", {
      method: "PUT",
      body: {
        provider: old.data.provider,
        model: old.data.model,
        api_key: old.data.apiKey,
        source: old.data.provider,
      },
    });
    next = await setEnabled(true);
  }
  await SecureStore.deleteItemAsync(LEGACY_KEY);
  return next;
}

export function useAiConfig() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => moveSavedKey(await api(AiConfigSchema, "/ai/config")),
  });
}

export function useAiCatalog(enabled: boolean) {
  return useQuery({
    queryKey: ["ai-catalog"],
    enabled,
    staleTime: 60 * 60 * 1000,
    queryFn: () => api(CatalogSchema, "/ai/catalog"),
  });
}

function useAiMutation<Input>(mutationFn: (input: Input) => Promise<AiConfigView>) {
  const client = useQueryClient();
  return useMutation({ mutationFn, onSuccess: (view) => client.setQueryData(KEY, view) });
}

export const useSetAiEnabled = () => useAiMutation(setEnabled);

export const useSaveAiConfig = () =>
  useAiMutation((input: AiConfigInput & { provider: CatalogProvider | undefined }) =>
    api(AiConfigSchema, "/ai/config", { method: "PUT", body: configBody(input, input.provider) }),
  );

export const useForgetAiConfig = () =>
  useAiMutation(() => api(AiConfigSchema, "/ai/config", { method: "DELETE" }));

export const useTestAiConfig = () =>
  useMutation({ mutationFn: () => api(z.unknown(), "/ai/test", { method: "POST" }) });
