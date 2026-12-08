import { describe, expect, it } from "vitest";
import {
  DEFAULT_READING_PREFS,
  READING_PRESETS,
  sanitizeReadingPrefs,
} from "../src/lib/readingPrefs";

describe("reading preferences", () => {
  it("falls back to defaults for missing or invalid values", () => {
    expect(sanitizeReadingPrefs(null)).toEqual(DEFAULT_READING_PREFS);
    expect(sanitizeReadingPrefs({ measure: "huge", size: 3, line: "relaxed" })).toEqual({
      ...DEFAULT_READING_PREFS,
      line: "relaxed",
    });
  });

  it("presets are valid and the first is the default", () => {
    for (const preset of READING_PRESETS) {
      expect(sanitizeReadingPrefs(preset.prefs)).toEqual({ ...preset.prefs, numbers: "off" });
    }
    expect(DEFAULT_READING_PREFS).toEqual({ ...READING_PRESETS[0].prefs, numbers: "off" });
  });

  it("keeps line numbers off unless chosen", () => {
    expect(sanitizeReadingPrefs({}).numbers).toBe("off");
    expect(sanitizeReadingPrefs({ numbers: "on" }).numbers).toBe("on");
  });
});
