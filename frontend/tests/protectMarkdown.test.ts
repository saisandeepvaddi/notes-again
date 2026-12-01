import { describe, expect, it } from "vitest";
import { protectMarkdown, restoreMarkdown } from "../src/notes/editor/protect";

const roundTrips = [
  "> [!note] Title\n> body **x**\n\nAfter",
  "Before\n\n> [!tip]- Folded\n> a\n>\n> b\n\nAfter",
  "> [!WARNING]\n> careful",
  "<details><summary>S</summary>\n\ninside\n\n</details>\n\nAfter",
  "<details>\n<summary>A</summary>\n<details><summary>B</summary>x</details>\n</details>",
  "<!-- a block comment -->\n\ntext",
  "<!--\nmulti\nline\n-->\n\ntext",
  "a <!-- inline --> b",
  '[a][1] and [b][] and [c][ref]\n\n[1]: https://e.com\n[ref]: https://x.org "T"',
  "see <https://e.com/a_b_c> and <mailto:a@b.co>",
  "H~2~O and x^2^ and ~~struck~~ and a ~ b ~ c",
  "`<https://in.code>` and `H~2~O` stay",
  "```md\n> [!note] in a fence\n<details>x</details>\n```\n\nafter",
  "```\n~~~\n```",
  "uses ‹odd› ⟪chars⟫ ⟦here⟧ ∼ legit",
  "> a plain quote\n> more",
  "[[Wiki note]] and [[A|alias]] and ![[Embed]]",
  "1. one\n2. two\n\n> [!info]\n> ```js\n> const a = 1;\n> ```",
];

describe("protecting syntax the visual editor cannot round-trip", () => {
  it.each(roundTrips)("restores exactly: %#", (markdown) => {
    expect(restoreMarkdown(protectMarkdown(markdown))).toBe(markdown);
  });

  it("hides callouts, details, comments and definitions inside a raw block", () => {
    const encoded = protectMarkdown(
      "> [!note] T\n> body\n\n<details>\n\nx\n\n</details>\n\n[1]: https://e.com",
    );
    expect(encoded.match(/^`{4,}raw-md$/gm)?.length).toBe(3);
    expect(encoded.split("\n").slice(0, 4)).toEqual([
      "````raw-md",
      "> [!note] T",
      "> body",
      "````",
    ]);
  });

  it("leaves plain quotes, code and ordinary text alone", () => {
    const plain = "> quote\n\n```ts\nconst a = '~x~';\n```\n\nplain `code` text";
    expect(protectMarkdown(plain)).toBe(plain);
  });

  it("protects single-tilde subscripts and autolinks from the editor's rewriting", () => {
    const encoded = protectMarkdown("H~2~O <https://e.com>");
    expect(encoded).not.toContain("~");
    expect(encoded).not.toContain("<https");
  });

  it("undoes the escaping the editor adds to wikilinks and autolinks", () => {
    expect(restoreMarkdown("See \\[\\[Note]] and ‹https://e.com/a\\_b›")).toBe(
      "See [[Note]] and <https://e.com/a_b>",
    );
  });

  it("undoes the escaped colon the editor adds to attachment and note links", () => {
    expect(restoreMarkdown("[F](attachment\\:abc) and [N](note\\:def)")).toBe(
      "[F](attachment:abc) and [N](note:def)",
    );
  });

  it("accepts the shorter fence the editor writes back", () => {
    expect(restoreMarkdown("```raw-md\n> [!note] T\n> body\n```\n\ntail")).toBe(
      "> [!note] T\n> body\n\ntail",
    );
  });

  it("uses a fence longer than any backtick run in the block", () => {
    const encoded = protectMarkdown("> [!note]\n> ````\n> deep\n> ````");
    expect(encoded.split("\n")[0]).toBe("`````raw-md");
  });
});
