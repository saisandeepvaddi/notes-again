import { describe, expect, it } from "vitest";
import { planReminders, reminderBody } from "../src/stats/reminders";

const forecast = (counts: number[]) =>
  counts.map((count, index) => ({ date: `2026-03-0${index + 1}`, count }));

describe("review reminders", () => {
  it("stays quiet until something is due and counts what piles up", () => {
    const planned = planReminders(forecast([0, 2, 0, 3]), 9, new Date(2026, 2, 1, 8));
    expect(planned.map((item) => [item.date.getDate(), item.date.getHours(), item.count])).toEqual([
      [2, 9, 2],
      [3, 9, 2],
      [4, 9, 5],
    ]);
  });

  it("skips a time that has already passed today", () => {
    const planned = planReminders(forecast([1, 0]), 9, new Date(2026, 2, 1, 10));
    expect(planned.map((item) => item.date.getDate())).toEqual([2]);
    expect(reminderBody(1)).toContain("1 note is");
  });
});
