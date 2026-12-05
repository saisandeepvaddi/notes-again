import { describe, expect, it } from "vitest";
import { nextChrome, SHOWN_CHROME, type ChromeState } from "../src/notes/chromeVisibility";

const scroll = (offsets: number[], start: ChromeState = SHOWN_CHROME) =>
  offsets.reduce((state, offset) => nextChrome(state, offset, 2000), start);

describe("note chrome visibility", () => {
  it("hides once reading moves down", () => {
    expect(scroll([60, 120]).hidden).toBe(true);
  });

  it("returns after a deliberate scroll back, not a twitch", () => {
    const hidden = scroll([60, 400]);
    expect(scroll([390], hidden).hidden).toBe(true);
    expect(scroll([390, 370], hidden).hidden).toBe(false);
  });

  it("is always shown near the top", () => {
    expect(scroll([400, 10]).hidden).toBe(false);
  });

  it("ignores the bounce past the end", () => {
    const hidden = scroll([60, 2000]);
    expect(scroll([2060], hidden)).toBe(hidden);
  });
});
