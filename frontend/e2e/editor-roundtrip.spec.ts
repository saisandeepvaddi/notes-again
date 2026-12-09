import { expect, test } from "@playwright/test";
import { API_URL, createNote, uniqueName } from "./support/api";

const cases: Record<string, string> = {
  "titled callout": "Before\n\n> [!note] My title\n> body **bold**",
  "plain callout": "> [!WARNING]\n> careful",
  "folded callout": "> [!tip]- Folded\n> hidden\n>\n> more",
  "nested callout": "> [!info] Outer\n> text\n>\n> > [!bug] Inner\n> > deep",
  "details block": "Before\n\n<details><summary>More</summary>\n\ninside **text**\n\n</details>",
  "inline html": "Press <kbd>Ctrl</kbd> now",
  wikilinks: "See [[Some note]] and [[A|alias]] and ![[Embedded]]",
  "super and subscript": "x^2^ and H~2~O",
  "percent comments": "a %%hidden%% b\n\n%%\nblock\n%%",
  "html comments": "a <!-- inline --> b\n\n<!-- block comment -->",
  highlight: "==marked== text",
  autolinks: "<https://example.com/a_b_c> and <http://x.org/p>",
  "reference links": "[a][1] and [b][]\n\n[1]: https://e.com\n[b]: https://x.org",
  "plain quote": "> just a quote\n>\n> second",
  "note links": "see [Title](note:0123456789abcdef0123456789abcdef) and [File](attachment:fedcba9876543210fedcba9876543210)",
};

test.describe("visual editor keeps syntax it cannot edit", () => {
  for (const [name, source] of Object.entries(cases)) {
    test(name, async ({ page, request }) => {
      const content = `${source}\n\ntail`;
      const note = await createNote(request, { name: uniqueName("Roundtrip"), content });
      await page.goto(`/notes/${note.id}`);
      const editor = page.locator(".mdxeditor-root-contenteditable");
      await expect(editor).toBeVisible();
      await expect(page.getByText("visual editor cannot open")).toHaveCount(0);
      const tail = editor.getByText("tail", { exact: true });
      const box = (await tail.boundingBox())!;
      await tail.click({ position: { x: box.width - 1, y: box.height / 2 } });
      await page.keyboard.type(" z");
      await expect
        .poll(
          async () =>
            (await (await request.get(`${API_URL}/notes/${note.id}`)).json()).content as string,
          { timeout: 8000 },
        )
        .toBe(`${source}\n\ntail z`);
    });
  }
});

test.describe("[[ linking", () => {
  test("typing [[ opens the note picker and inserts a stable link at the cursor", async ({
    page,
    request,
  }) => {
    const target = await createNote(request, {
      name: uniqueName("Linked target"),
      content: "Target body",
    });
    const note = await createNote(request, {
      name: uniqueName("Linker"),
      content: "Start tail",
    });
    await page.goto(`/notes/${note.id}`);
    const editor = page.locator(".mdxeditor-root-contenteditable");
    await editor.getByText("Start tail").click();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("[[");
    const search = page.getByLabel("Search notes to link");
    await expect(search).toBeVisible();
    await search.fill(target.name);
    await page.getByRole("button", { name: new RegExp(target.name) }).click();
    await expect
      .poll(
        async () =>
          (await (await request.get(`${API_URL}/notes/${note.id}`)).json()).content as string,
        { timeout: 8000 },
      )
      .toMatch(new RegExp(`^Start\\[${target.name}\\]\\(note:[a-f0-9]{32}\\)\\s*tail$`));
  });
});
