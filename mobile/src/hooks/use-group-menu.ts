import { Alert } from "react-native";
import { type GroupAction, type GroupKind, useDeleteGroup, useGroupAction } from "@/api/library";
import type { MenuItem } from "@/components/action-menu";
import { errorText, type Group } from "@/utils/groups";

export function useGroupMenu(kind: GroupKind, group: Group, onDeleted?: () => void) {
  const groupAction = useGroupAction();
  const deleteGroup = useDeleteGroup();
  const busy = groupAction.isPending || deleteGroup.isPending;
  const label = kind === "projects" ? group.name : `#${group.name}`;
  const noun = kind === "projects" ? "project" : "tag";

  const run = (action: GroupAction) =>
    void groupAction
      .mutateAsync({ kind, id: group.id, action })
      .catch((error: unknown) => Alert.alert("Couldn’t do that", errorText(error)));

  const remove = (deleteNotes: boolean) =>
    void deleteGroup
      .mutateAsync({ kind, id: group.id, deleteNotes })
      .then(() => onDeleted?.())
      .catch((error: unknown) => Alert.alert(`Couldn’t delete the ${noun}`, errorText(error)));

  const confirmDelete = () =>
    Alert.alert(
      `Delete ${label}?`,
      group.note_count > 0
        ? `Its ${group.note_count === 1 ? "note" : `${group.note_count} notes`} can stay, or go to the trash with it.`
        : undefined,
      [
        { text: "Cancel", style: "cancel" },
        ...(group.note_count > 0
          ? [
              { text: "Delete, keep notes", onPress: () => remove(false) },
              {
                text: "Delete with notes",
                style: "destructive" as const,
                onPress: () => remove(true),
              },
            ]
          : [{ text: "Delete", style: "destructive" as const, onPress: () => remove(false) }]),
      ],
    );

  const active = group.note_count - group.paused_count - group.note_only_count;
  const reviewing = group.note_count - group.note_only_count;
  const items: MenuItem[] = [
    ...(active > 0 || (kind === "projects" && !group.paused)
      ? [{ id: "pause", title: "Pause reviews" }]
      : []),
    ...(group.paused_count > 0 || group.paused ? [{ id: "resume", title: "Resume reviews" }] : []),
    ...(reviewing > 0 ? [{ id: "remove-from-review", title: "Remove from review" }] : []),
    ...(group.note_only_count > 0 ? [{ id: "add-to-review", title: "Add to review" }] : []),
    { id: "delete", title: `Delete ${noun}…`, destructive: true },
  ];

  const select = (id: string) => (id === "delete" ? confirmDelete() : run(id as GroupAction));
  return { label, noun, items, select, busy };
}
