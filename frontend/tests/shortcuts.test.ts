import { describe, expect, it } from "vitest";
import {
  assign,
  bindingsFor,
  chordOf,
  conflictsFor,
  formatBinding,
  sanitizeOverrides,
  SHORTCUT_IDS,
  SHORTCUTS,
  matchesShortcut,
  highlightParts,
  keyMatches,
} from "../src/shortcuts/registry";

const press = (key: string, extra: Partial<Parameters<typeof chordOf>[0]> = {}) => ({
  key,
  code: "",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

describe("shortcuts", () => {
  it("names chords", () => {
    expect(chordOf(press("n"))).toBe("n");
    expect(chordOf(press("?", { shiftKey: true }))).toBe("?");
    expect(chordOf(press("F", { shiftKey: true, metaKey: true }))).toBe("mod+shift+f");
    expect(chordOf(press("k", { ctrlKey: true }))).toBe("mod+k");
    expect(chordOf(press("“", { altKey: true, code: "BracketLeft" }))).toBe("alt+[");
    expect(chordOf(press("Shift", { shiftKey: true }))).toBeNull();
  });

  it("formats bindings", () => {
    expect(formatBinding("mod+shift+f", true)).toBe("⌘⇧F");
    expect(formatBinding("mod+k", false)).toBe("Ctrl+K");
    expect(formatBinding("g n", true)).toBe("g then n");
  });

  it("has no clashing defaults", () => {
    for (const id of SHORTCUT_IDS) {
      for (const binding of SHORTCUTS[id].keys)
        expect([id, conflictsFor(id, binding, {})]).toEqual([id, []]);
    }
  });

  it("moves a key that is taken in the same context only", () => {
    const next = assign("app.new-note", "j", {});
    expect(bindingsFor("app.new-note", next)).toEqual(["j"]);
    expect(bindingsFor("list.next", next)).toEqual([]);
    expect(conflictsFor("review.edit", "e", {})).toEqual([]);
    expect(conflictsFor("app.new-note", "g", {})).toContain("go.notes");
  });

  it("drops bad stored overrides", () => {
    expect(sanitizeOverrides({ "app.help": ["h"], nope: ["x"], "app.new-note": 3 })).toEqual({
      "app.help": ["h"],
    });
  });
});

describe("highlighting search matches", () => {
  it("marks every typed word, ignoring case, and merges overlaps", () => {
    expect(highlightParts("Go to trash", "TRA go")).toEqual([
      { text: "Go", hit: true },
      { text: " to ", hit: false },
      { text: "tra", hit: true },
      { text: "sh", hit: false },
    ]);
    expect(highlightParts("Edit", "")).toEqual([{ text: "Edit", hit: false }]);
  });

  it("marks keys found by name", () => {
    expect(keyMatches("mod+shift+f", "ctrl", false)).toBe(true);
    expect(keyMatches("mod+shift+f", "zen", false)).toBe(false);
    expect(keyMatches("e", "", false)).toBe(false);
  });
});

describe("matchesShortcut", () => {
  const match = (query: string) =>
    matchesShortcut(query, "On a note", "Zen mode", ["mod+shift+f"], false);

  it("finds by action, group or key name, in any word order", () => {
    expect(match("")).toBe(true);
    expect(match("mode zen")).toBe(true);
    expect(match("note")).toBe(true);
    expect(match("ctrl shift")).toBe(true);
    expect(match("cmd")).toBe(true);
    expect(match("trash")).toBe(false);
  });
});
