import { expect, test } from "@playwright/test";
import { API_URL } from "./support/api";

test.describe("Agent skills", () => {
  test("download the skills and create an agent token", async ({ page, request }) => {
    await request.put(`${API_URL}/ai/enabled`, { data: { enabled: true } });
    await page.goto("/settings?section=discuss");
    await expect(page.getByRole("heading", { name: "Agent skills" })).toBeVisible();
    await expect(page.getByText("notes-again-research", { exact: true })).toBeVisible();
    await expect(page.getByText("notes-again-decks", { exact: true })).toBeVisible();
    await expect(page.getByText("notes-again-server", { exact: true })).toBeVisible();

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download skills (.zip)" }).click();
    expect((await download).suggestedFilename()).toBe("notes-again-skills.zip");

    await page.getByRole("button", { name: "Create agent token" }).click();
    const env = page.getByLabel("connection command", { exact: true });
    await expect(env).toContainText("agent.json");
    const text = (await env.textContent()) ?? "";
    const token = /"token":"(nal_[^"]+)"/.exec(text)?.[1];
    expect(token).toBeTruthy();
    const tokens = await (await request.get(`${API_URL}/tokens/list`)).json();
    expect(tokens.some((item: { scope: string }) => item.scope === "agent")).toBe(true);
  });

  test("the section disappears when AI is off", async ({ page, request }) => {
    await request.put(`${API_URL}/ai/enabled`, { data: { enabled: false } });
    await page.goto("/settings?section=discuss");
    await expect(page.getByRole("switch", { name: "Use AI features" })).not.toBeChecked();
    await expect(page.getByRole("heading", { name: "Agent skills" })).toHaveCount(0);
    await request.put(`${API_URL}/ai/enabled`, { data: { enabled: true } });
  });
});
