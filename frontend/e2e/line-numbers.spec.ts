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
  const gutter = page.locator(".cm-editor .cm-lineNumbers").first();
  await expect(page.locator(".cm-editor").first()).toBeVisible({ timeout: 15_000 });
  await expect(gutter).toBeHidden();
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
  await page.getByRole("radio", { name: "Edit" }).click();
  await expect(gutter).toBeVisible();
  await page.getByRole("radio", { name: "Source" }).click();
  await expect(page.getByTestId("source-line-numbers")).toContainText("4");
});

test("every view numbers the same line the same way", async ({ page, request }) => {
  const note = await createNote(request, {
    name: uniqueName("numbered"),
    content:
      "# Heading\n\nFirst paragraph\n\n- apple\n  - pear\n- plum\n\n> [!note] Tip\n> Inside\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\nLast words\n",
  });
  const expected = ["1", "3", "5", "6", "7", "9", "12", "14", "16"];
  await page.goto(`/notes/${note.id}`);
  await expect(page.getByTestId("line-numbers")).toHaveCount(0);
  await page.getByRole("button", { name: "Display options" }).click();
  await page
    .getByRole("radiogroup", { name: "Line numbers" })
    .getByRole("radio", { name: "On" })
    .click();
  await page.keyboard.press("Escape");
  const numbers = page.getByTestId("line-numbers").locator("[data-line-number]");
  await expect(numbers).toHaveText(expected, { timeout: 15_000 });
  await page.getByRole("radio", { name: "Read" }).click();
  await expect(numbers).toHaveText(expected);

  const last = page.locator(".note-sheet p", { hasText: "Last words" });
  const number = numbers.last();
  const text = (await last.boundingBox())!;
  const label = (await number.boundingBox())!;
  expect(label.x + label.width).toBeLessThanOrEqual(text.x);
  expect(Math.abs(label.y + label.height / 2 - (text.y + text.height / 2))).toBeLessThan(6);

  await page.getByRole("radio", { name: "Edit" }).click();
  await page.locator('[contenteditable="true"] p', { hasText: "First paragraph" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Added");
  await expect(numbers).toHaveText(["1", "3", "5", "7", "8", "9", "11", "14", "16", "18"]);
});
