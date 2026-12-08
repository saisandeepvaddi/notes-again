import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("line numbers are off until chosen, then show in code blocks and the Source view", async ({
  page,
  request,
}) => {
  const note = await createNote(request, {
    name: uniqueName("numbers"),
    content: "```js\nconst a = 1;\nconst b = 2;\n```\n",
  });
  await page.goto(`/notes/${note.id}`);
  await page.getByRole("radio", { name: "Read" }).click();
  const line = page.locator("pre.shiki .line").first();
  const shown = () => line.evaluate((node) => getComputedStyle(node, "::before").display);
  await expect.poll(shown).toBe("none");
  await page.getByRole("button", { name: "Display options" }).click();
  await page
    .getByRole("radiogroup", { name: "Line numbers" })
    .getByRole("radio", { name: "On" })
    .click();
  await page.keyboard.press("Escape");
  await expect.poll(shown).toBe("inline-block");
  await page.getByRole("radio", { name: "Source" }).click();
  await expect(page.getByTestId("source-line-numbers")).toContainText("4");
});
