export const DAILY_LIMITS = [10, 20, 30, 50, 100, 200] as const;

export function parseDailyLimit(raw: string | null): number | null {
  const value = Number(raw);
  return DAILY_LIMITS.some((limit) => limit === value) ? value : null;
}

export const dailyLimitLabel = (limit: number | null) =>
  limit === null ? "No limit" : `${limit} notes`;

export function reviewsLeftToday(limit: number | null, reviewedToday: number): number {
  return limit === null ? Infinity : Math.max(0, limit - reviewedToday);
}
