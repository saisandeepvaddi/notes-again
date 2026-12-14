import { createMarkdownExit, type Token } from "markdown-exit";

export type TitlePart =
  | { type: "text" | "code"; text: string }
  | { type: "strong" | "em" | "s"; parts: TitlePart[] }
  | { type: "link"; href: string; parts: TitlePart[] };

const md = createMarkdownExit({ linkify: true });

const BLOCK_PREFIX = /^\s*(?:#{1,6}(?:\s+|$)|>\s?)+/;

const OPENERS: Record<string, "strong" | "em" | "s" | "link"> = {
  strong_open: "strong",
  em_open: "em",
  s_open: "s",
  link_open: "link",
};

function build(tokens: Token[], start: number, until?: string): [TitlePart[], number] {
  const parts: TitlePart[] = [];
  let i = start;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token.type === until) return [parts, i];
    const opener = OPENERS[token.type];
    if (opener) {
      const [children, end] = build(tokens, i + 1, token.type.replace("_open", "_close"));
      i = end;
      parts.push(
        opener === "link"
          ? { type: "link", href: token.attrGet("href") ?? "", parts: children }
          : { type: opener, parts: children },
      );
    } else if (token.type === "code_inline") {
      parts.push({ type: "code", text: token.content });
    } else if (token.type === "softbreak" || token.type === "hardbreak") {
      parts.push({ type: "text", text: " " });
    } else if (token.content) {
      parts.push({ type: "text", text: token.content });
    }
    i++;
  }
  return [parts, i];
}

export function titleParts(title: string): TitlePart[] {
  const tokens = md.parseInline(title.replace(BLOCK_PREFIX, ""))[0]?.children ?? [];
  return build(tokens, 0)[0];
}

function plain(parts: TitlePart[]): string {
  return parts.map((part) => ("parts" in part ? plain(part.parts) : part.text)).join("");
}

export function noteTitleText(title: string): string {
  return plain(titleParts(title));
}
