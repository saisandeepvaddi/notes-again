import { expect, test } from "@playwright/test";
import { API_URL, createNote, uniqueName } from "./support/api";

test.describe("review session", () => {
  test("rating a due note's reminder marks it reviewed and reschedules it", async ({
    page,
    request,
  }) => {
    const note = await createNote(request, {
      name: uniqueName("Due note"),
      content: "Recall me please.",
      first_reminder_at: "1970-01-01T00:00:00Z",
    });

    await page.goto("/review");
    await expect(page.getByText(note.name, { exact: true })).toBeVisible();
    await expect(page.getByText("Recall me please.")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Good/ })).toHaveCount(0);
    await page.keyboard.press("Space");
    await expect(page.getByText("Recall me please.")).toBeVisible();
    for (const rating of ["Again", "Hard", "Good", "Easy"]) {
      await expect(
        page.getByRole("button", { name: new RegExp(`${rating}.*(?:minutes?|hours?|days?)`) }),
      ).toBeVisible();
    }

    await page.getByRole("button", { name: /Good/ }).click();

    const returns = page.getByRole("region", { name: "When they come back" });
    const end = page.getByRole("button", { name: "End session" });
    await expect(page.getByRole("heading", { name: note.name })).toHaveCount(0);
    if (await end.isVisible()) await end.click();
    await expect(returns.getByRole("link", { name: note.name })).toBeVisible();
    await expect(returns.getByRole("listitem").filter({ hasText: note.name })).toContainText(
      /in \d+ (minutes?|hours?|days?|months?)/,
    );

    const response = await request.get(`${API_URL}/notes/${note.id}`);
    const updated = await response.json();
    const reviewed = updated.reminders.filter(
      (r: { reviewed_at: string | null }) => r.reviewed_at !== null,
    );
    const pending = updated.reminders.filter(
      (r: { reviewed_at: string | null }) => r.reviewed_at === null,
    );
    expect(reviewed).toHaveLength(1);
    expect(reviewed[0].rating).toBe("good");
    expect(pending).toHaveLength(1);
    expect(new Date(pending[0].remind_at).getTime()).toBeGreaterThan(Date.now());

    await page.goto(`/notes/${note.id}`);
    await page.getByRole("button", { name: "Note details" }).click();
    const details = page.getByRole("region", { name: "Note details" });
    await expect(details.getByRole("heading", { name: "Review history" })).toBeVisible();
    await expect(details.getByText("Good", { exact: true })).toBeVisible();
  });

  test("every rated note is listed and the list scrolls", async ({ page, request }) => {
    for (let i = 0; i < 9; i++) {
      await createNote(request, {
        name: uniqueName("Scroll note"),
        first_reminder_at: "1970-01-01T00:00:00Z",
      });
    }
    await page.goto("/review");
    for (let i = 0; i < 9; i++) {
      await page.getByRole("button", { name: "Show note" }).click();
      await page.getByRole("button", { name: /Good.*(?:minutes?|hours?|days?)/ }).click();
      await expect(
        page.getByText(new RegExp(`^${i + 1} of `)).or(page.getByText("Session complete")),
      ).toBeVisible();
    }
    const end = page.getByRole("button", { name: "End session" });
    if (await end.isVisible()) await end.click();

    const list = page.getByRole("region", { name: "When they come back" }).getByRole("list");
    await expect(list.getByRole("listitem")).toHaveCount(9);
    await list.hover();
    await page.mouse.wheel(0, 2000);
    await expect(list.getByRole("listitem").last()).toBeInViewport();
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });

  test("opening a due note outside review shows it straight away", async ({ page, request }) => {
    const note = await createNote(request, {
      name: uniqueName("Opened directly"),
      content: "Visible at once.",
      first_reminder_at: "1970-01-01T00:00:00Z",
    });
    await page.goto(`/notes?q=${encodeURIComponent(note.name)}`);
    await expect(page.getByText("Visible at once.")).toBeVisible();
    await page.goto(`/notes/${note.id}`);
    await expect(page.getByText("Visible at once.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Show note" })).toHaveCount(0);
  });

  test("editing a note mid-review keeps the session's progress", async ({ page, request }) => {
    for (let i = 0; i < 2; i++) {
      await createNote(request, {
        name: uniqueName("Edit mid-review"),
        first_reminder_at: "1970-01-01T00:00:00Z",
      });
    }
    await page.goto("/review");
    await expect(page.getByRole("button", { name: "Show note" })).toBeVisible();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: /Good/ }).click();
    await expect(page.getByText(/^1 of /)).toBeVisible();
    await page.keyboard.press("e");
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    await page.goBack();
    await expect(page.getByText(/^1 of /)).toBeVisible();
  });

  test("a failed load offers a retry instead of ending the session", async ({ page, request }) => {
    for (let i = 0; i < 2; i++) {
      await createNote(request, {
        name: uniqueName("Failed load"),
        first_reminder_at: "1970-01-01T00:00:00Z",
      });
    }
    let calls = 0;
    let broken = true;
    await page.route("**/api/notes/due*", async (route) => {
      calls += 1;
      if (calls > 1 && broken) return route.abort();
      const response = await route.fetch();
      const body = await response.json();
      return route.fulfill({ response, json: { ...body, items: body.items.slice(0, 1) } });
    });
    await page.goto("/review");
    await expect(page.getByRole("button", { name: "Show note" })).toBeVisible();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: /Good/ }).click();
    await expect(page.getByText("Couldn't load the next notes")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Session complete")).toHaveCount(0);
    broken = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("button", { name: "Show note" })).toBeVisible();
  });

  test("a note not yet due does not appear in the review queue", async ({ page, request }) => {
    const farFuture = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365).toISOString();
    const note = await createNote(request, {
      name: uniqueName("Not-yet-due note"),
      first_reminder_at: farFuture,
    });

    await page.goto("/review");
    await expect(page.getByText(note.name, { exact: true })).toHaveCount(0);
  });
});
