import { stripFrontmatter } from "@/markdown/frontmatter";
import { createMarkdown } from "@/markdown/render";

export type LineKind = "text" | "item" | "row" | "block" | "rule";

export interface LineUnit {
  kind: LineKind;
  text: string;
}

export interface SourceLine extends LineUnit {
  line: number;
}

const LOOKAHEAD = 40;
const CALLOUT = /^\s*>\s*\[![A-Za-z][\w-]*\]/;
const DETAILS = /^ {0,3}<details[\s>]/i;

const md = createMarkdown({ highlight: false });

export const lineText = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 16);

function detailsEnd(lines: string[], start: number) {
  let depth = 0;
  for (let i = start; i < lines.length; i++) {
    depth += (lines[i].match(/<details[\s>]/gi) ?? []).length;
    depth -= (lines[i].match(/<\/details>/gi) ?? []).length;
    if (depth <= 0) return i + 1;
  }
  return lines.length;
}

export function sourceLines(markdown: string): SourceLine[] {
  const body = stripFrontmatter(markdown);
  const offset = markdown.split("\n").length - body.split("\n").length;
  const lines = body.split("\n");
  const tokens = md.parse(body, {});
  const found: SourceLine[] = [];
  const add = (kind: LineKind, at: number, text = "") =>
    found.push({ kind, line: at + offset + 1, text: lineText(text) });
  let skipTo = 0;
  let footnotes = false;
  tokens.forEach((token, index) => {
    if (token.type === "footnote_block_open") footnotes = true;
    if (footnotes || !token.map) return;
    const [start, end] = token.map;
    if (start < skipTo) return;
    const inline = () => {
      const next = tokens.slice(index + 1, index + 6).find((item) => item.type === "inline");
      return (next?.children ?? [])
        .filter((child) => child.type === "text" || child.type === "code_inline")
        .map((child) => child.content)
        .join("");
    };
    if (CALLOUT.test(lines[start]) && token.level === 0) {
      add("block", start);
      skipTo = end;
    } else if (token.type === "html_block" && DETAILS.test(lines[start])) {
      add("block", start);
      skipTo = detailsEnd(lines, start);
    } else if (token.type === "list_item_open") add("item", start, inline());
    else if (token.type === "tr_open") add("row", start, inline());
    else if (token.type === "hr") add("rule", start);
    else if (token.type === "heading_open") add("text", start, inline());
    else if (token.type === "paragraph_open") {
      if (tokens[index - 1]?.type !== "list_item_open") add("text", start, inline());
    } else if (!token.type.endsWith("_open") && token.type !== "inline") add("block", start);
  });
  return found;
}

const same = (source: SourceLine, unit: LineUnit) =>
  source.kind === unit.kind &&
  (unit.kind === "block" ||
    unit.kind === "rule" ||
    (source.text ? unit.text.startsWith(source.text) : !unit.text));

export function matchLines(source: SourceLine[], units: LineUnit[]): (number | null)[] {
  let next = 0;
  return units.map((unit) => {
    let at = -1;
    for (let i = next; i < Math.min(source.length, next + LOOKAHEAD); i++) {
      if (same(source[i], unit)) {
        at = i;
        break;
      }
    }
    if (at < 0 && source[next]?.kind === unit.kind) at = next;
    if (at < 0) return null;
    next = at + 1;
    return source[at].line;
  });
}

const BLOCKS =
  'pre, details, .mermaid-block, .markdown-alert, .katex-block, .raw-block-editor, .raw-md-block, [class*="codeMirrorWrapper"], [data-editor-type="codeblock"]';
const UNITS = `h1, h2, h3, h4, h5, h6, p, li, tr, hr, ${BLOCKS}`;

function firstLine(element: Element): DOMRect {
  const range = document.createRange();
  range.selectNodeContents(element);
  const rect = [...range.getClientRects()].find((item) => item.height > 0 && item.width > 0);
  return rect ?? element.getBoundingClientRect();
}

function isOnlyNestedList(item: Element) {
  const first = [...item.childNodes].find((node) => node.textContent?.trim());
  return first instanceof Element && /^(UL|OL)$/.test(first.tagName);
}

export interface PlacedUnit extends LineUnit {
  middle: number;
}

export function placedUnits(root: Element): PlacedUnit[] {
  const units: PlacedUnit[] = [];
  for (const element of root.querySelectorAll(UNITS)) {
    if (element.closest(".footnotes")) continue;
    if (element.parentElement?.closest(BLOCKS)) continue;
    const box = element.getBoundingClientRect();
    if (!box.height && element.tagName !== "HR") continue;
    if (element.matches(BLOCKS)) {
      units.push({ kind: "block", text: "", middle: box.top + Math.min(16, box.height / 2) });
      continue;
    }
    if (element.tagName === "HR") {
      units.push({ kind: "rule", text: "", middle: box.top + box.height / 2 });
      continue;
    }
    const isItem = element.tagName === "LI";
    const isRow = element.tagName === "TR";
    if (isItem && isOnlyNestedList(element)) {
      continue;
    }
    if (isRow && element.parentElement?.closest("table")?.querySelector("[data-tool-cell]")) {
      if (element.parentElement.tagName !== "TBODY") continue;
    }
    if (element.tagName === "P") {
      if (element.closest("tr")) continue;
      if (element.parentElement?.tagName === "LI" && !element.previousElementSibling) continue;
    }
    const line = isRow ? box : firstLine(element);
    units.push({
      kind: isItem ? "item" : isRow ? "row" : "text",
      text: lineText(element.textContent ?? ""),
      middle: line.top + line.height / 2,
    });
  }
  return units;
}
