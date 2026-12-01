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

    await page.getByRole("button", { name: "Display options" }).click();
    await page.getByRole("button", { name: "Zen mode" }).click();
    await expect(html).toHaveAttribute("data-zen", "on");
    await expect(page.locator("[data-slot=sidebar]").first()).toBeHidden();
    await expect(page.getByRole("button", { name: "Exit zen" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(html).not.toHaveAttribute("data-zen", "on");
    await expect(page.locator("[data-slot=sidebar]").first()).toBeVisible();

    await page.getByRole("button", { name: "Display options" }).click();
    await page.getByRole("button", { name: "Zen mode" }).click();
    await page.getByRole("button", { name: "Exit zen" }).click();
    await expect(html).not.toHaveAttribute("data-zen", "on");

    await page.getByRole("button", { name: "Display options" }).click();
    await page.getByRole("button", { name: "Zen mode" }).click();
    await page.goto("/notes");
    await expect(html).not.toHaveAttribute("data-zen", "on");
  });
});

test.describe("per-note display options", () => {
  test("apply to one note only and can be reset to the defaults", async ({ page, request }) => {
    const first = await createNote(request, { name: uniqueName("Display A"), content: "One" });
    const second = await createNote(request, { name: uniqueName("Display B"), content: "Two" });
    await page.goto(`/notes/${first.id}`);
    const pageRoot = page.locator(".note-page");
    await expect(pageRoot).not.toHaveAttribute("data-text-size", /.+/);

    await page.getByRole("button", { name: "Display options" }).click();
    await page
      .getByRole("radiogroup", { name: "Text size" })
      .getByRole("radio", { name: "XL" })
      .click();
    await page
      .getByRole("radiogroup", { name: "Alignment" })
      .getByRole("radio", { name: "Left" })
      .click();
    await expect(pageRoot).toHaveAttribute("data-text-size", "xlarge");
    await expect(pageRoot).toHaveAttribute("data-note-align", "left");
    await expect(page.locator("html")).not.toHaveAttribute("data-text-size", "xlarge");

    await page.reload();
    await expect(pageRoot).toHaveAttribute("data-text-size", "xlarge");

    await page.goto(`/notes/${second.id}`);
    await expect(pageRoot).not.toHaveAttribute("data-text-size", /.+/);

    await page.goto(`/notes/${first.id}`);
    await page.getByRole("button", { name: "Display options" }).click();
    await page.getByRole("button", { name: "Use my defaults" }).click();
    await expect(pageRoot).not.toHaveAttribute("data-text-size", /.+/);
  });
});
