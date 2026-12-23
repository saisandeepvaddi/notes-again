import { describe, expect, it } from "vitest";
import { matchLines, sourceLines } from "../src/notes/noteLines";

const lines = (markdown: string) =>
  sourceLines(markdown).map((item) => `${item.kind}:${item.line}`);

describe("source line numbers", () => {
  it("gives each block, list item and table row the line it starts on", () => {
    const note =
      "# Head\n\nPara\nsoft\n\n- a\n  - b\n- c\n\n```js\nx\n```\n\n| A |\n| - |\n| 1 |\n\n---\n\nEnd";
    expect(lines(note)).toEqual([
      "text:1",
      "text:3",
      "item:6",
      "item:7",
      "item:8",
      "block:10",
      "row:14",
      "row:16",
      "rule:18",
      "text:20",
    ]);
  });

  it("counts frontmatter lines and treats callouts and details as one block", () => {
    expect(lines("---\na: 1\n---\n\nHi")).toEqual(["text:5"]);
    expect(lines("> [!note] T\n> body\n\nHi")).toEqual(["block:1", "text:4"]);
    expect(lines("<details>\n<summary>S</summary>\n\nIn\n\n</details>\n\nHi")).toEqual([
      "block:1",
      "text:8",
    ]);
  });
});

describe("matching a view to its source", () => {
  it("skips source the view leaves out and picks up again", () => {
    const source = sourceLines("One\n\n<!-- hidden -->\n\nTwo\n\n- item\n\nThree");
    expect(
      matchLines(source, [
        { kind: "text", text: "One" },
        { kind: "text", text: "Two" },
        { kind: "item", text: "item" },
        { kind: "text", text: "Three" },
      ]),
    ).toEqual([1, 5, 7, 9]);
  });

  it("leaves out a number it cannot place", () => {
    expect(matchLines(sourceLines("One"), [{ kind: "row", text: "x" }])).toEqual([null]);
  });
});
