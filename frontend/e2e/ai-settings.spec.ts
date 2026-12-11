import { expect, test } from "@playwright/test";
import { API_URL } from "./support/api";

test("a provider and model are picked from the searchable list and saved", async ({
  page,
  request,
}) => {
  await request.put(`${API_URL}/ai/enabled`, { data: { enabled: true } });
  await request.delete(`${API_URL}/ai/config`);
  await page.goto("/settings?section=discuss");
  await expect(page.getByRole("heading", { name: "AI settings" })).toBeVisible();

  await page.getByLabel("Provider", { exact: true }).click();
  await page.getByPlaceholder("Search providers…").fill("groq");
  await page.getByRole("option", { name: "Groq" }).click();
  await page.getByLabel("Model", { exact: true }).click();
  await page.getByPlaceholder("Search models or type an ID…").fill("my-own/model");
  await page.getByRole("option", { name: "Use “my-own/model”" }).click();
  await page.getByLabel("API key").fill("gsk-e2e-never-real");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();

  const view = await (await request.get(`${API_URL}/ai/config`)).json();
  expect(view).toMatchObject({
    source: "groq",
    model: "my-own/model",
    base_url: "https://api.groq.com/openai/v1",
    has_key: true,
  });
});

test("signing in with an account needs no key", async ({ page, request }) => {
  await request.put(`${API_URL}/ai/enabled`, { data: { enabled: true } });
  await request.delete(`${API_URL}/ai/config`);
  const started: unknown[] = [];
  await page.route("**/api/ai/signin/openrouter", (route) => {
    started.push(route.request().postDataJSON());
    return route.fulfill({ json: { attempt: "a1", url: "about:blank" } });
  });
  await page.route("**/api/ai/signin/attempts/a1", (route) =>
    route.fulfill({ json: { status: "done" } }),
  );
  await page.goto("/settings?section=discuss");
  await expect(page.getByRole("button", { name: "Continue with ChatGPT" })).toBeVisible();
  await expect(page.getByText("Or use an API key")).toBeVisible();
  await page.getByRole("button", { name: "Sign in with OpenRouter" }).click();
  await expect(page.getByText("Signed in.")).toBeVisible();
  expect(started).toEqual([{ origin: new URL(API_URL).origin }]);
});
