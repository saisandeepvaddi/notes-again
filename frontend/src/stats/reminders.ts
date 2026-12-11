import type { StatsDay } from "./core";

export interface PlannedReminder {
  date: Date;
  count: number;
}

export function planReminders(forecast: StatsDay[], hour: number, now: Date): PlannedReminder[] {
  const planned: PlannedReminder[] = [];
  let count = 0;
  for (const day of forecast) {
    count += day.count;
    const [year, month, date] = day.date.split("-").map(Number);
    const at = new Date(year, month - 1, date, hour);
    if (count > 0 && at > now) planned.push({ date: at, count });
  }
  return planned;
}

export const reminderBody = (count: number) =>
  count === 1
    ? "1 note is ready for review."
    : `${count.toLocaleString()} notes are ready for review.`;
