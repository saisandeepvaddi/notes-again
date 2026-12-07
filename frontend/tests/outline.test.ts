import { describe, expect, it } from "vitest";
import { contentsHeading, extractOutline, outlineLabel } from "@/notes/outline";

describe("extractOutline", () => {
  it("lists headings in order and ignores code fences", () => {
    const items = extractOutline(
      "# One\ntext\n```md\n# not a heading\n```\n## Two *styled* ##\n### [Link](x) three\n####### seven",
    );
    expect(items.map((item) => [item.level, item.title])).toEqual([
      [1, "One"],
      [2, "Two styled"],
      [3, "Link three"],
    ]);
  });
});

describe("outlineLabel", () => {
  const outline = (markdown: string) => extractOutline(markdown);

  it("uses the article's own contents heading as the button text", () => {
    const items = outline("# T\n\n## Table of Contents\n\n## One\n\n## Two\n");
    expect(outlineLabel(items)).toBe("Table of Contents");
    expect(contentsHeading(items)?.title).toBe("Table of Contents");
  });

  it("recognises other common names and keeps the author's wording", () => {
    expect(outlineLabel(outline("## One\n\n## In this article\n\n## Two\n"))).toBe(
      "In this article",
    );
    expect(outlineLabel(outline("## On this page:\n\n## A\n\n## B\n"))).toBe("On this page:");
  });

  it("falls back to Contents when the article has none, and keeps long labels short", () => {
    expect(outlineLabel(outline("## One\n\n## Two\n\n## Three\n"))).toBe("Contents");
    expect(outlineLabel([])).toBe("Contents");
  });
});
