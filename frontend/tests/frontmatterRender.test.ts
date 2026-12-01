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
