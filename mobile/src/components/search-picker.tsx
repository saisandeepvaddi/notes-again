import { useState } from "react";
import { FlatList, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { TextField } from "@/components/text-field";
import { useTheme } from "@/hooks/use-theme";
import { radius, space } from "@/theme";

interface Option {
  value: string;
  label: string;
  detail?: string;
}

interface SearchPickerProps {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder: string;
  allowCustom?: boolean;
  disabled?: boolean;
}

export function SearchPicker({
  label,
  value,
  options,
  onChange,
  placeholder,
  allowCustom,
  disabled,
}: SearchPickerProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const shown = options.filter((option) =>
    `${option.label} ${option.value}`.toLowerCase().includes(words),
  );
  const custom = query.trim();
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const pick = (next: string) => {
    onChange(next);
    close();
  };
  const selected = options.find((option) => option.value === value);

  return (
    <View style={{ gap: 6 }}>
      <AppText variant="label">{label}</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label ?? (value || placeholder)}`}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          minHeight: 46,
          paddingHorizontal: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          borderRadius: radius.md,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          opacity: disabled ? 0.5 : pressed ? 0.6 : 1,
        })}
      >
        <AppText tone={value ? undefined : "muted"} numberOfLines={1} style={{ flex: 1 }}>
          {selected?.label ?? (value || placeholder)}
        </AppText>
        <Icon
          ios="chevron.up.chevron.down"
          android="unfold_more"
          size={16}
          color={colors.mutedForeground}
        />
      </Pressable>
      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={close}
      >
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <View style={{ padding: space.gutter, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {label}
              </AppText>
              <Button variant="ghost" size="sm" onPress={close}>
                Close
              </Button>
            </View>
            <TextField
              accessibilityLabel={`Search ${label.toLowerCase()}`}
              placeholder="Search…"
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <FlatList
            data={shown}
            keyExtractor={(option) => option.value}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{
              paddingHorizontal: space.gutter,
              paddingBottom: insets.bottom + 24,
            }}
            ListEmptyComponent={<AppText tone="muted">Nothing matches.</AppText>}
            ListFooterComponent={
              allowCustom && custom && !options.some((option) => option.value === custom) ? (
                <Button variant="outline" onPress={() => pick(custom)} style={{ marginTop: 12 }}>
                  {`Use “${custom}”`}
                </Button>
              ) : null
            }
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: item.value === value }}
                onPress={() => pick(item.value)}
                style={({ pressed }) => ({
                  minHeight: 48,
                  paddingVertical: 8,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText>{item.label}</AppText>
                  {item.detail ? (
                    <AppText variant="caption" tone="muted">
                      {item.detail}
                    </AppText>
                  ) : null}
                </View>
                {item.value === value && (
                  <Icon ios="checkmark" android="check" size={18} color={colors.primary} />
                )}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}
