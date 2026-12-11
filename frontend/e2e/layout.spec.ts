import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

const phone = { width: 390, height: 844 };

test("a folded callout in the editor takes only the room it needs", async ({ page, request }) => {
  const note = await createNote(request, {
    name: uniqueName("Callout"),
    content: "> [!question]- Why?\n> Because.\n",
  });
  await page.goto(`/notes/${note.id}`);
  const preview = page.locator(".raw-block-editor .markdown-content");
  await expect(preview).toContainText("Why?");
  expect((await preview.boundingBox())!.height).toBeLessThan(100);
});

test("narrow screens keep one note toolbar row, full-width cards and the current settings tab", async ({
  page,
  request,
}) => {
  const name = uniqueName("Narrow");
  const note = await createNote(request, { name, content: "## Big heading\ntext" });
  await page.setViewportSize(phone);

  await page.goto(`/notes/${note.id}`);
  const back = page.getByRole("link", { name: "All Notes" });
  const actions = page.getByRole("button", { name: "More note actions" });
  await expect(actions).toBeVisible();
  const top = (await back.boundingBox())!.y;
  expect(Math.abs((await actions.boundingBox())!.y - top)).toBeLessThan(8);

  await page.goto(`/notes?q=${encodeURIComponent(name)}`);
  const card = page.locator(`[data-note-id="${note.id}"]`);
  await expect(card).toBeVisible();
  expect((await card.boundingBox())!.width).toBeGreaterThan(phone.width - 48);
  const size = (selector: string) =>
    card
      .locator(selector)
      .first()
      .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  await expect(card.locator(".markdown-content h2")).toBeVisible();
  expect(await size(".markdown-content h2")).toBeLessThanOrEqual(await size("h2"));

  await page.goto("/settings?section=system");
  await expect(page.getByRole("tab", { name: "System" })).toBeInViewport({ ratio: 1 });
});
