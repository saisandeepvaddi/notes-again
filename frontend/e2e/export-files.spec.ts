import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("exporting as Markdown files downloads a ZIP and importing it again skips what is already there", async ({
  page,
  request,
}) => {
  const name = uniqueName("Files export");
  await createNote(request, { name, content: "Body for the ZIP." });
  await page.goto("/notes");
  await page.getByRole("button", { name: "Export" }).first().click();
  await page.getByRole("checkbox", { name: /Markdown files/ }).check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Export \d/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.zip$/);
  const path = await file.path();

  await page.goto("/import");
  await page.locator('input[type="file"]').setInputFiles(path);
  await expect(page.getByText(/KB loaded/)).toBeVisible();
  await page
    .getByRole("button", { name: /Preview|Check/ })
    .first()
    .click();
  await expect(page.getByText(/Skipped rows \(\d+\)/)).toBeVisible();
  await expect(page.getByText("Already in this library.").first()).toBeVisible();
});
