import { DIFFICULTY_OPTIONS } from "@web/notes/difficulty";
import { type NamedFilter, suggestFilters } from "@web/notes/filterSuggestions";
import type { Difficulty, NoteItem } from "@web/notes/new-note-form/types";
import { REVIEW_STATUS_LABELS } from "@web/notes/reviewStatus";
import { Stack, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Alert, FlatList, RefreshControl, View } from "react-native";
import type { SearchBarCommands } from "react-native-screens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type BulkChange, useBulkChange } from "@/api/library";
import { useNotes, useProjects, useTags } from "@/api/notes";
import { ActionMenu, type MenuItem } from "@/components/action-menu";
import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { HeaderButton } from "@/components/header-button";
import { HeaderTextButton } from "@/components/header-text-button";
import { NoteRow } from "@/components/note-row";
import { ErrorState, LoadingState, MessageState } from "@/components/screen-state";
import { useDebounced } from "@/hooks/use-debounced";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { useTheme } from "@/hooks/use-theme";
import { fonts, radius, space } from "@/theme";
import { ActiveFilters, FilterSuggestions } from "./filter-rows";
import { FilterSheet, type ListFilters } from "./filter-sheet";

const DEFAULT_FILTERS: ListFilters = { projectId: null, tagId: null, status: null, sort: "due" };

function useNamedFilters() {
  const { data: projects = [] } = useProjects();
  const { data: tags = [] } = useTags();
  const statuses: NamedFilter[] = (["active", "paused", "note-only"] as const).map((status) => ({
    kind: "status",
    value: status,
    name: REVIEW_STATUS_LABELS[status],
  }));
  const named: NamedFilter[] = [
    ...projects.map((project) => ({
      kind: "project" as const,
      value: project.id,
      name: project.name,
    })),
    ...tags
      .filter((tag) => !tag.is_difficulty)
      .map((tag) => ({ kind: "tag" as const, value: tag.id, name: tag.name })),
    ...statuses,
  ];
  const used = named.filter((filter) => {
    if (filter.kind === "status") return true;
    const group = filter.kind === "project" ? projects : tags;
    return (group.find((item) => item.id === filter.value)?.note_count ?? 0) > 0;
  });
  return { named, used };
}

const FIELD = { project: "projectId", tag: "tagId", status: "status" } as const;

const applied = (filters: ListFilters, filter: NamedFilter) =>
  filters[FIELD[filter.kind]] === filter.value;

const NO_PROJECT_ID = "project:none";

function SelectionBar({ selected, onDone }: { selected: number[]; onDone: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { data: projects = [] } = useProjects();
  const bulk = useBulkChange();
  const count = selected.length;

  const apply = (change: BulkChange) =>
    void bulk
      .mutateAsync({ noteIds: selected, change })
      .then(onDone)
      .catch((error: unknown) =>
        Alert.alert(
          "Couldn’t change those notes",
          error instanceof Error ? error.message : "Something went wrong",
        ),
      );

  const items: MenuItem[] = [
    {
      id: "project",
      title: "Move to project",
      children: [
        { id: NO_PROJECT_ID, title: "No project" },
        ...projects.map((project) => ({ id: `project:${project.id}`, title: project.name })),
      ],
    },
    {
      id: "difficulty",
      title: "Set difficulty",
      children: DIFFICULTY_OPTIONS.map((option) => ({
        id: `difficulty:${option.value}`,
        title: option.label,
      })),
    },
    { id: "pause", title: "Pause reviews" },
    { id: "resume", title: "Resume reviews" },
    { id: "remove-from-review", title: "Remove from review" },
    { id: "add-to-review", title: "Add to review" },
    { id: "delete", title: "Move to trash", destructive: true },
  ];

  const select = (id: string) => {
    if (id === NO_PROJECT_ID) return apply({ action: "project", projectId: null });
    if (id.startsWith("project:")) {
      return apply({ action: "project", projectId: Number(id.slice("project:".length)) });
    }
    if (id.startsWith("difficulty:")) {
      return apply({
        action: "difficulty",
        difficulty: id.slice("difficulty:".length) as Difficulty,
      });
    }
    if (id === "delete") {
      return Alert.alert(
        `Move ${count} ${count === 1 ? "note" : "notes"} to the trash?`,
        "You can restore them from Trash in Settings.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Move to trash",
            style: "destructive",
            onPress: () => apply({ action: "delete" }),
          },
        ],
      );
    }
    apply({ action: id as "pause" | "resume" | "remove-from-review" | "add-to-review" });
  };

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: space.gutter,
        paddingTop: 12,
        paddingBottom: Math.max(insets.bottom, 12),
        backgroundColor: colors.shelf,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      <AppText variant="label" style={{ flex: 1 }}>
        {count === 0 ? "Tap notes to select them" : `${count} selected`}
      </AppText>
      {count > 0 ? (
        <ActionMenu title={`${count} selected`} items={items} onSelect={select}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel="Actions for the selected notes"
            style={{
              minHeight: 40,
              paddingHorizontal: 16,
              justifyContent: "center",
              borderRadius: radius.md,
              borderCurve: "continuous",
              backgroundColor: colors.primary,
              opacity: bulk.isPending ? 0.6 : 1,
            }}
          >
            <AppText
              style={{
                color: colors.primaryForeground,
                fontFamily: fonts.sansSemibold,
                fontSize: 15,
              }}
            >
              {bulk.isPending ? "Working…" : "Actions"}
            </AppText>
          </View>
        </ActionMenu>
      ) : null}
    </View>
  );
}

export function NotesScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<ListFilters>(DEFAULT_FILTERS);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [filtering, setFiltering] = useState(false);
  const searchBar = useRef<SearchBarCommands>(null);
  const { named, used } = useNamedFilters();
  const debouncedSearch = useDebounced(search);
  const query = useNotes({ ...filters, search: debouncedSearch });
  const pull = usePullRefresh(query.refetch);
  const notes = query.data?.pages.flatMap((page) => page.items) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const filtered =
    debouncedSearch.trim() !== "" ||
    filters.projectId !== null ||
    filters.tagId !== null ||
    filters.status !== null;
  const active = named.filter((filter) => applied(filters, filter));
  const suggestions = suggestFilters(
    search,
    used.filter((filter) => !applied(filters, filter)),
  );

  const pick = (filter: NamedFilter) => {
    setFilters({ ...filters, [FIELD[filter.kind]]: filter.value });
    setSearch("");
    searchBar.current?.clearText();
  };

  const toggle = (id: number) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  const stopSelecting = () => {
    setSelecting(false);
    setSelected([]);
  };

  const clear = () => {
    setSearch("");
    searchBar.current?.clearText();
    setFilters({ ...DEFAULT_FILTERS, sort: filters.sort });
  };

  return (
    <>
      <Stack.SearchBar
        ref={searchBar}
        placeholder="Search notes, tags, projects"
        hideNavigationBar={false}
        onChangeText={(event) => setSearch(event.nativeEvent.text)}
        onCancelButtonPress={() => setSearch("")}
        autoCapitalize="none"
        tintColor={colors.primary}
        textColor={colors.foreground}
        hideWhenScrolling={false}
      />
      <Stack.Screen
        options={{
          headerLeft: () => (
            <HeaderTextButton
              label={selecting ? "Done" : "Select"}
              prominent={selecting}
              disabled={!selecting && notes.length === 0}
              onPress={selecting ? stopSelecting : () => setSelecting(true)}
            />
          ),
          headerRight: selecting
            ? undefined
            : () => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <HeaderButton
                    ios={
                      active.length > 0
                        ? "line.3.horizontal.decrease.circle.fill"
                        : "line.3.horizontal.decrease.circle"
                    }
                    android="filter_list"
                    label={active.length > 0 ? `Filters, ${active.length} on` : "Filters"}
                    onPress={() => setFiltering(true)}
                  />
                  <HeaderButton
                    ios="square.and.pencil"
                    android="edit_square"
                    label="New note"
                    onPress={() => router.push("/new-note")}
                  />
                </View>
              ),
        }}
      />
      <FlatList<NoteItem>
        style={{ flex: 1 }}
        data={notes}
        keyExtractor={(note) => String(note.id)}
        extraData={selecting ? selected : null}
        renderItem={({ item }) =>
          selecting ? (
            <NoteRow note={item} selected={selected.includes(item.id)} onToggle={toggle} />
          ) : (
            <NoteRow note={item} />
          )
        }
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
          <View style={{ gap: 12, marginBottom: 2 }}>
            {active.length > 0 ? (
              <ActiveFilters
                filters={active}
                onRemove={(filter) => setFilters({ ...filters, [FIELD[filter.kind]]: null })}
              />
            ) : null}
            {suggestions.length > 0 ? (
              <FilterSuggestions suggestions={suggestions} onPick={pick} />
            ) : null}
            {query.data && total > 0 ? (
              <AppText variant="caption" tone="muted">
                {total.toLocaleString()} {total === 1 ? "note" : "notes"}
              </AppText>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          suggestions.length > 0 ? null : query.data ? (
            filtered ? (
              <MessageState
                title="No matching notes"
                message="Try a different search or filter."
                action={
                  <Button variant="outline" size="sm" onPress={clear}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <MessageState
                title="No notes yet"
                message="Write your first note and it’ll come back for review on schedule."
                action={
                  <Button size="sm" onPress={() => router.push("/new-note")}>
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
      {selecting ? <SelectionBar selected={selected} onDone={stopSelecting} /> : null}
      <FilterSheet
        visible={filtering}
        filters={filters}
        total={query.data && !query.isPlaceholderData ? total : null}
        onChange={setFilters}
        onReset={() => setFilters(DEFAULT_FILTERS)}
        onClose={() => setFiltering(false)}
      />
    </>
  );
}
