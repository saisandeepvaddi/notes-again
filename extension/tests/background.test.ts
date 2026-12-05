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
  const save = async (settings: Record<string, unknown>, appMode?: string) => {
    mocks.settings.mockResolvedValue({ apiToken: "nal_x", appUrl: "", ...settings });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json(
          url.endsWith("/api/auth/status")
            ? { mode: appMode }
            : { id: 7, uid: "a".repeat(32), name: "N" },
        ),
      ),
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

  it("opens the app even when its address was entered as a server", async () => {
    expect(
      await save({ serverUrl: "http://127.0.0.1:47821", connectionMode: "server" }, "desktop"),
    ).toBe(`notesagain://note/${"a".repeat(32)}`);
    expect(
      await save({ serverUrl: "http://localhost:51234", connectionMode: "server" }, "desktop"),
    ).toBe(`notesagain://note/${"a".repeat(32)}`);
  });

  it("keeps the web page for a server running on this computer", async () => {
    expect(
      await save({ serverUrl: "http://127.0.0.1:8000", connectionMode: "desktop" }, "local"),
    ).toBe("http://127.0.0.1:8000/notes/7");
  });

  it("opens the web page for a self-hosted server", async () => {
    expect(
      await save({ serverUrl: "https://notes.example.com", connectionMode: "server" }),
    ).toBe("https://notes.example.com/notes/7");
  });
});

describe("the app's image setting", () => {
  const clip = async (images: Record<string, unknown>) => {
    mocks.settings.mockResolvedValue({
      serverUrl: "https://notes.example.com",
      apiToken: "nal_x",
      appUrl: "",
      connectionMode: "server",
    });
    const calls: string[] = [];
    let content = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(url);
        if (url.endsWith("/api/capture/images")) return Response.json(images);
        if (url.startsWith("https://img.test/"))
          return new Response(new Uint8Array(20), { headers: { "content-type": "image/png" } });
        if (url.endsWith("/api/notes/create")) content = JSON.parse(String(init?.body)).content;
        return Response.json({ id: 7, name: "N" });
      }),
    );
    const media = [1, 2].map((n) => ({ uid: `u${n}`, alt: `a${n}`, src: `https://img.test/${n}.png` }));
    await new Promise((resolve) =>
      mocks.message!(
        {
          type: "save",
          draft: {
            name: "N",
            content: "![a1](attachment:u1) ![a2](attachment:u2)",
            tags: [],
            sourceUrl: "https://e.com",
            media,
          },
        },
        {},
        resolve,
      ),
    );
    vi.unstubAllGlobals();
    return { calls, content };
  };

  it("keeps links and downloads nothing when set to links", async () => {
    const { calls, content } = await clip({ mode: "links", max_bytes: 100, max_per_note: 500 });
    expect(content).toBe("![a1](https://img.test/1.png) ![a2](https://img.test/2.png)");
    expect(calls.filter((url) => url.startsWith("https://img.test/"))).toEqual([]);
  });

  it("keeps a link for every image over the size or count limit", async () => {
    expect((await clip({ mode: "offline", max_bytes: 10, max_per_note: 500 })).content).toBe(
      "![a1](https://img.test/1.png) ![a2](https://img.test/2.png)",
    );
    expect((await clip({ mode: "offline", max_bytes: 100, max_per_note: 1 })).content).toBe(
      "![a1](attachment:u1) ![a2](https://img.test/2.png)",
    );
  });
});
