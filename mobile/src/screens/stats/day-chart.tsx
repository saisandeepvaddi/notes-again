import { dayLabel, dayPeak, type StatsDay } from "@web/stats/core";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText } from "@/components/app-text";
import { Card } from "@/components/card";
import { useTheme } from "@/hooks/use-theme";

const HEIGHT = 120;

export function DayChart({
  title,
  summary,
  days,
  startLabel,
  endLabel,
}: {
  title: string;
  summary: string;
  days: StatsDay[];
  startLabel: string;
  endLabel: string;
}) {
  const { colors } = useTheme();
  const [active, setActive] = useState<number | null>(null);
  const peak = dayPeak(days);
  const day = active === null ? null : days[active];
  return (
    <Card>
      <View style={{ gap: 2 }}>
        <AppText variant="heading">{title}</AppText>
        <AppText variant="caption" tone="muted" accessibilityLiveRegion="polite">
          {day ? `${dayLabel(day.date)}: ${day.count.toLocaleString()}` : summary}
        </AppText>
      </View>
      <View
        style={{
          height: HEIGHT,
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 2,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        {days.map((entry, index) => (
          <Pressable
            key={entry.date}
            accessibilityLabel={`${dayLabel(entry.date)}: ${entry.count}`}
            onPress={() => setActive(index === active ? null : index)}
            style={{ flex: 1, height: HEIGHT, justifyContent: "flex-end", alignItems: "center" }}
          >
            <View
              style={{
                width: "100%",
                maxWidth: 16,
                height: entry.count === 0 ? 0 : Math.max(3, (entry.count / peak) * (HEIGHT - 4)),
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
                backgroundColor: colors.primary,
                opacity: active === null || active === index ? 1 : 0.5,
              }}
            />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <AppText variant="caption" tone="muted">
          {startLabel}
        </AppText>
        <AppText variant="caption" tone="muted">
          {endLabel}
        </AppText>
      </View>
    </Card>
  );
}
