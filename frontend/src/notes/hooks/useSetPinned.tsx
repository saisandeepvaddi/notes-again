import { toast } from "@/components/ui/toast";
import { patchFetcher } from "@/utils/fetchers";
import { useMutation } from "@tanstack/react-query";

export function useSetPinned(noteId: number) {
  return useMutation({
    mutationKey: ["set-pinned", noteId],
    mutationFn: (pinned: boolean) =>
      patchFetcher(`/notes/${noteId}/pinned`)(JSON.stringify({ pinned })),
    onError(error) {
      toast.add({
        type: "error",
        priority: "high",
        description: error instanceof Error ? error.message : "Couldn't change the pin",
      });
    },
    onSettled(_data, _error, _vars, _result, context) {
      context.client.invalidateQueries({ queryKey: ["notes"] });
      context.client.invalidateQueries({ queryKey: ["due-notes"] });
    },
  });
}
