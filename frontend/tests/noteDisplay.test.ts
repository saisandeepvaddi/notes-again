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
