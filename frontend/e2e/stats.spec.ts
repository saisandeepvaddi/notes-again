import { expect, test } from "@playwright/test";
import { API_URL, createNote, uniqueName } from "./support/api";

test("a review shows up in the statistics", async ({ page, request }) => {
  const note = await createNote(request, { name: uniqueName("Stat") });
  const reminder = note.reminders[0];
  await request.patch(`${API_URL}/notes/reminders/${reminder.id}/now`, {
    data: { action: "review", rating: "good" },
  });
  const stats = await (await request.get(`${API_URL}/stats?offset=0`)).json();
  expect(stats.reviewed_today).toBeGreaterThan(0);

  await page.goto("/review");
  await page.getByRole("link", { name: "Statistics" }).click();
  await expect(page.getByRole("heading", { name: "Statistics" })).toBeVisible();
  const chart = page.getByRole("region", { name: "Reviews in the last 30 days" });
  await chart.getByText("Show numbers").click();
  await expect(chart.getByRole("table")).toBeVisible();
  await expect(page.getByRole("region", { name: "Due in the next 14 days" })).toBeVisible();
});
