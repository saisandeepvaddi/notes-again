import { expect, test } from "@playwright/test";

test("copy diagnostics puts a redacted report with app errors on the clipboard", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/settings?section=system");
  await expect(page.getByRole("button", { name: "Copy diagnostics" })).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(
      new ErrorEvent("error", {
        error: new Error('broke on "Dear diary" at jane@example.com'),
      }),
    );
  });

  await page.getByRole("button", { name: "Copy diagnostics" }).click();
  await expect(page.getByText("Diagnostics copied")).toBeVisible();

  const report = await page.evaluate(() => navigator.clipboard.readText());
  expect(report).toContain("Notes Again diagnostics");
  expect(report).toContain("uncaught: Error: broke on");
  expect(report).not.toContain("diary");
  expect(report).not.toContain("jane");
});
