import { describe, expect, it } from "vitest";
import { createMarkdown } from "@/markdown/render";

const md = createMarkdown();
const clip =
  '---\nsource_url: "https://example.com/a?b=1"\ncaptured_at: "2026-01-01T00:00:00Z"\n---\n\nhttps://example.com/a?b=1\n\nBody text';

describe("frontmatter in rendered notes", () => {
  it("does not render clip metadata as a heading or rule", async () => {
    const html = await md.renderAsync(clip);
    expect(html).not.toContain("source_url");
    expect(html).not.toContain("<hr");
    expect(html).toContain("Body text");
  });
});

import { markdownExcerpt } from "../src/notes/markdownExcerpt";

describe("excerpt of a clipped note", () => {
  it("skips frontmatter", () => {
    expect(markdownExcerpt(clip)).toBe("https://example.com/a?b=1");
  });
});

describe("clips captured before image support", () => {
  it("shows a link that wrapped an image as the image", async () => {
    const old =
      'Before\n\n[\n\nFlow diagram titled "Gate". A (1) b.\n\n](https://substackcdn.com/image/fetch/$s_!q5Ow!,f_auto/https%3A%2F%2Fexample.com%2Fa_1920x1080.png)\n\nAfter';
    const html = await md.renderAsync(old);
    expect(html).toContain("<img");
    expect(html).toContain('alt="Flow diagram titled');
    expect(html).toContain("After");
  });

  it("leaves ordinary multi-paragraph brackets alone", async () => {
    const html = await md.renderAsync("[\n\nnot a link\n\n](https://example.com/page)");
    expect(html).not.toContain("<img");
  });
});
