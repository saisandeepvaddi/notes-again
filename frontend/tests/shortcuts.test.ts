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
