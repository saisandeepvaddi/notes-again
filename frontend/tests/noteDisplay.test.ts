import { describe, expect, it } from "vitest";
import { displayAttributes, sanitizeNoteDisplay } from "../src/lib/noteDisplay";

describe("note display border", () => {
  it("keeps a per-note border choice and drops anything else", () => {
    expect(sanitizeNoteDisplay({ border: "on" })).toEqual({ border: "on" });
    expect(sanitizeNoteDisplay({ border: "off" })).toEqual({ border: "off" });
    expect(sanitizeNoteDisplay({ border: "yes" })).toEqual({});
  });

  it("only sets the attribute when the note chose one", () => {
    expect(displayAttributes({ border: "off" })["data-note-border"]).toBe("off");
    expect(displayAttributes({})["data-note-border"]).toBeUndefined();
  });
});

describe("note display width", () => {
  it("keeps a custom width within range and drops anything else", () => {
    expect(sanitizeNoteDisplay({ width: 52 })).toEqual({ width: 52 });
    expect(sanitizeNoteDisplay({ width: 500 })).toEqual({ width: 90 });
    expect(sanitizeNoteDisplay({ width: 3 })).toEqual({ width: 28 });
    expect(sanitizeNoteDisplay({ width: "wide" })).toEqual({});
    expect(sanitizeNoteDisplay({ width: Number.NaN })).toEqual({});
  });

  it("sets the column width only when the note chose one", () => {
    expect(displayAttributes({ width: 52 }).style).toEqual({ "--note-measure": "52rem" });
    expect(displayAttributes({}).style).toBeUndefined();
  });
});
