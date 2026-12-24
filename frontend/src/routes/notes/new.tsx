import NewNoteForm from "@/notes/new-note-form/NewNoteForm";
import { draftHasWriting } from "@/notes/new-note-form/draftTabs";
import { DRAFT_ID, draftTarget, findTarget } from "@/workspace/layout";
import { workspace } from "@/workspace/store";
import { Workspace } from "@/workspace/Workspace";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";

const newNoteSearchSchema = z.object({
  projectId: z.number().int().positive().optional().catch(undefined),
  tab: z.string().regex(DRAFT_ID).optional().catch(undefined),
});

export const Route = createFileRoute("/notes/new")({
  validateSearch: newNoteSearchSchema,
  beforeLoad: ({ search: { tab } }) => {
    if (tab && !findTarget(workspace.get(), draftTarget(tab)) && !draftHasWriting(tab))
      throw redirect({ to: "/notes", replace: true });
  },
  head: () => ({ meta: [{ title: "New note · Notes Again" }] }),
  component: NewNoteComponent,
});

function NewNoteComponent() {
  const { projectId, tab } = Route.useSearch();
  if (tab) return <Workspace routeTarget={draftTarget(tab)} />;
  return <NewNoteForm projectId={projectId} />;
}
