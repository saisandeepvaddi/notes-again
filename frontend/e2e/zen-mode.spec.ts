import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test.describe("zen mode", () => {
  test("hides the app chrome, leaves with Escape, and does not linger", async ({
    page,
    request,
  }) => {
    const note = await createNote(request, {
      name: uniqueName("Zen"),
      content: "Quiet reading.",
    });
    await page.goto(`/notes/${note.id}`);
    const html = page.locator("html");
    await expect(html).not.toHaveAttribute("data-zen", "on");
    await expect(page.locator("[data-slot=sidebar]").first()).toBeVisible();

    await page.getByRole("button", { name: "Zen", exact: true }).click();
    await expect(html).toHaveAttribute("data-zen", "on");
    await expect(page.locator("[data-slot=sidebar]").first()).toBeHidden();
    await expect(page.getByRole("button", { name: "Exit zen" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(html).not.toHaveAttribute("data-zen", "on");
    await expect(page.locator("[data-slot=sidebar]").first()).toBeVisible();

    await page.getByRole("button", { name: "Zen", exact: true }).click();
    await page.getByRole("button", { name: "Exit zen" }).click();
    await expect(html).not.toHaveAttribute("data-zen", "on");

    await page.getByRole("button", { name: "Zen", exact: true }).click();
    await page.goto("/notes");
    await expect(html).not.toHaveAttribute("data-zen", "on");
  });
});
