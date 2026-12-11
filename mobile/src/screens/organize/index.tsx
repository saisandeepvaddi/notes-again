import { useState } from "react";
import { Alert, FlatList, RefreshControl, useWindowDimensions, View } from "react-native";
import { type GroupKind, useDeleteUnusedTags } from "@/api/library";
import { useProjects, useTags } from "@/api/notes";
import { ActionMenu } from "@/components/action-menu";
import { AppText } from "@/components/app-text";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { NewProject } from "@/components/new-project";
import { ErrorState, LoadingState, MessageState } from "@/components/screen-state";
import { useGroupMenu } from "@/hooks/use-group-menu";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { useTheme } from "@/hooks/use-theme";
import { radius, space } from "@/theme";
import { errorText, type Group, groupCounts } from "@/utils/groups";

function GroupRow({ kind, group }: { kind: GroupKind; group: Group }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { label, noun, items, select, busy } = useGroupMenu(kind, group);

  return (
    <ActionMenu title={label} items={items} onSelect={select}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${groupCounts(group)}`}
        accessibilityHint={`Pause, resume or delete this ${noun}`}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          width: width - space.gutter * 2,
          minHeight: 56,
          backgroundColor: colors.card,
          borderRadius: radius.lg,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: colors.hairline,
          paddingHorizontal: 14,
          paddingVertical: 10,
          opacity: busy ? 0.5 : 1,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="label" style={{ fontSize: 15, lineHeight: 20 }} numberOfLines={1}>
            {label}
          </AppText>
          <AppText variant="caption" tone="muted">
            {groupCounts(group)}
          </AppText>
        </View>
        {group.paused ? <Badge label="Paused" /> : null}
      </View>
    </ActionMenu>
  );
}

function UnusedTags() {
  const deleteUnused = useDeleteUnusedTags();
  const confirm = () =>
    Alert.alert("Delete unused tags?", "Removes every tag that no note carries.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete unused",
        style: "destructive",
        onPress: () =>
          void deleteUnused
            .mutateAsync()
            .then((result) =>
              Alert.alert(
                result.tags_deleted === 0
                  ? "No unused tags"
                  : `Deleted ${result.tags_deleted} ${result.tags_deleted === 1 ? "tag" : "tags"}`,
              ),
            )
            .catch((error: unknown) => Alert.alert("Couldn’t delete tags", errorText(error))),
      },
    ]);
  return (
    <Button variant="outline" size="sm" onPress={confirm} loading={deleteUnused.isPending}>
      Delete unused tags
    </Button>
  );
}

export function OrganizeScreen() {
  const { colors } = useTheme();
  const [kind, setKind] = useState<GroupKind>("projects");
  const projects = useProjects();
  const tags = useTags();
  const query = kind === "projects" ? projects : tags;
  const pull = usePullRefresh(query.refetch);
  const groups: Group[] =
    kind === "projects"
      ? (projects.data ?? [])
      : (tags.data ?? []).filter((tag) => !tag.is_difficulty);

  return (
    <FlatList<Group>
      data={groups}
      keyExtractor={(group) => `${kind}-${group.id}`}
      renderItem={({ item }) => <GroupRow kind={kind} group={item} />}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.gutter, gap: 10, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 2 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Chip
              label="Projects"
              selected={kind === "projects"}
              onPress={() => setKind("projects")}
            />
            <Chip label="Tags" selected={kind === "tags"} onPress={() => setKind("tags")} />
          </View>
          {kind === "projects" ? <NewProject /> : <UnusedTags />}
          {groups.length > 0 ? (
            <AppText variant="caption" tone="muted">
              Tap a {kind === "projects" ? "project" : "tag"} to pause, resume or delete it.
            </AppText>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        query.data ? (
          <MessageState
            title={kind === "projects" ? "No projects yet" : "No tags yet"}
            message={
              kind === "projects"
                ? "Group notes into projects to review or pause them together."
                : "Add tags to notes from the note screen."
            }
          />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <LoadingState />
        )
      }
    />
  );
}
