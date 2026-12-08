import { describe, expect, it } from "vitest";
import { returnPosition, sortReturns, withoutReturn } from "../src/notes/review/returns";

const now = new Date("2026-01-01T00:00:00Z");
const after = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
const item = (id: number, hours: number) => ({
  id,
  name: `n${id}`,
  rating: "good",
  at: after(hours),
});

describe("review returns", () => {
  it("orders the soonest first", () => {
    expect(sortReturns([item(1, 48), item(2, 1)]).map((r) => r.id)).toEqual([2, 1]);
  });

  it("drops an undone review", () => {
    expect(withoutReturn([item(1, 1), item(2, 2)], 1).map((r) => r.id)).toEqual([2]);
  });

  it("places waits on a log scale so short ones stay apart", () => {
    const farthest = after(24 * 90);
    expect(returnPosition(farthest, farthest, now)).toBe(1);
    expect(returnPosition(after(-5), farthest, now)).toBe(0);
    expect(returnPosition(after(24), farthest, now)).toBeGreaterThan(0.35);
    expect(returnPosition(after(1), after(-1), now)).toBe(0);
  });
});
