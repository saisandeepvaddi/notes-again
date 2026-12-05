import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  click: undefined as undefined | ((tab: { id: number; url: string; title: string }) => void),
  message: undefined as
    | undefined
    | ((message: unknown, sender: unknown, respond: (value: unknown) => void) => boolean),
  sendMessage: vi.fn(),
  openWindow: vi.fn(),
  settings: vi.fn(),
}));

vi.mock("wxt/utils/define-background", () => ({ defineBackground: (main: () => void) => main }));
vi.mock("wxt/browser", () => ({
  browser: {
    action: { onClicked: { addListener: (fn: typeof mocks.click) => (mocks.click = fn) } },
    runtime: {
      onInstalled: { addListener: () => {} },
      onMessage: { addListener: (fn: typeof mocks.message) => (mocks.message = fn) },
      getURL: (path: string) => path,
    },
    contextMenus: { onClicked: { addListener: () => {} } },
    commands: { onCommand: { addListener: () => {} } },
    scripting: { executeScript: async () => {} },
    tabs: { sendMessage: mocks.sendMessage },
    windows: { create: mocks.openWindow },
    storage: { session: { set: async () => {} } },
    permissions: { contains: async () => true },
  },
}));
vi.mock("../lib/settings", () => ({
  DESKTOP_APP_URL: "http://127.0.0.1:47821",
  loadSettings: mocks.settings,
  saveSettings: vi.fn(),
}));

import background from "../entrypoints/background";

(background as unknown as () => void)();

const tab = { id: 1, url: "https://example.com/a", title: "A" };

beforeEach(() => {
  mocks.sendMessage.mockReset();
  mocks.openWindow.mockReset();
});

describe("opening the capture dialog", () => {
  it("stays in the page when the page script shows the dialog", async () => {
    mocks.sendMessage.mockResolvedValue({ ok: true });
    mocks.click!(tab);
    await vi.waitFor(() => expect(mocks.sendMessage).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.openWindow).not.toHaveBeenCalled();
  });

  it("opens a window when the page script cannot show the dialog", async () => {
    mocks.sendMessage.mockResolvedValue({ ok: false });
    mocks.click!(tab);
    await vi.waitFor(() => expect(mocks.openWindow).toHaveBeenCalled());
  });
});

it("asks to connect the desktop app before anything is configured", async () => {
  mocks.settings.mockResolvedValue({ serverUrl: "http://127.0.0.1:47821", apiToken: "" });
  const reply = await new Promise((resolve) => mocks.message!({ type: "lookups" }, {}, resolve));
  expect(reply).toMatchObject({
    ok: false,
    error: { message: expect.stringContaining("Connect the extension first") },
  });
});

describe("the Open in Notes Again link", () => {
  const save = async (settings: Record<string, unknown>) => {
    mocks.settings.mockResolvedValue({ apiToken: "nal_x", appUrl: "", ...settings });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ id: 7, uid: "a".repeat(32), name: "N" })),
    );
    const reply = await new Promise((resolve) =>
      mocks.message!(
        { type: "save", draft: { name: "N", content: "c", tags: [], sourceUrl: "https://e.com" } },
        {},
        resolve,
      ),
    );
    vi.unstubAllGlobals();
    return (reply as { data: { openUrl: string } }).data.openUrl;
  };

  it("opens the desktop app itself, which a browser tab cannot sign in to", async () => {
    expect(
      await save({ serverUrl: "http://127.0.0.1:47821", connectionMode: "desktop" }),
    ).toBe(`notesagain://note/${"a".repeat(32)}`);
  });

  it("opens the web page for a self-hosted server", async () => {
    expect(
      await save({ serverUrl: "https://notes.example.com", connectionMode: "server" }),
    ).toBe("https://notes.example.com/notes/7");
  });
});
