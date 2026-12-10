import { REVIEW_STATUS_LABELS } from "@web/notes/reviewStatus";
import { useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NOTES_SORTS, type NotesFilters, useProjects, useTags } from "@/api/notes";
import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { HeaderTextButton } from "@/components/header-text-button";
import { Icon } from "@/components/icon";
import { TextField } from "@/components/text-field";
import { useTheme } from "@/hooks/use-theme";
import { space } from "@/theme";

export type ListFilters = Omit<NotesFilters, "search">;

const STATUSES = [null, "active", "paused", "note-only"] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <AppText variant="label" tone="muted">
        {title}
      </AppText>
      {children}
    </View>
  );
}

function Option({
  label,
  count,
  selected,
  onPress,
}: {
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${count} ${count === 1 ? "note" : "notes"}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 48,
        borderBottomWidth: 1,
        borderBottomColor: colors.hairline,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <AppText
        numberOfLines={1}
        tone={selected ? "primary" : undefined}
        style={{ flex: 1, fontSize: 17 }}
      >
        {label}
      </AppText>
      <AppText variant="caption" tone="muted" style={{ fontVariant: ["tabular-nums"] }}>
        {count.toLocaleString()}
      </AppText>
      <View style={{ width: 20 }}>
        {selected ? (
          <Icon ios="checkmark" android="check" size={18} color={colors.primary} />
        ) : null}
      </View>
    </Pressable>
  );
}

interface FilterSheetProps {
  visible: boolean;
  filters: ListFilters;
  total: number | null;
  onChange: (next: ListFilters) => void;
  onReset: () => void;
  onClose: () => void;
}

export function FilterSheet({
  visible,
  filters,
  total,
  onChange,
  onReset,
  onClose,
}: FilterSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { data: projects = [] } = useProjects();
  const { data: tags = [] } = useTags();
  const [find, setFind] = useState("");
  const needle = find.trim().toLowerCase().replace(/^#/, "");
  const matches = (name: string) => name.toLowerCase().includes(needle);
  const usedProjects = projects.filter(
    (project) => project.note_count > 0 || project.id === filters.projectId,
  );
  const usedTags = tags.filter(
    (tag) => !tag.is_difficulty && (tag.note_count > 0 || tag.id === filters.tagId),
  );
  const shownProjects = usedProjects.filter((project) => matches(project.name));
  const shownTags = usedTags.filter((tag) => matches(tag.name));
  const close = () => {
    setFind("");
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      onRequestClose={close}
    >
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: 56,
            paddingHorizontal: space.gutter,
            paddingTop: process.env.EXPO_OS === "ios" ? 0 : insets.top,
          }}
        >
          <HeaderTextButton label="Reset" onPress={onReset} />
          <AppText variant="heading" accessibilityRole="header">
            Filters
          </AppText>
          <HeaderTextButton label="Done" prominent onPress={close} />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ padding: space.gutter, gap: 24 }}
        >
          <Section title="Review">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {STATUSES.map((status) => (
                <Chip
                  key={status ?? "all"}
                  label={status ? REVIEW_STATUS_LABELS[status] : "All"}
                  selected={filters.status === status}
                  onPress={() => onChange({ ...filters, status })}
                />
              ))}
            </View>
          </Section>
          <Section title="Sort by">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {NOTES_SORTS.map((option) => (
                <Chip
                  key={option.value}
                  label={option.label}
                  selected={filters.sort === option.value}
                  onPress={() => onChange({ ...filters, sort: option.value })}
                />
              ))}
            </View>
          </Section>
          {usedProjects.length + usedTags.length > 0 ? (
            <TextField
              placeholder="Find a project or tag"
              accessibilityLabel="Find a project or tag"
              value={find}
              onChangeText={setFind}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="done"
            />
          ) : null}
          {shownProjects.length > 0 ? (
            <Section title="Project">
              <View>
                {shownProjects.map((project) => (
                  <Option
                    key={project.id}
                    label={project.name}
                    count={project.note_count}
                    selected={filters.projectId === project.id}
                    onPress={() =>
                      onChange({
                        ...filters,
                        projectId: filters.projectId === project.id ? null : project.id,
                      })
                    }
                  />
                ))}
              </View>
            </Section>
          ) : null}
          {shownTags.length > 0 ? (
            <Section title="Tag">
              <View>
                {shownTags.map((tag) => (
                  <Option
                    key={tag.id}
                    label={`#${tag.name}`}
                    count={tag.note_count}
                    selected={filters.tagId === tag.id}
                    onPress={() =>
                      onChange({ ...filters, tagId: filters.tagId === tag.id ? null : tag.id })
                    }
                  />
                ))}
              </View>
            </Section>
          ) : null}
          {needle && shownProjects.length + shownTags.length === 0 ? (
            <AppText tone="muted">No project or tag matches “{find.trim()}”.</AppText>
          ) : null}
        </ScrollView>
        <View
          style={{
            paddingHorizontal: space.gutter,
            paddingTop: 12,
            paddingBottom: Math.max(insets.bottom, 12),
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          <Button size="lg" onPress={close}>
            {total === null
              ? "Show notes"
              : `Show ${total.toLocaleString()} ${total === 1 ? "note" : "notes"}`}
          </Button>
        </View>
      </View>
    </Modal>
  );
}
