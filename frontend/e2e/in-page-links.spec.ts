import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

const SOURCE = "https://example.com/posts/ssh";
const filler = "A paragraph of text.\n\n".repeat(40);

test("a clipped table of contents jumps to its headings, and the Contents button uses the article's own name", async ({
  page,
  request,
}) => {
  const note = await createNote(request, {
    name: uniqueName("toc"),
    content: `---\nsource_url: "${SOURCE}"\n---\n\n## Table of Contents\n\n- [Setup](#setup)\n- [Old clip](${SOURCE}#talking-to-the-master)\n\n## Setup\n\n${filler}### Talking to the Master\n\n${filler}`,
  });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole("radio", { name: "Read" }).click();
  const heading = page.getByRole("heading", { name: "Talking to the Master" });
  await page.getByRole("link", { name: "Old clip" }).click();
  await expect(page).toHaveURL(new RegExp(`/notes/${note.id}$`));
  await expect(heading).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("link", { name: "Setup", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Setup", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Table of Contents" })).toBeVisible();
});
