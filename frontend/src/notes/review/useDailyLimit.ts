import { createStore } from "@/lib/createStore";
import { statsPath, StatsSchema } from "@/stats/core";
import { getFetcher } from "@/utils/fetchers";
import { useQuery } from "@tanstack/react-query";
import { parseDailyLimit } from "./dailyLimit";

const KEY = "review.daily-limit";

function readLimit() {
  try {
    return parseDailyLimit(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

const limitStore = createStore<number | null>(typeof window === "undefined" ? null : readLimit());

export function useDailyLimit() {
  const limit = limitStore.useValue();
  const setLimit = (next: number | null) => {
    limitStore.set(next);
    try {
      if (next === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, String(next));
    } catch {
      return;
    }
  };
  return { limit, setLimit };
}

export function useReviewedToday(enabled: boolean) {
  return useQuery({
    queryKey: ["notes", "reviewed-today"],
    queryFn: () => getFetcher(statsPath())().then((data) => StatsSchema.parse(data).reviewed_today),
    enabled,
    gcTime: 0,
    retry: 1,
  });
}
