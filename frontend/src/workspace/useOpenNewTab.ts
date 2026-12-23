import { useNavigate } from "@tanstack/react-router";
import { useNewNoteSearch } from "@/notes/useNewNoteSearch";
import { newDraftId } from "./layout";
import { workspace } from "./store";

export function useOpenNewTab() {
  const navigate = useNavigate();
  const { projectId } = useNewNoteSearch();
  return () => {
    const tab = newDraftId();
    workspace.openDraft(tab, projectId);
    void navigate({ to: "/notes/new", search: { tab } });
  };
}
