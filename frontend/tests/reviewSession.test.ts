import { describe, expect, it } from "vitest";
import {
  NEW_SESSION,
  rateNote,
  resumeSession,
  revealNote,
  SESSION_GAP_MS,
  undoRating,
} from "../src/notes/review/session";

const at = new Date("2026-12-25T10:00:00Z");

describe("review session", () => {
  it("counts a rating, lists the return and hides the next note", () => {
    const shown = revealNote(NEW_SESSION, 1, 1000);
    const rated = rateNote(shown, { id: 1, name: "One" }, "good", at, 2000);
    expect(rated).toMatchObject({ reviewed: 1, revealed: null, touchedAt: 2000 });
    expect(rated.tallies.good).toBe(1);
    expect(rated.returns).toEqual([{ id: 1, name: "One", rating: "good", at }]);
  });

  it("undoes a rating and leaves that note shown", () => {
    const rated = rateNote(NEW_SESSION, { id: 1, name: "One" }, "good", at, 1000);
    const undone = undoRating(rated, 1, "good", 2000);
    expect(undone).toMatchObject({ reviewed: 0, revealed: 1, returns: [] });
    expect(undone.tallies.good).toBe(0);
  });

  it("continues after a short break and starts over after a long one", () => {
    const rated = rateNote(NEW_SESSION, { id: 1, name: "One" }, "good", at, 1000);
    expect(resumeSession(rated, 1000 + SESSION_GAP_MS - 1)).toBe(rated);
    expect(resumeSession(rated, 1000 + SESSION_GAP_MS)).toBe(NEW_SESSION);
  });
});
