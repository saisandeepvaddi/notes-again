import { useNavigate } from "@tanstack/react-router";
import { lastNotesSearch } from "@/notes/notes-list/notesSearch";
import type { Target } from "./layout";

export function useGoto() {
  const navigate = useNavigate();
  return (target: Target | null, replace = false) => {
    if (target === null) void navigate({ to: "/notes", search: lastNotesSearch(), replace });
    else if (target.kind === "note")
      void navigate({ to: "/notes/$noteId", params: { noteId: String(target.noteId) }, replace });
    else if (target.kind === "file")
      void navigate({ to: "/file", search: { path: target.path }, replace });
    else void navigate({ to: "/notes/new", search: { tab: target.draftId }, replace });
  };
}
