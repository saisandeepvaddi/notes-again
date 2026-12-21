import NewNoteForm from "@/notes/new-note-form/NewNoteForm";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const newNoteSearchSchema = z.object({
  projectId: z.number().int().positive().optional().catch(undefined),
});

export const Route = createFileRoute("/notes/new")({
  validateSearch: newNoteSearchSchema,
  head: () => ({ meta: [{ title: "New note · Notes Again" }] }),
  component: NewNoteComponent,
});

function NewNoteComponent() {
  return <NewNoteForm />;
}
