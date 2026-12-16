import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("toolbar buttons show their shortcut on hover, menus always", async ({ page, request }) => {
  const note = await createNote(request, { name: uniqueName("keys"), content: "text" });
  await page.goto(`/notes/${note.id}`);
  const view = page.getByRole("radiogroup", { name: "Note view" });
  for (const [name, key] of [
    ["Edit", "e"],
    ["Source", "m"],
    ["Read", "r"],
  ]) {
    const mode = view.getByRole("radio", { name });
    await expect(mode.locator("kbd")).toHaveCount(0);
    await mode.hover();
    await expect(
      page.locator('[data-slot="tooltip-content"]', { hasText: name }).locator("kbd"),
    ).toHaveText(key);
  }
  await page.getByRole("button", { name: "More note actions" }).click();
  await expect(page.getByRole("button", { name: "Copy as Markdown" }).locator("kbd")).toHaveText(
    "c",
  );
});
