import type { NamedFilter } from "@web/notes/filterSuggestions";
import { Pressable, View } from "react-native";
import { AppText } from "@/components/app-text";
import { Icon } from "@/components/icon";
import { useTheme } from "@/hooks/use-theme";
import { radius } from "@/theme";

const ICONS = {
  project: { ios: "folder", android: "folder" },
  tag: { ios: "number", android: "tag" },
  status: { ios: "repeat", android: "repeat" },
} as const;

const KINDS = { project: "Project", tag: "Tag", status: "Review" } as const;

export function ActiveFilters({
  filters,
  onRemove,
}: {
  filters: NamedFilter[];
  onRemove: (filter: NamedFilter) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {filters.map((filter) => (
        <Pressable
          key={filter.kind}
          accessibilityRole="button"
          accessibilityLabel={`Remove filter ${filter.name}`}
          onPress={() => onRemove(filter)}
          hitSlop={4}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 36,
            maxWidth: "100%",
            paddingHorizontal: 12,
            borderRadius: radius.full,
            backgroundColor: colors.primaryTint,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon {...ICONS[filter.kind]} size={14} color={colors.primary} />
          <AppText variant="label" tone="primary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {filter.name}
          </AppText>
          <Icon ios="xmark" android="close" size={12} color={colors.primary} />
        </Pressable>
      ))}
    </View>
  );
}

export function FilterSuggestions({
  suggestions,
  onPick,
}: {
  suggestions: NamedFilter[];
  onPick: (filter: NamedFilter) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        borderWidth: 1,
        borderColor: colors.hairline,
        paddingHorizontal: 14,
      }}
    >
      {suggestions.map((filter, index) => (
        <Pressable
          key={`${filter.kind}-${filter.value}`}
          accessibilityRole="button"
          accessibilityLabel={`Filter by ${KINDS[filter.kind].toLowerCase()} ${filter.name}`}
          onPress={() => onPick(filter)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            minHeight: 48,
            borderTopWidth: index === 0 ? 0 : 1,
            borderTopColor: colors.hairline,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon {...ICONS[filter.kind]} size={18} color={colors.primary} />
          <AppText numberOfLines={1} style={{ flex: 1, fontSize: 16 }}>
            {filter.name}
          </AppText>
          <AppText variant="caption" tone="muted">
            {KINDS[filter.kind]}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}
