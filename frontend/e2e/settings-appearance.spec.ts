import { expect, test } from "@playwright/test";

test.describe("appearance settings", () => {
  test("the reading font choice applies to notes and survives a reload", async ({ page }) => {
    await page.goto("/settings?section=appearance");

    await page.getByRole("radio", { name: /^Serif/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-reading-font", "serif");

    await page.goto("/notes");
    await expect(page.locator("html")).toHaveAttribute("data-reading-font", "serif");

    await page.goto("/settings");
    await page.getByRole("radio", { name: /^Sans-serif/ }).click();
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
