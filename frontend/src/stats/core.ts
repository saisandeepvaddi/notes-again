import { z } from "zod";

const DaySchema = z.object({ date: z.string(), count: z.number() });

export const StatsSchema = z.object({
  reviewed_today: z.number(),
  total_reviews: z.number(),
  due_now: z.number(),
  streak: z.number(),
  recall: z.object({ reviews: z.number(), remembered: z.number() }),
  history: z.array(DaySchema),
  forecast: z.array(DaySchema),
  library: z.object({ in_review: z.number(), paused: z.number(), note_only: z.number() }),
});

export type Stats = z.infer<typeof StatsSchema>;
export type StatsDay = Stats["history"][number];

export const statsPath = () => `/stats?offset=${-new Date().getTimezoneOffset()}`;

export const recallLabel = ({ reviews, remembered }: Stats["recall"]) =>
  reviews === 0 ? "–" : `${Math.round((remembered / reviews) * 100)}%`;

export function dayLabel(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export const dayTotal = (days: StatsDay[]) => days.reduce((sum, day) => sum + day.count, 0);

export const dayPeak = (days: StatsDay[]) => Math.max(0, ...days.map((day) => day.count));

export const reviewCount = (count: number) =>
  `${count.toLocaleString()} review${count === 1 ? "" : "s"}`;
