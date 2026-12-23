import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getFetcher } from "@/utils/fetchers";
import { FilesIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useDuplicateNote } from "../hooks/useDuplicateNote";
import { useProjects } from "../hooks/useProjects";
import { noteTitleText } from "../NoteTitle";
import { findTemplatesProject } from "../templates";
import { NotePageSchema } from "./types";

interface Props {
  projectId: number | null;
  onCreated?: (noteId: number) => void;
}

export function TemplateMenu({ projectId, onCreated }: Props) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { data: projects = [] } = useProjects();
  const folder = findTemplatesProject(projects);
  const { mutateAsync: duplicate, isPending } = useDuplicateNote();
  const { data } = useQuery({
    queryKey: ["notes", "templates", folder?.id],
    enabled: Boolean(folder),
    queryFn: () =>
      getFetcher(`/notes/list?project_id=${folder?.id}&sort=name&order=asc&limit=100`)().then(
        (page) => NotePageSchema.parse(page),
      ),
  });
  const templates = data?.items ?? [];
  if (templates.length === 0) return null;

  const use = async (noteId: number) => {
    setOpen(false);
    const note = await duplicate({ noteId, mode: "from-template", projectId });
    if (onCreated) onCreated(note.id);
    else await navigate({ to: "/notes/$noteId", params: { noteId: String(note.id) } });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button type="button" size="sm" variant="ghost" disabled={isPending}>
            <FilesIcon /> Template
          </Button>
        }
      />
      <PopoverContent align="end" className="max-h-72 w-64 gap-0 overflow-y-auto p-1">
        {templates.map((template) => (
          <Button
            key={template.id}
            type="button"
            size="sm"
            variant="ghost"
            className="w-full justify-start"
            onClick={() => void use(template.id)}
          >
            <span className="truncate">{noteTitleText(template.name).trim() || "Untitled"}</span>
          </Button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
