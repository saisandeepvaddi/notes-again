import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test.describe("keyboard shortcuts", () => {
  test("navigates, opens help and drives a note", async ({ page, request }) => {
    const name = uniqueName("Shortcut note");
    const note = await createNote(request, { name, content: "Body for shortcuts." });

    await page.goto("/trash");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("n");
    await expect(page).toHaveURL(/\/notes\/new/);

    await page.goto("/trash");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("?");
    const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(help).toBeVisible();
    const search = help.getByRole("textbox", { name: "Search shortcuts" });
    await expect(search).toBeFocused();
    await search.fill("markdown source");
    await expect(help.locator("mark").filter({ hasText: /^Markdown$/ })).toBeVisible();
    await expect(help.locator("mark").filter({ hasText: /^source$/ })).toBeVisible();
    await expect(help.getByText("Go to trash")).toBeHidden();
    await search.fill("zzzz");
    await expect(help.getByText("No shortcuts match.")).toBeVisible();
    await search.fill("");
    await page.keyboard.press("n");
    await expect(page).toHaveURL(/\/trash/);
    await page.keyboard.press("Escape");
    await expect(help).toBeHidden();
    await page.keyboard.press("g");
    await page.keyboard.press("n");
    await expect(page).toHaveURL(/\/notes(\?.*)?$/);

    await page.goto(`/notes?q=${encodeURIComponent(name)}`);
    await expect(page.locator(`[data-note-id="${note.id}"]`)).toBeVisible();
    await page.keyboard.press("j");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/notes/${note.id}$`));

    const mode = page.getByRole("radiogroup", { name: "Note view" });
    await expect(mode).toBeVisible();
    await page.keyboard.press("r");
    await expect(mode.getByRole("radio", { name: "Read" })).toBeChecked();
    await page.keyboard.press("e");
    await expect(mode.getByRole("radio", { name: "Edit" })).toBeChecked();
    const editor = page.locator(".note-column [contenteditable='true']").first();
    await expect(editor).toBeFocused();
    await page.keyboard.press("u");
    await expect(page).toHaveURL(new RegExp(`/notes/${note.id}$`));
    await page.keyboard.press("Escape");
    await page.keyboard.press("t");
    await expect(page.getByRole("textbox", { name: "Note title" })).toBeFocused();
  });

  test("can be searched and changed in settings", async ({ page }) => {
    await page.goto("/settings?section=shortcuts");
    await page.getByRole("textbox", { name: "Search shortcuts" }).fill("new note");
    await page.getByRole("button", { name: "Change shortcut: New note" }).click();
    await page.keyboard.press("q");
    await expect(page.locator("kbd", { hasText: /^q$/ })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
    await page.keyboard.press("q");
    await expect(page).toHaveURL(/\/notes\/new/);
  });
});
