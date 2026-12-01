import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { deleteFetcher, getFetcher, postFetcher, putFetcher } from "@/utils/fetchers";
import type { ChatScope, Turn } from "./core";

const ScopeSchema = z
  .object({ kind: z.enum(["library", "project", "tag", "notes"]) })
  .loose()
  .nullable();
const SummarySchema = z.object({
  id: z.number(),
  title: z.string(),
  scope: ScopeSchema,
  updated_at: z.string(),
});
export type ThreadSummary = z.infer<typeof SummarySchema>;
const ThreadSchema = SummarySchema.extend({ turns: z.array(z.custom<Turn>()) });
export type Thread = z.infer<typeof ThreadSchema>;

const KEY = ["ai-threads"];

export const threadTitle = (turns: Turn[]) =>
  Array.from(turns[0]?.question.trim() ?? "")
    .slice(0, 80)
    .join("") || "Untitled chat";

export function useThreads() {
  return useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      getFetcher("/ai/threads", { signal })().then((rows) => z.array(SummarySchema).parse(rows)),
  });
}

export const fetchThread = (id: number) =>
  getFetcher(`/ai/threads/${id}`)().then((row) => ThreadSchema.parse(row));

export function useSaveThread() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: number | null; scope: ChatScope; turns: Turn[] }) => {
      const body = JSON.stringify({
        title: threadTitle(input.turns),
        scope: input.scope,
        turns: input.turns,
      });
      const saved =
        input.id === null
          ? await postFetcher("/ai/threads")(body)
          : await putFetcher(`/ai/threads/${input.id}`)(body);
      return z.object({ id: z.number() }).parse(saved).id;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteThread() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteFetcher(`/ai/threads/${id}`)(),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  });
}
