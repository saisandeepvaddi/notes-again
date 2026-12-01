import { expect, test } from "@playwright/test";
import { API_URL, createNote, uniqueName } from "./support/api";

const sse = (events: unknown[]) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

test.describe("library chat", () => {
  test("asks about the library, shows the passages sent and flags unverified citations", async ({
    page,
    request,
  }) => {
    const note = await createNote(request, {
      name: uniqueName("Chat source"),
      content: "Mitochondria make ATP.",
    });
    const bodies: Record<string, unknown>[] = [];
    await page.route("**/api/chat", async (route) => {
      bodies.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: sse([
          {
            type: "sources",
            passages: [
              {
                n: 1,
                note_id: note.id,
                note_uid: "u1",
                title: note.name,
                text: "Mitochondria make ATP.",
              },
            ],
            provider: "openai",
            model: "gpt-4.1-mini",
          },
          { type: "delta", text: "ATP comes from mitochondria [1], and also [3]." },
          { type: "done" },
        ]),
      });
    });

    await page.request.put(`${API_URL}/ai/config`, {
      data: { provider: "openai", model: "gpt-4.1-mini", api_key: "sk-e2e-never-real" },
    });
    await page.request.put(`${API_URL}/ai/enabled`, { data: { enabled: true } });
    await page.goto("/chat");
    await page.getByLabel("Your question").fill("Where does ATP come from?");
    await page.getByRole("button", { name: "Send", exact: true }).click();

    await expect(page.getByRole("link", { name: "[1]", exact: true }).first()).toBeVisible();
    await expect(page.getByText("[3] did not match any passage that was sent")).toBeVisible();
    await page.getByText("What was sent").click();
    await expect(page.getByText("Mitochondria make ATP.").first()).toBeVisible();
    expect(bodies[0]).toMatchObject({
      scope: { kind: "library" },
      stored: true,
      question: "Where does ATP come from?",
    });

    const after = await (await request.get(`${API_URL}/notes/${note.id}`)).json();
    expect(after.content).toBe(note.content);
  });

  test("a project scope must be chosen before sending", async ({ page }) => {
    await page.request.put(`${API_URL}/ai/config`, {
      data: { provider: "openai", model: "gpt-4.1-mini", api_key: "sk-e2e-never-real" },
    });
    await page.request.put(`${API_URL}/ai/enabled`, { data: { enabled: true } });
    await page.goto("/chat");
    await page.getByLabel("Ask about").selectOption("project");
    await page.getByLabel("Your question").fill("Anything?");
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  });

  test("conversations are kept and can be reopened or deleted", async ({ page }) => {
    await page.request.put(`${API_URL}/ai/config`, {
      data: { provider: "openai", model: "gpt-4.1-mini", api_key: "sk-e2e-never-real" },
    });
    await page.request.put(`${API_URL}/ai/enabled`, { data: { enabled: true } });
    await page.route("**/api/chat", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: sse([
          { type: "sources", passages: [], provider: "openai", model: "gpt-4.1-mini" },
          { type: "delta", text: "Kept answer." },
          { type: "done" },
        ]),
      }),
    );
    const question = uniqueName("Remember me");
    await page.goto("/chat");
    await page.getByLabel("Your question").fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Kept answer.")).toBeVisible();

    await page.reload();
    await page.getByRole("button", { name: /History/ }).click();
    await page.getByRole("button", { name: question, exact: true }).click();
    await expect(page.getByText("Kept answer.")).toBeVisible();
    await expect(page.locator("[data-slot=bubble-content]", { hasText: question })).toBeVisible();

    await page.getByRole("button", { name: `Delete chat: ${question}` }).click();
    await expect(page.getByRole("button", { name: question, exact: true })).toHaveCount(0);
  });
});
