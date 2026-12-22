import { Input } from "@/components/ui/input";
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { toast } from "@/components/ui/toast";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { FolderIcon, PlusIcon, RepeatIcon, TrashIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useCreateProject } from "../hooks/useCreateProject";
import { useProjects } from "../hooks/useProjects";
import { DeleteGroupDialog } from "../organize/DeleteGroupDialog";

export function ProjectsSidebarSection() {
  const { data: projects = [] } = useProjects();
  const { mutateAsync: createProject, isPending } = useCreateProject();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const activeProjectId = useRouterState({
    select: (state) => (state.location.search as { projectId?: number }).projectId,
  });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  async function submit() {
    const trimmed = name.trim();
    setName("");
    setCreating(false);
    if (!trimmed) {
      return;
    }
    try {
      await createProject(trimmed);
    } catch (error) {
      toast.add({
        type: "error",
        priority: "high",
        description: error instanceof Error ? error.message : "Failed to create project",
      });
    }
  }

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Projects</SidebarGroupLabel>
      <SidebarGroupAction title="New project" onClick={() => setCreating(true)}>
        <PlusIcon />
      </SidebarGroupAction>
      <SidebarGroupContent>
        <SidebarMenu>
          {projects.map((project) => (
            <SidebarMenuItem key={project.id}>
              <ContextMenu>
                <ContextMenuTrigger className="contents">
                  <SidebarMenuButton
                    isActive={pathname === "/notes" && activeProjectId === project.id}
                    render={<Link to="/notes" search={{ projectId: project.id }} />}
                  >
                    <FolderIcon />
                    <span>{project.name}</span>
                  </SidebarMenuButton>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem
                    onClick={() =>
                      void navigate({ to: "/notes/new", search: { projectId: project.id } })
                    }
                  >
                    <PlusIcon /> New note in {project.name}
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() =>
                      void navigate({ to: "/review", search: { projectId: project.id } })
                    }
                  >
                    <RepeatIcon /> Review {project.name}
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
              <DeleteGroupDialog
                kind="project"
                id={project.id}
                name={project.name}
                noteCount={project.note_count}
                trigger={
                  <SidebarMenuAction showOnHover title={`Delete ${project.name}`}>
                    <TrashIcon />
                  </SidebarMenuAction>
                }
              />
            </SidebarMenuItem>
          ))}
          {creating && (
            <SidebarMenuItem className="px-1">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                <Input
                  autoFocus
                  placeholder="Project name"
                  value={name}
                  disabled={isPending}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => void submit()}
                />
              </form>
            </SidebarMenuItem>
          )}
          {projects.length === 0 && !creating && (
            <p className="px-2 text-xs text-muted-foreground">No projects yet</p>
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
