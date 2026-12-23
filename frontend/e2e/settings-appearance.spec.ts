import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test.describe("appearance settings", () => {
  test("the reading font choice applies to notes and survives a reload", async ({
    page,
    request,
  }) => {
    const note = await createNote(request, { name: uniqueName("Font"), content: "Body text" });
    await page.goto("/settings?section=appearance");
    await page.getByRole("combobox", { name: "Font" }).click();
    await page.getByRole("option", { name: "Newsreader" }).click();

    const body = page.locator(".note-page .markdown-content").first();
    await page.goto(`/notes/${note.id}`);
    await expect(body).toHaveCSS("font-family", /^"Newsreader Variable"/);

    await page.getByRole("button", { name: "Display options" }).click();
    await page.getByRole("combobox", { name: "Font" }).click();
    await page.getByRole("option", { name: "Geist", exact: true }).click();
    await expect(body).toHaveCSS("font-family", /^"Geist Variable"/);
    await page.reload();
    await expect(body).toHaveCSS("font-family", /^"Geist Variable"/);

    await page.getByRole("button", { name: "Display options" }).click();
    await page.getByRole("button", { name: "Use my defaults" }).click();
    await expect(body).toHaveCSS("font-family", /^"Newsreader Variable"/);
  });

  test("a font that isn't installed is refused by name", async ({ page }) => {
    await page.goto("/settings?section=appearance");
    await page.getByRole("combobox", { name: "Font" }).click();
    await page.getByRole("option", { name: "Other font…" }).click();
    await page.getByRole("textbox", { name: "Font name" }).fill("No Such Font 123");
    await page.getByRole("button", { name: "Use", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("No Such Font 123");
    await expect(page.locator("html")).toHaveAttribute("data-reading-font", "sans");
  });

  test("note width and editor border apply to the note page and survive a reload", async ({
    page,
  }) => {
    await page.goto("/settings?section=appearance");
    await expect(page.locator("html")).toHaveAttribute("data-note-align", "center");
    await expect(page.locator("html")).toHaveAttribute("data-note-border", "off");

    await page.getByRole("radio", { name: "Left" }).click();
    await page.getByRole("switch").click();
    await expect(page.locator("html")).toHaveAttribute("data-note-align", "left");
    await expect(page.locator("html")).toHaveAttribute("data-note-border", "on");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-note-align", "left");
    await expect(page.getByRole("radio", { name: "Left" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("switch")).toBeChecked();

    await page.getByRole("radio", { name: "Centered" }).click();
    await page.getByRole("switch").click();
    await expect(page.locator("html")).toHaveAttribute("data-note-align", "center");
    await expect(page.locator("html")).toHaveAttribute("data-note-border", "off");
  });

  test("reading layout presets and fine controls apply and persist", async ({ page }) => {
    await page.goto("/settings?section=appearance");
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-text-size", "medium");
    await expect(page.getByRole("radio", { name: /^Comfortable A medium/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await page.getByRole("radio", { name: /^Large print/ }).click();
    await expect(html).toHaveAttribute("data-text-size", "xlarge");
    await expect(html).toHaveAttribute("data-line", "relaxed");
    await expect(html).toHaveAttribute("data-gap", "airy");

    await page
      .getByRole("radiogroup", { name: /^Line length/ })
      .getByRole("radio", { name: "Wide" })
      .click();
    await expect(html).toHaveAttribute("data-measure", "wide");
    await expect(page.getByRole("radio", { name: /^Large print/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );

    await page.reload();
    await expect(html).toHaveAttribute("data-measure", "wide");
    await expect(html).toHaveAttribute("data-text-size", "xlarge");

    await page.getByRole("radio", { name: /^Comfortable A medium/ }).click();
    await expect(html).toHaveAttribute("data-text-size", "medium");
    await expect(html).toHaveAttribute("data-measure", "comfortable");
  });

  test("sections are reachable from the settings tabs", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("tab", { name: "API tokens" }).click();
    await expect(page).toHaveURL(/section=tokens/);
    await expect(page.getByRole("heading", { name: "API tokens" })).toBeVisible();
  });
});
