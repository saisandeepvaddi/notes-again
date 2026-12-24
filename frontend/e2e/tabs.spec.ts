import { expect, test } from "@playwright/test";
import { createNote, uniqueName } from "./support/api";

test.describe("tabs and split view", () => {
  test("preview tabs, new tabs, the one-instance rule, split panes and restore after reload", async ({
    page,
    request,
  }) => {
    const prefix = uniqueName("Tabs");
    const one = await createNote(request, { name: `${prefix} one`, content: "First body" });
    const two = await createNote(request, { name: `${prefix} two`, content: "Second body" });
    const three = await createNote(request, { name: `${prefix} three`, content: "Third body" });
    const list = `/notes?q=${encodeURIComponent(prefix)}`;
    const link = (id: number) => page.locator(`a[href="/notes/${id}"]`).first();
    const tabs = page.getByRole("tablist", { name: "Open notes" });

    await page.goto(list);
    await link(one.id).click();
    await expect(page).toHaveURL(new RegExp(`/notes/${one.id}$`));
    await expect(page.locator(".note-page")).toBeVisible();
    await expect(tabs).toHaveCount(0);

    await page.goBack();
    await link(two.id).click();
    await expect(page).toHaveURL(new RegExp(`/notes/${two.id}$`));
    await expect(page.locator(".note-page")).toBeVisible();
    await expect(tabs).toHaveCount(0);

    await page.goBack();
    await link(three.id).click({ button: "middle" });
    await expect(page).toHaveURL(new RegExp(`/notes/${three.id}$`));
    await expect(tabs).toHaveCount(1);
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await expect(tabs.getByRole("tab", { name: new RegExp(`${prefix} two`) })).toBeVisible();

    await tabs.getByRole("tab", { name: new RegExp(`${prefix} two`) }).click();
    await expect(page).toHaveURL(new RegExp(`/notes/${two.id}$`));
    await expect(page.getByText("Second body").first()).toBeVisible();

    await page.goto(list);
    await link(two.id).click({ button: "middle" });
    await expect(tabs.getByRole("tab")).toHaveCount(2);

    await page.goto(list);
    await link(one.id).click({ modifiers: ["Alt"] });
    await expect(page).toHaveURL(new RegExp(`/notes/${one.id}$`));
    await expect(tabs).toHaveCount(2);
    await expect(page.locator('[data-slot="resizable-handle"]')).toBeVisible();

    await page.reload();
    await expect(tabs).toHaveCount(2);
    await expect(page.getByText("First body").first()).toBeVisible();

    await tabs.nth(1).getByRole("button", { name: "Close tab" }).first().click();
    await expect(tabs).toHaveCount(1);
    await expect(page.locator('[data-slot="resizable-handle"]')).toHaveCount(0);
  });

  test("editing keeps a preview tab and pinned tabs survive a plain open", async ({
    page,
    request,
  }) => {
    const prefix = uniqueName("Keep");
    const a = await createNote(request, { name: `${prefix} a`, content: "Alpha" });
    const b = await createNote(request, { name: `${prefix} b`, content: "Beta" });
    const c = await createNote(request, { name: `${prefix} c`, content: "Gamma" });
    const list = `/notes?q=${encodeURIComponent(prefix)}`;
    const tabs = page.getByRole("tablist", { name: "Open notes" });
    const link = (id: number) => page.locator(`a[href="/notes/${id}"]`).first();

    await page.goto(list);
    await link(a.id).click();
    await page.locator(".mdxeditor-root-contenteditable").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" edited");
    await expect(page.getByText("Saved")).toBeVisible();

    await page.goto(list);
    await link(b.id).click();
    await expect(tabs.getByRole("tab")).toHaveCount(2);

    await tabs.getByRole("tab", { name: new RegExp(`${prefix} a`) }).hover();
    await tabs.getByRole("button", { name: "Tab actions" }).first().click();
    await page.getByRole("button", { name: "Pin tab" }).click();
    await page.keyboard.press("Escape");

    await page.goto(list);
    await link(c.id).click();
    await expect(tabs.getByRole("tab", { name: new RegExp(`${prefix} a`) })).toBeVisible();
    await expect(tabs.getByRole("tab", { name: new RegExp(`${prefix} c`) })).toBeVisible();
    await expect(tabs.getByRole("tab", { name: new RegExp(`${prefix} b`) })).toHaveCount(0);
  });

  test("a narrow window shows one pane and merges both panes' tabs into one strip", async ({
    page,
    request,
  }) => {
    const prefix = uniqueName("Narrow");
    const a = await createNote(request, { name: `${prefix} a`, content: "Alpha" });
    const b = await createNote(request, { name: `${prefix} b`, content: "Beta" });
    const list = `/notes?q=${encodeURIComponent(prefix)}`;
    const link = (id: number) => page.locator(`a[href="/notes/${id}"]`).first();
    await page.setViewportSize({ width: 1400, height: 800 });
    await page.goto("/notes");
    await page.goto(list);
    await link(a.id).click();
    await expect(page.locator(".note-page")).toBeVisible();
    await page.goBack();
    await link(b.id).click({ modifiers: ["Alt"] });
    await expect(page.locator('[data-slot="resizable-handle"]')).toBeVisible();

    await page.setViewportSize({ width: 800, height: 800 });
    await expect(page.locator('[data-slot="resizable-handle"]')).toHaveCount(0);
    const tabs = page.getByRole("tablist", { name: "Open notes" });
    await expect(tabs).toHaveCount(1);
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await tabs.getByRole("tab", { name: new RegExp(`${prefix} a`) }).click();
    await expect(page).toHaveURL(new RegExp(`/notes/${a.id}$`));

    await page.setViewportSize({ width: 1400, height: 800 });
    await expect(page.locator('[data-slot="resizable-handle"]')).toBeVisible();
  });

  test("the new tab button opens empty notes that keep their own drafts", async ({
    page,
    request,
  }) => {
    const prefix = uniqueName("Fresh");
    const a = await createNote(request, { name: `${prefix} a`, content: "Alpha" });
    const tabs = page.getByRole("tablist", { name: "Open notes" });
    const name = page.getByLabel("Name", { exact: true });
    const newTab = page.getByRole("button", { name: "New tab", exact: true });

    await page.goto(`/notes/${a.id}`);
    await newTab.click();
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("");
    await name.fill(`${prefix} first`);
    await expect(tabs.getByRole("tab", { name: `${prefix} first` })).toBeVisible();

    await newTab.click();
    await expect(tabs.getByRole("tab")).toHaveCount(3);
    await expect(name).toHaveValue("");
    await tabs.getByRole("tab", { name: `${prefix} first` }).click();
    await expect(name).toHaveValue(`${prefix} first`);
    await page.reload();
    await expect(name).toHaveValue(`${prefix} first`);

    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    await expect(page.locator(".note-page")).toBeVisible();
    await expect(tabs.getByRole("tab")).toHaveCount(3);
    await expect(tabs.getByRole("tab", { name: `${prefix} first` })).toBeVisible();

    await tabs.getByRole("tab", { name: "New note" }).click();
    await page.keyboard.press("Alt+w");
    await expect(tabs.getByRole("tab")).toHaveCount(2);

    await page.keyboard.press("Alt+t");
    await expect(tabs.getByRole("tab")).toHaveCount(3);
    await expect(name).toHaveValue("");
    await name.fill("Throwaway");
    page.once("dialog", (dialog) => void dialog.dismiss());
    await page.keyboard.press("Alt+w");
    await expect(name).toHaveValue("Throwaway");
    page.once("dialog", (dialog) => void dialog.accept());
    await page.keyboard.press("Alt+w");
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    const left = await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith("notes-again.new-note-draft")),
    );
    expect(left).toEqual([]);
  });

  test("a draft survives another window's tab list and Back never reopens a created one", async ({
    page,
    request,
    context,
  }) => {
    const prefix = uniqueName("Windows");
    const a = await createNote(request, { name: `${prefix} a`, content: "Alpha" });
    const b = await createNote(request, { name: `${prefix} b`, content: "Beta" });
    const tabs = page.getByRole("tablist", { name: "Open notes" });
    const name = page.getByLabel("Name", { exact: true });
    const newTab = page.getByRole("button", { name: "New tab", exact: true });
    await page.goto(`/notes/${a.id}`);
    const other = await context.newPage();
    await other.goto(`/notes/${a.id}`);
    await expect(other.locator(".note-page")).toBeVisible();

    await newTab.click();
    await name.fill(`${prefix} draft`);
    await other.getByRole("button", { name: "New tab", exact: true }).click();
    await expect(other.getByRole("tablist", { name: "Open notes" })).toBeVisible();
    await other.close();

    await page.goto(`/notes/${b.id}`);
    await tabs.getByRole("tab", { name: `${prefix} draft` }).click();
    await expect(name).toHaveValue(`${prefix} draft`);
    const draftUrl = page.url();
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    await page.goto(draftUrl);
    await expect(page).toHaveURL(/\/notes(\?.*)?$/);
  });

  test("a draft that browser storage refuses stays while switching tabs and warns on close", async ({
    page,
    request,
  }) => {
    const prefix = uniqueName("Full");
    const a = await createNote(request, { name: `${prefix} a`, content: "Alpha" });
    const tabs = page.getByRole("tablist", { name: "Open notes" });
    const name = page.getByLabel("Name", { exact: true });
    await page.goto(`/notes/${a.id}`);
    await page.getByRole("button", { name: "New tab", exact: true }).click();
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("notes-again.new-note-draft")) throw new Error("full");
        setItem.call(this, key, value);
      };
    });
    await name.fill(`${prefix} draft`);
    await tabs.getByRole("tab", { name: `${prefix} a` }).click();
    await expect(page.locator(".note-page")).toContainText("Alpha");
    await tabs.getByRole("tab", { name: `${prefix} draft` }).click();
    await expect(name).toHaveValue(`${prefix} draft`);
    page.once("dialog", (dialog) => void dialog.dismiss());
    await page.keyboard.press("Alt+w");
    await expect(name).toHaveValue(`${prefix} draft`);
  });
});
