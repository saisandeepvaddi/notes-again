import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("a long note keeps its tools and footer on screen while scrolling", async ({
  page,
  request,
}) => {
  const note = await createNote(request, {
    name: uniqueName("long"),
    content: "paragraph of text\n\n".repeat(80),
  });
  await page.goto(`/notes/${note.id}`);
  const tools = page.locator(".note-tools");
  const details = page.getByRole("button", { name: "Note details" });
  await expect(tools).toBeVisible();
  await expect(details).toBeInViewport();
  await page.mouse.wheel(0, 1200);
  await expect.poll(async () => Math.round((await tools.boundingBox())!.y)).toBeLessThan(60);
  await expect(details).toBeInViewport();
});
