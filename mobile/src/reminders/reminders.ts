import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PlannedReminder } from "@web/stats/reminders";
import { reminderBody } from "@web/stats/reminders";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";

const KEY = "notes-again.reminder-hour";
const QUERY_KEY = ["reminder-hour"];
const CHANNEL = "reviews";

export const remindersSupported = process.env.EXPO_OS !== "web";

export function useReminderHour() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      if (!remindersSupported) return null;
      const stored = await SecureStore.getItemAsync(KEY);
      return stored === null ? null : Number(stored);
    },
    staleTime: Infinity,
  });
  const setHour = async (hour: number | null) => {
    if (hour === null) await SecureStore.deleteItemAsync(KEY);
    else await SecureStore.setItemAsync(KEY, String(hour));
    queryClient.setQueryData(QUERY_KEY, hour);
  };
  return { hour: query.data ?? null, setHour };
}

export async function allowReminders(): Promise<boolean> {
  if (process.env.EXPO_OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "Review reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return asked.granted;
}

export async function scheduleReminders(planned: PlannedReminder[]) {
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const reminder of planned) {
    await Notifications.scheduleNotificationAsync({
      content: { title: "Time to review", body: reminderBody(reminder.count) },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.date,
        channelId: CHANNEL,
      },
    });
  }
}
