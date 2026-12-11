import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { getFetcher } from "@/utils/fetchers";
import { PushPinIcon, PushPinSlashIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { useSetPinned } from "./hooks/useSetPinned";
import { NotePageSchema, type NoteItem } from "./new-note-form/types";
import { noteTitleText } from "./NoteTitle";

function PinnedNote({ note, active }: { note: NoteItem; active: boolean }) {
  const { mutate: setPinned } = useSetPinned(note.id);
  const title = noteTitleText(note.name).trim() || "Untitled";
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        title={title}
        render={<Link to="/notes/$noteId" params={{ noteId: String(note.id) }} />}
      >
        <PushPinIcon />
        <span>{title}</span>
      </SidebarMenuButton>
      <SidebarMenuAction showOnHover title={`Unpin ${title}`} onClick={() => setPinned(false)}>
        <PushPinSlashIcon />
      </SidebarMenuAction>
    </SidebarMenuItem>
  );
}

export function PinnedSidebarSection() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { data } = useQuery({
    queryKey: ["notes", "pinned"],
    queryFn: () =>
      getFetcher("/notes/list?pinned=true&sort=name&order=asc&limit=50")().then((page) =>
        NotePageSchema.parse(page),
      ),
  });
  const notes = data?.items ?? [];
  if (notes.length === 0) return null;
  return (
    <>
      <SidebarGroup>
        <SidebarGroupLabel>Pinned</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            {notes.map((note) => (
              <PinnedNote key={note.id} note={note} active={pathname === `/notes/${note.id}`} />
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
      <SidebarSeparator />
    </>
  );
}
