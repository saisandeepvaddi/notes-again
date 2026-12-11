import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("pinning a note lists it in the sidebar and marks its card until unpinned", async ({
  page,
  request,
}) => {
  const name = uniqueName("Pin me");
  const note = await createNote(request, { name, content: "body" });
  await page.goto(`/notes/${note.id}`);
  const sidebar = page.locator('[data-slot="sidebar"]');
  await page.getByRole("button", { name: "More note actions" }).click();
  await page.getByRole("button", { name: "Pin note" }).click();
  await expect(sidebar.getByText("Pinned", { exact: true })).toBeVisible();
  await expect(sidebar.getByRole("link", { name })).toBeVisible();

  await page.goto(`/notes?q=${encodeURIComponent(name)}`);
  const card = page.locator(`[data-note-id="${note.id}"]`);
  await expect(card.getByLabel("Pinned")).toBeVisible();
  await card.hover();
  await card.getByRole("button", { name: "Unpin note" }).click();
  await expect(card.getByLabel("Pinned")).toHaveCount(0);
  await expect(sidebar.getByRole("link", { name })).toHaveCount(0);
});
