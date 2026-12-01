import { describe, expect, it } from "vitest";
import { createMarkdown } from "@/markdown/render";

const md = createMarkdown();
const render = (text: string) => md.renderAsync(text);

describe("markdown renderer", () => {
  it("renders inline and block math with KaTeX", async () => {
    const html = await render("Euler: $e^{i\\pi}+1=0$\n\n$$\n\\int_0^1 x^2\\,dx = \\tfrac13\n$$\n");
    expect(html).toContain("katex");
    expect(html).toContain("katex-display");
  });

  it("keeps a malformed formula visible instead of throwing", async () => {
    const html = await render("$\\frac{1}$ and $\\badmacro$");
    expect(html).toContain("katex");
  });

  it("renders task lists, footnotes, alerts and highlights", async () => {
    const html = await render(
      "- [x] done\n- [ ] todo\n\nText[^1] ==marked==\n\n[^1]: Note.\n\n> [!WARNING]\n> careful\n",
    );
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("footnote");
    expect(html).toContain("markdown-alert");
    expect(html).toContain("<mark>");
  });

  it("marks mermaid fences for client rendering and still highlights code", async () => {
    const html = await render("```mermaid\ngraph TD; A-->B\n```\n\n```ts\nconst a = 1;\n```\n");
    expect(html).toContain('class="mermaid-block"');
    expect(html).toContain("graph TD; A--&gt;B");
    expect(html).toContain("shiki");
  });

  it("turns media links into players and embeds", async () => {
    const html = await render(
      "![clip](https://x.test/a.mp4)\n\n![song](https://x.test/a.mp3)\n\n![talk](https://youtu.be/dQw4w9WgXcQ)\n\n![pic](https://x.test/a.png)",
    );
    expect(html).toContain("<video");
    expect(html).toContain("<audio");
    expect(html).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(html).toContain('<img src="https://x.test/a.png"');
  });

  it("keeps attachment and note links resolvable", async () => {
    const uid = "a".repeat(32);
    const html = await render(`![p](attachment:${uid}) [n](note:${uid}) [e](https://e.test)`);
    expect(html).toContain(`data-attachment="${uid}"`);
    expect(html).toContain(`data-note-link="${uid}"`);
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("passes raw HTML through so the sanitizer can decide", async () => {
    const html = await render("<details><summary>More</summary>\n\nHidden **text**\n\n</details>");
    expect(html).toContain("<details>");
    expect(html).toContain("<strong>text</strong>");
  });
});

describe("note syntax beyond CommonMark", () => {
  it("renders titled, typed and foldable callouts", async () => {
    const titled = await render("> [!note] My title\n> body text\n");
    expect(titled).toContain("markdown-alert");
    expect(titled).toContain("My title");
    expect(titled).toContain("body text");
    expect(titled).not.toContain("[!note]");
    const folded = await render("> [!TIP]- Hidden\n> secret\n");
    expect(folded).toContain("<details");
    expect(folded).not.toMatch(/<details[^>]* open/);
    expect(folded).toContain("<summary");
    const open = await render("> [!warning]+ Open\n> x\n");
    expect(open).toMatch(/<details[^>]* open/);
    expect(open).toContain("markdown-alert-warning");
    const bare = await render("> [!danger]\n");
    expect(bare).toContain("Danger");
    const quote = await render("> a plain quote\n");
    expect(quote).not.toContain("markdown-alert");
  });

  it("renders nested callouts and keeps markdown inside", async () => {
    const html = await render("> [!info] Outer\n> **bold**\n>\n> > [!bug] Inner\n> > text\n");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("markdown-alert-danger");
    expect(html.match(/markdown-alert-title/g)?.length).toBe(2);
  });

  it("renders super and subscripts, hides comments, and shows wikilinks as labels", async () => {
    const html = await render("x^2^ H~2~O a %%hidden%% b [[Some note|alias]] ![[Embedded]]\n");
    expect(html).toContain("<sup>2</sup>");
    expect(html).toContain("<sub>2</sub>");
    expect(html).not.toContain("hidden");
    expect(html).toContain(">alias</span>");
    expect(html).toContain("wikilink-embed");
    const block = await render(
      "before\n\n%%\nsecret\nlines\n%%\n\nafter\n\n```\n%% kept %%\n```\n",
    );
    expect(block).not.toContain("secret");
    expect(block).toContain("after");
    expect(block).toContain("%% kept %%");
  });

  it("supports image sizes, heading anchors and PDFs", async () => {
    const html = await render(
      "![diagram|300](https://e.com/a.png)\n\n# A title\n\n# A title\n\n![doc](https://e.com/a.pdf)\n",
    );
    expect(html).toContain('width="300"');
    expect(html).toContain('alt="diagram"');
    expect(html).toContain('id="a-title"');
    expect(html).toContain('id="a-title-1"');
    expect(html).toContain('<a href="https://e.com/a.pdf"');
  });
});

describe("wikilinks do not swallow ordinary links", () => {
  it("keeps a bracketed link text such as a citation", async () => {
    const html = await render("see [[1]](/notes/7) and [[2]][ref]\n\n[ref]: https://e.com\n");
    expect(html).toContain('<a href="/notes/7"');
    expect(html).not.toContain("wikilink");
    expect(html).toContain('<a href="https://e.com"');
  });
});
