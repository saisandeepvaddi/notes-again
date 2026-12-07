// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { anchorTarget, inPageFragment, sourceUrlOf } from "../src/markdown/anchors";
import { createMarkdown } from "../src/markdown/render";

const SOURCE = "https://example.com/posts/article?x=1";

describe("in-page links in clipped articles", () => {
  it("treats #fragments and links to the clipped page itself as in-page", () => {
    expect(inPageFragment("#talking-to-the-master", null)).toBe("talking-to-the-master");
    expect(inPageFragment(`${SOURCE}#talking`, SOURCE)).toBe("talking");
    expect(inPageFragment("https://example.com/posts/article?x=1#%C3%A9t%C3%A9", SOURCE)).toBe(
      "été",
    );
  });

  it("leaves other pages and plain links alone", () => {
    expect(inPageFragment("https://example.com/posts/other#a", SOURCE)).toBeNull();
    expect(inPageFragment(SOURCE, SOURCE)).toBeNull();
    expect(inPageFragment("https://example.com/posts/article?x=1#a", null)).toBeNull();
  });

  it("reads the source from the note's frontmatter", () => {
    expect(sourceUrlOf(`---\nsource_url: "${SOURCE}"\n---\n\n# T`)).toBe(SOURCE);
    expect(sourceUrlOf("# no frontmatter")).toBeNull();
  });

  it("finds the heading the capture linked to", async () => {
    const html = await createMarkdown().renderAsync(
      "## Talking to the\u00a0Master\n\n## Notes\n\n## Notes",
    );
    const root = document.createElement("div");
    root.innerHTML = html;
    expect(anchorTarget(root, "talking-to-the-master")?.tagName).toBe("H2");
    expect(anchorTarget(root, "notes-1")?.tagName).toBe("H2");
    expect(anchorTarget(root, "missing")).toBeNull();
  });
});
