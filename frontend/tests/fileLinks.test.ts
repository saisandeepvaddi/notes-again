import { describe, expect, it } from "vitest";
import { directoryOf, resolveRelative, rewriteRelativeLinks } from "../src/files/links";

describe("links inside a file opened from disk", () => {
  it("resolves relative paths against the file's folder without leaving the root", () => {
    expect(resolveRelative("/home/me/docs/a.md", "./b.md")).toBe("/home/me/docs/b.md");
    expect(resolveRelative("/home/me/docs/a.md", "../c/d.md")).toBe("/home/me/c/d.md");
    expect(resolveRelative("/a.md", "../../x.md")).toBe("/x.md");
    expect(resolveRelative("C:\\notes\\a.md", "sub\\b.md")).toBe("C:\\notes\\sub\\b.md");
    expect(directoryOf("/home/a.md")).toEqual({ dir: "/home", separator: "/" });
  });

  it("points relative images at the read-only asset route and relative notes at the file route", () => {
    const out = rewriteRelativeLinks(
      "![pic](img/p.png) and [next](./next.md#top) and [site](https://e.com) and [top](#x)",
      "/docs/a.md",
    );
    expect(out).toContain("![pic](");
    expect(out).toContain("/desktop/files/asset?file=%2Fdocs%2Fa.md&rel=img%2Fp.png");
    expect(out).toContain("[next](/file?path=%2Fdocs%2Fnext.md#top)");
    expect(out).toContain("[site](https://e.com)");
    expect(out).toContain("[top](#x)");
  });

  it("leaves code fences, absolute paths and other schemes alone", () => {
    const text =
      "```md\n![a](x.png)\n```\n\n![b](/abs.png) [c](note:abc) [d](mailto:a@b.co) [e](other.pdf)";
    expect(rewriteRelativeLinks(text, "/d/a.md")).toBe(text);
  });
});
