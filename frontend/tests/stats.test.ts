import { describe, expect, it } from "vitest";
import { dayLabel, dayPeak, recallLabel, reviewCount } from "../src/stats/core";

describe("statistics labels", () => {
  it("shows a dash instead of inventing a recall rate", () => {
    expect(recallLabel({ reviews: 0, remembered: 0 })).toBe("–");
    expect(recallLabel({ reviews: 3, remembered: 2 })).toBe("67%");
  });

  it("reads a date as a local day", () => {
    expect(dayLabel("2026-03-01")).toContain("1");
    expect(dayPeak([])).toBe(0);
    expect(reviewCount(1)).toBe("1 review");
  });
});
