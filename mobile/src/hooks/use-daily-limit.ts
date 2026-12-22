import { useQuery, useQueryClient } from "@tanstack/react-query";
import { parseDailyLimit } from "@web/notes/review/dailyLimit";
import * as SecureStore from "expo-secure-store";

const KEY = "notes-again.review-daily-limit";
const QUERY_KEY = ["review-daily-limit"];
const supported = process.env.EXPO_OS !== "web";

export async function readDailyLimit() {
  return supported ? parseDailyLimit(await SecureStore.getItemAsync(KEY)) : null;
}

export function useDailyLimit() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: readDailyLimit, staleTime: Infinity });
  const setLimit = async (limit: number | null) => {
    if (limit === null) await SecureStore.deleteItemAsync(KEY);
    else await SecureStore.setItemAsync(KEY, String(limit));
    queryClient.setQueryData(QUERY_KEY, limit);
  };
  return { limit: query.data ?? null, setLimit };
}
