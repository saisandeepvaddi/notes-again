import { getFetcher } from "@/utils/fetchers";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { NotePageSchema } from "../new-note-form/types";

export const DUE_BATCH_SIZE = 25;

export const dueNotesQuery = (projectId?: number | null) => ({
  queryKey: projectId ? ["due-notes", { projectId }] : ["due-notes"],
  queryFn: () =>
    getFetcher(`/notes/due?limit=${DUE_BATCH_SIZE}${projectId ? `&project_id=${projectId}` : ""}`)()
      .then((page) => NotePageSchema.parse(page))
      .catch((error) => {
        console.error("Due notes parse error: ", error);
        throw new Error("Invalid notes format received");
      }),
});

export function useDueNotes(projectId?: number | null) {
  return useSuspenseQuery(dueNotesQuery(projectId));
}

export function useDueCount(projectId?: number | null) {
  return useQuery({ ...dueNotesQuery(projectId), select: (page) => page.total });
}
