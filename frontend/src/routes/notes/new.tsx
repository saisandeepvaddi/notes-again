import NewNoteForm from "@/notes/new-note-form/NewNoteForm";
import { DRAFT_ID, draftTarget } from "@/workspace/layout";
import { Workspace } from "@/workspace/Workspace";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const newNoteSearchSchema = z.object({
  projectId: z.number().int().positive().optional().catch(undefined),
  tab: z.string().regex(DRAFT_ID).optional().catch(undefined),
});

export const Route = createFileRoute("/notes/new")({
  validateSearch: newNoteSearchSchema,
  head: () => ({ meta: [{ title: "New note · Notes Again" }] }),
  component: NewNoteComponent,
});

function NewNoteComponent() {
  const { projectId, tab } = Route.useSearch();
  if (tab) return <Workspace routeTarget={draftTarget(tab)} />;
  return <NewNoteForm projectId={projectId} />;
}
