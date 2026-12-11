import { expect, test } from "@playwright/test";
import { API_URL, createNote, uniqueName } from "./support/api";

test("duplicating a note opens the copy, and a saved template starts a new note", async ({
  page,
  request,
}) => {
  const name = uniqueName("Shape");
  const note = await createNote(request, { name, content: "## Idea" });
  await page.goto(`/notes/${note.id}`);
  const actions = page.getByRole("button", { name: "More note actions" });

  await actions.click();
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page).not.toHaveURL(new RegExp(`/notes/${note.id}$`));
  await expect(page.getByText(`${name} (copy)`).first()).toBeVisible();

  await page.goto(`/notes/${note.id}`);
  await actions.click();
  await page.getByRole("button", { name: "Save as template" }).click();
  await expect(page.getByText("Saved to the Templates project")).toBeVisible();

  await page.goto("/notes/new");
  await page.getByRole("button", { name: "Template", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page).toHaveURL(/\/notes\/\d+$/);
  const id = Number(page.url().split("/").pop());
  const made = await (await request.get(`${API_URL}/notes/${id}`)).json();
  expect(made.name).toBe(name);
  expect(made.content).toBe("## Idea");
  expect(made.in_review).toBe(true);
  expect(made.project).toBeNull();
});

test("deleting a project with one note says it stays", async ({ page, request }) => {
  const name = uniqueName("Solo");
  const project = await (
    await request.post(`${API_URL}/projects/create`, { data: { name } })
  ).json();
  await createNote(request, { name: uniqueName("Only"), content: "x", project_id: project.id });
  await page.goto("/notes");
  const sidebar = page.locator('[data-slot="sidebar"]');
  await sidebar.getByRole("link", { name }).hover();
  await sidebar.getByRole("button", { name: `Delete ${name}` }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Its 1 note stays in All Notes");
});
