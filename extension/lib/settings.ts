import { browser } from "wxt/browser";

export interface CaptureDefaults {
  mode: "link" | "article";
  saveImages: boolean;
  capturedAt: boolean;
  author: boolean;
  published: boolean;
  site: boolean;
}

export const DEFAULT_CAPTURE: CaptureDefaults = {
  mode: "link",
  saveImages: true,
  capturedAt: true,
  author: true,
  published: true,
  site: true,
};

export interface Settings {
  capture: CaptureDefaults;
  serverUrl: string;
  appUrl: string;
  apiToken: string;
  lastProject: string;
  lastNoteOnly: boolean;
  connectionMode?: "desktop" | "server";
}

export const DESKTOP_APP_URL = "http://127.0.0.1:47821";

export const DEFAULT_SETTINGS: Settings = {
  capture: DEFAULT_CAPTURE,
  serverUrl: import.meta.env.WXT_SERVER_URL || "http://localhost:8000",
  appUrl: import.meta.env.WXT_APP_URL ?? "",
  apiToken: "",
  lastProject: "",
  lastNoteOnly: false,
};

const SETTINGS_KEY = "settings";

export async function loadSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(SETTINGS_KEY);
  const raw = stored[SETTINGS_KEY] as Partial<Settings> | undefined;
  return { ...DEFAULT_SETTINGS, ...raw, capture: { ...DEFAULT_CAPTURE, ...raw?.capture } };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await browser.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}
