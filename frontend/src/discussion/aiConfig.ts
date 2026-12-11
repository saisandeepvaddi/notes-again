import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AiConfigSchema as ViewSchema,
  CatalogSchema,
  configBody,
  type AiConfigInput,
  type CatalogProvider,
} from "./catalog";

export { providerLabel } from "./catalog";
import { deleteFetcher, getFetcher, postFetcher, putFetcher } from "@/utils/fetchers";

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
    mutationFn: async (input: AiConfigInput & { provider: CatalogProvider | undefined }) =>
      putFetcher("/ai/config")(JSON.stringify(configBody(input, input.provider))).then((v) =>
        ViewSchema.parse(v),
      ),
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

export function useAiCatalog(enabled: boolean) {
  return useQuery({
    queryKey: ["ai-catalog"],
    enabled,
    staleTime: 60 * 60 * 1000,
    queryFn: ({ signal }) =>
      getFetcher("/ai/catalog", { signal })().then((v) => CatalogSchema.parse(v)),
  });
}
