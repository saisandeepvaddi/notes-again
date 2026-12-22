import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("a note can use a custom width that survives a reload and resets", async ({
  page,
  request,
}) => {
  const note = await createNote(request, { name: uniqueName("width"), content: "Body\n" });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole("radio", { name: "Read" }).click();
  const column = page.locator(".note-column").first();
  const width = () => column.evaluate((node) => Math.round(node.getBoundingClientRect().width));
  await page.getByRole("button", { name: "Display options" }).click();
  const slider = page.getByRole("slider", { name: "Custom width" });
  await slider.focus();
  await slider.fill("30");
  await expect.poll(width).toBe(30 * 16);
  await page.reload();
  await page.getByRole("radio", { name: "Read" }).click();
  await expect.poll(width).toBe(30 * 16);
  await page.getByRole("button", { name: "Display options" }).click();
  await page
    .getByRole("radiogroup", { name: "Line length" })
    .getByRole("radio", { name: "Medium" })
    .click();
  await expect.poll(width).toBe(44 * 16);
});

test("every display option can be reached in a short window", async ({ page, request }) => {
  const note = await createNote(request, { name: uniqueName("short"), content: "Body\n" });
  await page.setViewportSize({ width: 900, height: 420 });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole("button", { name: "Display options" }).click();
  await page.getByRole("button", { name: "Zen mode" }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("button", { name: "Zen mode" })).toBeInViewport();
});
