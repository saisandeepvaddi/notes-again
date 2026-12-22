import { describe, expect, it } from "vitest";
import { parseDailyLimit, reviewsLeftToday } from "../src/notes/review/dailyLimit";
import {
  newSession,
  nextCard,
  practiseNote,
  rateNote,
  REPEAT_AFTER,
  resumeSession,
  revealNote,
  SESSION_GAP_MS,
  undoRating,
} from "../src/notes/review/session";

const at = new Date("2026-12-25T10:00:00Z");

describe("review session", () => {
  it("counts a rating, lists the return and hides the next note", () => {
    const shown = revealNote(newSession(), 1, 1000);
    const rated = rateNote(shown, { id: 1, name: "One" }, "good", at, 2000);
    expect(rated).toMatchObject({ reviewed: 1, revealed: null, touchedAt: 2000 });
    expect(rated.tallies.good).toBe(1);
    expect(rated.returns).toEqual([{ id: 1, name: "One", rating: "good", at }]);
  });

  it("undoes a rating and leaves that note shown", () => {
    const rated = rateNote(newSession(), { id: 1, name: "One" }, "good", at, 1000);
    const undone = undoRating(rated, 1, "good", 2000);
    expect(undone).toMatchObject({ reviewed: 0, revealed: 1, returns: [] });
    expect(undone.tallies.good).toBe(0);
  });

  it("continues after a short break and starts over after a long one", () => {
    const rated = rateNote(newSession(), { id: 1, name: "One" }, "good", at, 1000);
    expect(resumeSession(rated, null, 1000 + SESSION_GAP_MS - 1)).toBe(rated);
    expect(resumeSession(rated, null, 1000 + SESSION_GAP_MS)).toEqual(newSession());
  });

  it("starts over for another project and after a finished session", () => {
    const rated = rateNote(newSession(), { id: 1, name: "One" }, "good", at, 1000);
    expect(resumeSession(rated, 7, 1001)).toEqual(newSession(7));
    expect(resumeSession({ ...rated, finished: true }, null, 1001)).toEqual(newSession());
  });

  it("brings an Again note back after a few others, or sooner when nothing else is due", () => {
    const one = { id: 1, name: "One" };
    const others = Array.from({ length: 9 }, (_, i) => ({ id: i + 2, name: `N${i}` }));
    const rated = rateNote(newSession(), one, "again", at, 1000);
    expect(nextCard(others, rated.repeats, rated.turn)).toEqual({ note: others[0], repeat: false });
    expect(nextCard(others, rated.repeats, rated.turn + REPEAT_AFTER)).toEqual({
      note: one,
      repeat: true,
    });
    expect(nextCard([], rated.repeats, rated.turn)).toEqual({ note: one, repeat: true });
    expect(nextCard([], [], 0)).toBeNull();
  });

  it("practice repeats until remembered without counting as a review", () => {
    const one = { id: 1, name: "One" };
    const rated = rateNote(newSession(), one, "again", at, 1000);
    const missed = practiseNote(rated, one, false, 2000);
    expect(missed.repeats).toEqual([{ note: one, at: missed.turn + REPEAT_AFTER }]);
    const got = practiseNote(missed, one, true, 3000);
    expect(got.repeats).toEqual([]);
    expect(got).toMatchObject({ reviewed: 1, returns: rated.returns, tallies: rated.tallies });
  });

  it("undoing Again also cancels the repeat", () => {
    const rated = rateNote(newSession(), { id: 1, name: "One" }, "again", at, 1000);
    expect(undoRating(rated, 1, "again", 2000).repeats).toEqual([]);
  });
});

describe("daily limit", () => {
  it("reads only offered limits and counts what is left today", () => {
    expect(parseDailyLimit("20")).toBe(20);
    expect(parseDailyLimit("7")).toBeNull();
    expect(parseDailyLimit(null)).toBeNull();
    expect(reviewsLeftToday(null, 500)).toBe(Infinity);
    expect(reviewsLeftToday(20, 5)).toBe(15);
    expect(reviewsLeftToday(20, 25)).toBe(0);
  });
});
