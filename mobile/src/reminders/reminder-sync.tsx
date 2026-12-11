import { useQuery } from "@tanstack/react-query";
import { statsPath, StatsSchema } from "@web/stats/core";
import { planReminders } from "@web/stats/reminders";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { api } from "@/api/client";
import { remindersSupported, scheduleReminders, useReminderHour } from "./reminders";

let queue = Promise.resolve();

function enqueue(task: () => Promise<unknown>) {
  queue = queue.then(task).then(
    () => undefined,
    (error: unknown) => console.warn("Couldn’t update the review reminders", error),
  );
}

function OpenReviewOnTap() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const tapped = response?.notification.request.identifier;
  useEffect(() => {
    if (!tapped) return;
    void Notifications.clearLastNotificationResponseAsync();
    router.push("/review");
  }, [tapped, router]);
  return null;
}

function Schedule() {
  const { hour } = useReminderHour();
  const stats = useQuery({
    queryKey: ["notes", "stats"],
    queryFn: () => api(StatsSchema, statsPath()),
    staleTime: 0,
    enabled: hour !== null,
  });
  const forecast = stats.data?.forecast;
  const updatedAt = stats.dataUpdatedAt;

  useEffect(() => {
    if (hour === null) enqueue(() => scheduleReminders([]));
    else if (forecast) enqueue(() => scheduleReminders(planReminders(forecast, hour, new Date())));
  }, [hour, forecast, updatedAt]);

  useEffect(() => () => enqueue(() => scheduleReminders([])), []);

  return null;
}

export function ReminderSync() {
  if (!remindersSupported) return null;
  return (
    <>
      <Schedule />
      <OpenReviewOnTap />
    </>
  );
}
