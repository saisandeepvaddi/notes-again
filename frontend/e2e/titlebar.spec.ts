import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test.use({
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)",
});

test("the macOS app puts search and tabs on the window buttons' row and drags from it", async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, {
      isTauri: true,
      tauriCalls: calls,
      __TAURI_INTERNALS__: {
        transformCallback: () => 1,
        unregisterCallback: () => {},
        invoke: async (command: string) => {
          calls.push(command);
          if (command === "take_open_requests") return [];
          if (command === "plugin:window|is_fullscreen") return false;
          return null;
        },
      },
    });
  });
  const note = await createNote(request, { name: uniqueName("bar"), content: "body" });
  await page.goto(`/notes/${note.id}`);
  await expect(page.locator("html")).toHaveAttribute("data-titlebar", "overlay");

  const header = page.locator('[data-slot="sidebar-header"]');
  const search = header.getByRole("button", { name: "Search" });
  await expect(search).toBeVisible();
  const row = (await header.boundingBox())!;
  const icon = (await search.boundingBox())!;
  expect(icon.width).toBeLessThanOrEqual(32);
  expect(row.x + row.width - (icon.x + icon.width)).toBeLessThanOrEqual(12);
  expect((await search.boundingBox())!.y).toBeLessThan(12);
  const tools = page.locator(".note-tools");
  expect((await tools.boundingBox())!.y).toBeLessThan(14);

  const dragged = () =>
    page.evaluate(() =>
      (window as unknown as { tauriCalls: string[] }).tauriCalls.filter(
        (call) => call === "plugin:window|start_dragging",
      ),
    );
  await page.mouse.click(40, 20);
  await expect.poll(async () => (await dragged()).length).toBe(1);
  await search.click();
  await expect(page.getByRole("combobox")).toBeVisible();
  expect((await dragged()).length).toBe(1);
  await page.keyboard.press("Escape");

  await page
    .getByRole("button", { name: /sidebar/i })
    .first()
    .click();
  await expect
    .poll(async () =>
      Math.round(
        (await page
          .getByRole("button", { name: /sidebar/i })
          .first()
          .boundingBox())!.x,
      ),
    )
    .toBeGreaterThanOrEqual(70);

  await page.goto("/notes/new");
  const back = page.getByRole("link", { name: "Back to the notes list" });
  await expect(back).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("[");
  await expect.poll(async () => (await back.boundingBox())!.x).toBeGreaterThanOrEqual(76);
});
