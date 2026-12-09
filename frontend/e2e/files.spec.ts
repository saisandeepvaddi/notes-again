import { expect, test, type Page, type Route } from "@playwright/test";
import { API_URL, uniqueName } from "./support/api";

interface Calls {
  opens: { path: string; confirmed: boolean }[];
  saves: { path: string; content: string; expected_hash: string | null; force: boolean }[];
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function fakeDisk(
  page: Page,
  options: { content: string; confirmFirst?: boolean; conflictFirst?: boolean },
): Promise<Calls> {
  const calls: Calls = { opens: [], saves: [] };
  await page.route("**/api/desktop/files/open", async (route) => {
    const body = route.request().postDataJSON();
    calls.opens.push(body);
    if (options.confirmFirst && !body.confirmed) {
      return json(route, 409, { detail: `confirm:${body.path}` });
    }
    return json(route, 200, {
      path: body.path,
      name: String(body.path).split("/").pop(),
      content: options.content,
      hash: "h1",
      modified_ms: 1,
    });
  });
  await page.route("**/api/desktop/files/save", async (route) => {
    const body = route.request().postDataJSON();
    calls.saves.push(body);
    if (options.conflictFirst && !body.force) {
      return json(route, 409, { detail: "changed: the file was changed outside Notes Again." });
    }
    return json(route, 200, { hash: "h2", modified_ms: 2 });
  });
  await page.route("**/api/desktop/files/recent", (route) => json(route, 200, []));
  return calls;
}

const target = (path: string) => `/file?path=${encodeURIComponent(path)}`;

test.describe("files opened from disk", () => {
  test("open read-only, relative links and images use the file's folder", async ({ page }) => {
    await fakeDisk(page, {
      content:
        "# Demo\n\nSee [next](./next.md) and ![pic](img/pic.png) and [site](https://example.com).",
    });
    await page.goto(target("/tmp/docs/demo.md"));
    await expect(page.getByRole("heading", { name: "Demo" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("radio", { name: "Read" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("link", { name: "next" })).toHaveAttribute(
      "href",
      "/file?path=%2Ftmp%2Fdocs%2Fnext.md",
    );
    await expect(page.locator("img[alt='pic']")).toHaveAttribute(
      "src",
      /desktop\/files\/asset\?file=%2Ftmp%2Fdocs%2Fdemo\.md&rel=img%2Fpic\.png/,
    );
    await expect(page.getByRole("tablist")).toHaveCount(0);
  });

  test("editing marks the file modified and Cmd/Ctrl+S saves it with the hash it was opened with", async ({
    page,
  }) => {
    const calls = await fakeDisk(page, { content: "plain" });
    await page.goto(target("/tmp/docs/save.md"));
    await page.getByRole("radio", { name: "Source" }).click();
    const source = page.getByLabel("Note source");
    await source.fill("plain and more");
    await expect(page.getByRole("status", { name: "Unsaved changes" })).toBeVisible();
    await page.keyboard.press("Control+s");
    await expect(page.getByRole("status", { name: "Unsaved changes" })).toHaveCount(0);
    expect(calls.saves).toEqual([
      {
        path: "/tmp/docs/save.md",
        content: "plain and more",
        expected_hash: "h1",
        force: false,
      },
    ]);
  });

  test("a file changed on disk offers overwrite instead of losing either version", async ({
    page,
  }) => {
    const calls = await fakeDisk(page, { content: "mine", conflictFirst: true });
    await page.goto(target("/tmp/docs/conflict.md"));
    await page.getByRole("radio", { name: "Source" }).click();
    await page.getByLabel("Note source").fill("mine edited");
    await page.keyboard.press("Control+s");
    await expect(page.getByText("The file changed on disk")).toBeVisible();
    await page.getByRole("button", { name: "Overwrite" }).click();
    await expect(page.getByText("The file changed on disk")).toHaveCount(0);
    expect(calls.saves.map((save) => save.force)).toEqual([false, true]);
  });

  test("a link-opened file asks before it opens and then opens read-only", async ({ page }) => {
    const calls = await fakeDisk(page, { content: "# Later", confirmFirst: true });
    await page.goto(target("/tmp/elsewhere/ask.md"));
    await expect(page.getByText("Open this file?")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Later" })).toHaveCount(0);
    await page.getByRole("button", { name: "Open file" }).click();
    await expect(page.getByRole("heading", { name: "Later" })).toBeVisible();
    expect(calls.opens[0].confirmed).toBe(false);
    expect(calls.opens.at(-1)?.confirmed).toBe(true);
  });

  test("Add to library creates a Note only and leaves the file alone", async ({
    page,
    request,
  }) => {
    const name = uniqueName("Disk");
    const calls = await fakeDisk(page, { content: `# ${name}\n\nBody from disk.` });
    await page.goto(target(`/tmp/docs/${name}.md`));
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await page.getByRole("button", { name: "More file actions" }).click();
    await page.getByRole("button", { name: "Add to library" }).click();
    await expect
      .poll(async () => {
        const list = await (
          await request.get(
            `${API_URL}/notes/list?status=note-only&search=${encodeURIComponent(name)}`,
          )
        ).json();
        return JSON.stringify(list).includes("Body from disk.");
      })
      .toBe(true);
    expect(calls.saves).toHaveLength(0);
  });
});
