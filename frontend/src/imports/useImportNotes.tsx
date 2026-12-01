import { getHeaders, getURL, postFetcher } from "@/utils/fetchers";
import { useMutation } from "@tanstack/react-query";
import { newNoteReviewFields, type ReviewStatus } from "@/notes/reviewStatus";
import { ImportResultSchema } from "./types";

interface ImportArgs {
  payload: unknown;
  perDay: number;
  defaultDeck: string;
  dryRun: boolean;
  status: ReviewStatus;
}

export function useImportNotes() {
  return useMutation({
    mutationKey: ["import-notes"],
    mutationFn: async ({ payload, perDay, defaultDeck, dryRun, status }: ImportArgs) => {
      const fetcher = postFetcher("/import/notes");
      const result = await fetcher(
        JSON.stringify({
          payload,
          per_day: perDay,
          default_deck: defaultDeck.trim() || null,
          tz_offset_minutes: new Date().getTimezoneOffset(),
          dry_run: dryRun,
          ...newNoteReviewFields(status),
        }),
      );
      return ImportResultSchema.parse(result);
    },
    onSettled(_data, _error, variables, _result, context) {
      if (variables.dryRun) {
        return;
      }
      for (const key of ["notes", "due-notes", "notes-calendar", "projects", "tags"]) {
        context.client.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

export async function importLibraryZip(file: File, perDay: number, dryRun: boolean) {
  const headers = await getHeaders({ "Content-Type": "application/zip" });
  const response = await fetch(`${getURL()}/import/files?dry_run=${dryRun}&per_day=${perDay}`, {
    method: "POST",
    headers,
    credentials: "include",
    body: file,
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? String((body as { detail: unknown }).detail)
        : `Import failed with ${response.status}`;
    throw new Error(detail);
  }
  return ImportResultSchema.parse(body);
}
