import type { NoteItem } from "@web/notes/new-note-form/types";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { NOTES_SORTS, type NotesSort, useDueCount, useNotes, useProjects } from "@/api/notes";
import { ActionMenu, type MenuItem } from "@/components/action-menu";
import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { HeaderButton } from "@/components/header-button";
import { Icon } from "@/components/icon";
import { NoteRow } from "@/components/note-row";
import { ErrorState, LoadingState, MessageState } from "@/components/screen-state";
import { useDebounced } from "@/hooks/use-debounced";
import { useGroupMenu } from "@/hooks/use-group-menu";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { useTheme } from "@/hooks/use-theme";
import { space } from "@/theme";
import { type Group, groupCounts } from "@/utils/groups";

function ProjectNotes({ project }: { project: Group }) {
  const { colors } = useTheme();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<NotesSort>("due");
  const debouncedSearch = useDebounced(search);
  const query = useNotes({
    projectId: project.id,
    tagId: null,
    status: null,
    sort,
    search: debouncedSearch,
  });
  const pull = usePullRefresh(query.refetch);
  const notes = query.data?.pages.flatMap((page) => page.items) ?? [];
  const due = useDueCount(project.id).data ?? 0;
  const menu = useGroupMenu("projects", project, () => router.back());
  const newNote = () =>
    router.push({ pathname: "/new-note", params: { projectId: String(project.id) } });

  const items: MenuItem[] = [
    {
      id: "sort",
      title: "Sort by",
      children: NOTES_SORTS.filter((option) => option.value !== "project").map((option) => ({
        id: `sort:${option.value}`,
        title: option.label,
        checked: option.value === sort,
      })),
    },
    ...menu.items,
  ];

  return (
    <>
      <Stack.SearchBar
        placeholder={`Search ${project.name}`}
        onChangeText={(event) => setSearch(event.nativeEvent.text)}
        onCancelButtonPress={() => setSearch("")}
        autoCapitalize="none"
        tintColor={colors.primary}
        textColor={colors.foreground}
      />
      <Stack.Screen
        options={{
          title: project.name,
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <ActionMenu
                title={project.name}
                items={items}
                onSelect={(id) =>
                  id.startsWith("sort:")
                    ? setSort(id.slice("sort:".length) as NotesSort)
                    : menu.select(id)
                }
              >
                <View
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="Project actions"
                  style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon ios="ellipsis" android="more_vert" color={colors.primary} />
                </View>
              </ActionMenu>
              <HeaderButton
                ios="square.and.pencil"
                android="edit_square"
                label={`New note in ${project.name}`}
                onPress={newNote}
              />
            </View>
          ),
        }}
      />
      <FlatList<NoteItem>
        data={notes}
        keyExtractor={(note) => String(note.id)}
        renderItem={({ item }) => <NoteRow note={item} hideProject />}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: space.gutter, gap: 10, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        onEndReached={() =>
          query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()
        }
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <AppText variant="caption" tone="muted">
              {groupCounts(project)}
              {project.paused ? " · project paused" : ""}
            </AppText>
            {due > 0 ? (
              <Button
                haptic
                onPress={() =>
                  router.push({ pathname: "/review", params: { projectId: String(project.id) } })
                }
              >
                {`Review ${due.toLocaleString()} due`}
              </Button>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          query.data ? (
            debouncedSearch.trim() ? (
              <MessageState title="No matching notes" message="Try a different search." />
            ) : (
              <MessageState
                title="No notes here yet"
                message={`Write one, or move a note into ${project.name}.`}
                action={
                  <Button size="sm" onPress={newNote}>
                    Write a note
                  </Button>
                }
              />
            )
          ) : query.error ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : (
            <LoadingState />
          )
        }
        ListFooterComponent={
          query.isFetchingNextPage ? <LoadingState label="Loading more…" /> : null
        }
      />
    </>
  );
}

export function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const projects = useProjects();
  const project = projects.data?.find((item) => item.id === Number(id));
  if (project) return <ProjectNotes project={project} />;
  if (projects.error) {
    return <ErrorState error={projects.error} onRetry={() => void projects.refetch()} />;
  }
  return projects.data ? (
    <MessageState title="Project not found" message="It may have been deleted." />
  ) : (
    <LoadingState />
  );
}
