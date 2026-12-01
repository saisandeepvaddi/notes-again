import { beforeEach, describe, expect, it, vi } from "vitest";

const store: Record<string, unknown> = {};
vi.mock("wxt/browser", () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: store[key] }),
        set: async (value: Record<string, unknown>) => Object.assign(store, value),
      },
    },
  },
}));

import { DEFAULT_CAPTURE, loadSettings, saveSettings } from "../lib/settings";

describe("capture defaults", () => {
  beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key];
  });

  it("start from the documented defaults, also for settings saved before they existed", async () => {
    expect((await loadSettings()).capture).toEqual(DEFAULT_CAPTURE);
    store.settings = { serverUrl: "http://x", lastProject: "P" };
    const loaded = await loadSettings();
    expect(loaded.capture).toEqual(DEFAULT_CAPTURE);
    expect(loaded.lastProject).toBe("P");
  });

  it("keep partial saved choices and fill in the rest", async () => {
    await saveSettings({ capture: { ...DEFAULT_CAPTURE, mode: "article", author: false } });
    const { capture } = await loadSettings();
    expect(capture.mode).toBe("article");
    expect(capture.author).toBe(false);
    expect(capture.saveImages).toBe(true);
  });
});
