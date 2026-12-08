import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test("buttons show their keyboard shortcut", async ({ page, request }) => {
  const note = await createNote(request, { name: uniqueName("keys"), content: "text" });
  await page.goto(`/notes/${note.id}`);
  const view = page.getByRole("radiogroup", { name: "Note view" });
  await expect(view.getByRole("radio", { name: "Edit" })).toContainText("e");
  await expect(view.getByRole("radio", { name: "Source" }).locator("kbd")).toHaveText("m");
  await expect(view.getByRole("radio", { name: "Read" }).locator("kbd")).toHaveText("r");
  await page.getByRole("button", { name: "More note actions" }).click();
  await expect(page.getByRole("button", { name: "Copy as Markdown" }).locator("kbd")).toHaveText(
    "c",
  );
});
