import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("a note can turn the editor border on or off against the device default", async ({
  page,
  request,
}) => {
  const note = await createNote(request, { name: uniqueName("border"), content: "Body\n" });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole("radio", { name: "Read" }).click();
  const sheet = page.locator(".note-sheet").first();
  const width = () => sheet.evaluate((node) => getComputedStyle(node).borderTopWidth);
  await expect.poll(width).toBe("0px");
  await page.getByRole("button", { name: "Display options" }).click();
  const group = page.getByRole("radiogroup", { name: "Editor border" });
  await group.getByRole("radio", { name: "On" }).click();
  await expect.poll(width).toBe("1px");
  await page.reload();
  await page.getByRole("radio", { name: "Read" }).click();
  await expect.poll(width).toBe("1px");
  await page.getByRole("button", { name: "Display options" }).click();
  await page.getByRole("button", { name: "Use my defaults" }).click();
  await expect.poll(width).toBe("0px");
});
