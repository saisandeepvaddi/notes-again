import { expect, test } from "@playwright/test";
import { API_URL, createNote, uniqueName } from "./support/api";

test.describe("AI kill switch", () => {
  test("off hides every AI surface and the server refuses AI requests; on brings them back", async ({
    page,
    request,
  }) => {
    await request.put(`${API_URL}/ai/config`, {
      data: { provider: "openai", model: "gpt-4.1-mini", api_key: "sk-e2e-never-real" },
    });
    await request.put(`${API_URL}/ai/enabled`, { data: { enabled: true } });
    const note = await createNote(request, { name: uniqueName("Switch"), content: "Body" });

    await page.goto(`/notes/${note.id}`);
    await expect(page.getByRole("button", { name: "Ask AI", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "AI chat" })).toBeVisible();

    await page.goto("/settings?section=discuss");
    const toggle = page.getByRole("switch", { name: "Use AI features" });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Remove key and chats" })).toBeVisible();
    await expect(page.getByRole("link", { name: "AI chat" })).toHaveCount(0);

    await page.goto(`/notes/${note.id}`);
    await expect(page.getByRole("button", { name: "Display options" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ask AI", exact: true })).toHaveCount(0);

    await page.goto("/chat");
    await expect(page).toHaveURL(/\/settings\?section=discuss/);

    const refused = await request.post(`${API_URL}/chat`, {
      data: { stored: true, question: "hi", scope: { kind: "library" } },
    });
    expect(refused.status()).toBe(403);

    await page.goto("/settings?section=discuss");
    await page.getByRole("switch", { name: "Use AI features" }).click();
    await expect(page.getByRole("switch", { name: "Use AI features" })).toBeChecked();
    await page.goto(`/notes/${note.id}`);
    await expect(page.getByRole("button", { name: "Ask AI", exact: true })).toBeVisible();
  });
});
