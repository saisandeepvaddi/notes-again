import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("the link in a note's popover opens the address in a new tab", async ({ page, request }) => {
  const note = await createNote(request, {
    name: uniqueName("Open link"),
    content: "See [Example](https://example.com/page) for details.",
  });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole("link", { name: "Example" }).click();
  const popover = page.locator('[data-slot="popover-content"]');
  const address = popover.getByRole("link", { name: "https://example.com/page" });
  await expect(address).toHaveAttribute("href", "https://example.com/page");
  const opened = page.context().waitForEvent("page");
  await address.click();
  const tab = await opened;
  expect(tab.url()).toContain("example.com");
});
