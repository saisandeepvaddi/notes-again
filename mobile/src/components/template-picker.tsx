import { findTemplatesProject } from "@web/notes/templates";
import { View } from "react-native";
import { useNotes, useProjects } from "@/api/notes";
import { ActionMenu } from "@/components/action-menu";
import { AppText } from "@/components/app-text";
import { Icon } from "@/components/icon";
import { useTheme } from "@/hooks/use-theme";
import { radius } from "@/theme";
import { noteTitle } from "@/utils/note-format";

function Templates({ projectId, onPick }: { projectId: number; onPick: (noteId: number) => void }) {
  const { colors } = useTheme();
  const query = useNotes({
    projectId,
    tagId: null,
    status: null,
    sort: "name",
    search: "",
  });
  const templates = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (templates.length === 0) return null;
  return (
    <View style={{ alignSelf: "flex-start" }}>
      <ActionMenu
        title="Start from a template"
        items={templates.map((note) => ({ id: String(note.id), title: noteTitle(note) }))}
        onSelect={(id) => onPick(Number(id))}
      >
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Start from a template"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 40,
            paddingHorizontal: 14,
            borderRadius: radius.full,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Icon ios="doc.on.doc" android="content_copy" size={16} color={colors.primary} />
          <AppText variant="label" tone="primary">
            Start from a template
          </AppText>
        </View>
      </ActionMenu>
    </View>
  );
}

export function TemplatePicker({ onPick }: { onPick: (noteId: number) => void }) {
  const { data: projects = [] } = useProjects();
  const folder = findTemplatesProject(projects);
  return folder ? <Templates projectId={folder.id} onPick={onPick} /> : null;
}
