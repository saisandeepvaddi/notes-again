import { expect, test } from "@playwright/test";
import { createProject, uniqueName } from "./support/api";

test.describe("starting a note inside a project", () => {
  test("right-clicking a project in the sidebar starts a note in it", async ({ page, request }) => {
    const project = await createProject(request, uniqueName("Context project"));
    await page.goto("/notes");
    await page.getByRole("link", { name: project.name, exact: true }).click({ button: "right" });
    await page.getByRole("menuitem", { name: `New note in ${project.name}` }).click();
    await expect(page).toHaveURL(/\/notes\/new/);
    await expect(page.locator("main").getByText(project.name, { exact: true })).toBeVisible();
    const name = uniqueName("Inside project");
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(/\/notes/);
    await page.goto(`/notes?projectId=${project.id}`);
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  });

  test("the new note shortcut on a project's list keeps that project", async ({
    page,
    request,
  }) => {
    const project = await createProject(request, uniqueName("Filtered project"));
    await page.goto(`/notes?projectId=${project.id}`);
    await page.keyboard.press("n");
    await expect(page).toHaveURL(new RegExp(`projectId=${project.id}`));
    await expect(page.locator("main").getByText(project.name, { exact: true })).toBeVisible();
  });
});
