import { useQuery } from "@tanstack/react-query";
import {
  dayLabel,
  dayTotal,
  recallLabel,
  reviewCount,
  statsPath,
  StatsSchema,
} from "@web/stats/core";
import { RefreshControl, ScrollView, View } from "react-native";
import { api } from "@/api/client";
import { AppText } from "@/components/app-text";
import { Card } from "@/components/card";
import { InlineError } from "@/components/screen-state";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { useTheme } from "@/hooks/use-theme";
import { space } from "@/theme";
import { DayChart } from "./day-chart";

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{ width: "50%", gap: 2, paddingVertical: 6 }}
    >
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="display">{value}</AppText>
    </View>
  );
}

export function StatsScreen() {
  const { colors } = useTheme();
  const query = useQuery({
    queryKey: ["notes", "stats"],
    queryFn: () => api(StatsSchema, statsPath()),
    staleTime: 0,
  });
  const refresh = usePullRefresh(query.refetch);
  const data = query.data;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.gutter, gap: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl {...refresh} tintColor={colors.primary} />}
    >
      {query.error ? <InlineError message={query.error.message} /> : null}
      {data ? (
        <>
          <Card>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              <Figure label="Due now" value={data.due_now.toLocaleString()} />
              <Figure label="Reviewed today" value={data.reviewed_today.toLocaleString()} />
              <Figure
                label="Streak"
                value={`${data.streak.toLocaleString()} ${data.streak === 1 ? "day" : "days"}`}
              />
              <Figure label="Recall, 30 days" value={recallLabel(data.recall)} />
            </View>
            <AppText variant="caption" tone="muted">
              Recall is the share of reviews not rated Again.
            </AppText>
          </Card>
          <DayChart
            title="Last 30 days"
            summary={reviewCount(dayTotal(data.history))}
            days={data.history}
            startLabel={dayLabel(data.history[0].date)}
            endLabel="Today"
          />
          <DayChart
            title="Next 14 days"
            summary={`${dayTotal(data.forecast).toLocaleString()} scheduled`}
            days={data.forecast}
            startLabel="Today, with overdue"
            endLabel={dayLabel(data.forecast[data.forecast.length - 1].date)}
          />
          <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
            {reviewCount(data.total_reviews)} in all
          </AppText>
        </>
      ) : null}
    </ScrollView>
  );
}
