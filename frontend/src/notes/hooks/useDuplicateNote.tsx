import { toast } from "@/components/ui/toast";
import { postFetcher } from "@/utils/fetchers";
import { useMutation } from "@tanstack/react-query";
import { NoteItemSchema } from "../new-note-form/types";

export type DuplicateMode = "copy" | "template" | "from-template";

export function useDuplicateNote() {
  return useMutation({
    mutationKey: ["duplicate-note"],
    mutationFn: async (input: {
      noteId: number;
      mode: DuplicateMode;
      projectId?: number | null;
    }) => {
      const body = JSON.stringify({ mode: input.mode, project_id: input.projectId ?? null });
      return NoteItemSchema.parse(await postFetcher(`/notes/${input.noteId}/duplicate`)(body));
    },
    onError(error) {
      toast.add({
        type: "error",
        priority: "high",
        description: error instanceof Error ? error.message : "Couldn't copy the note",
      });
    },
    onSettled(_data, _error, _vars, _result, context) {
      context.client.invalidateQueries({ queryKey: ["notes"] });
      context.client.invalidateQueries({ queryKey: ["due-notes"] });
      context.client.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
