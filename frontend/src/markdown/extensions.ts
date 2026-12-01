import type { NoteMarkdown } from "./render";

const CALLOUT = /^\[!([A-Za-z][\w-]*)\]([+-])?[ \t]*([^\n]*)(?:\n|$)/;

const KINDS: Record<string, string> = {
  note: "note",
  abstract: "note",
  summary: "note",
  tldr: "note",
  info: "note",
  todo: "note",
  important: "note",
  tip: "tip",
  hint: "tip",
  success: "tip",
  check: "tip",
  done: "tip",
  question: "question",
  help: "question",
  faq: "question",
  warning: "warning",
  caution: "warning",
  attention: "warning",
  failure: "danger",
  fail: "danger",
  missing: "danger",
  danger: "danger",
  error: "danger",
  bug: "danger",
  example: "example",
  quote: "quote",
  cite: "quote",
};

const titleCase = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).toLowerCase().replace(/-/g, " ");

export function callouts(md: NoteMarkdown) {
  md.core.ruler.after("block", "callout", (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length - 2; i++) {
      const open = tokens[i];
      const paragraph = tokens[i + 1];
      const inline = tokens[i + 2];
      if (
        open.type !== "blockquote_open" ||
        paragraph.type !== "paragraph_open" ||
        inline.type !== "inline"
      ) {
        continue;
      }
      const match = CALLOUT.exec(inline.content);
      if (!match) continue;
      const name = match[1].toLowerCase();
      const fold = match[2];
      const kind = KINDS[name] ?? "note";
      const title = match[3].trim() || titleCase(name);
      let depth = 0;
      let close = -1;
      for (let j = i; j < tokens.length; j++) {
        if (tokens[j].type === "blockquote_open") depth++;
        if (tokens[j].type === "blockquote_close" && --depth === 0) {
          close = j;
          break;
        }
      }
      if (close < 0) continue;
      const foldable = fold !== undefined;
      open.tag = foldable ? "details" : "div";
      tokens[close].tag = open.tag;
      open.attrSet("class", `markdown-alert markdown-alert-${kind}`);
      open.attrSet("data-callout", name);
      if (fold === "+") open.attrSet("open", "");
      const head = new state.Token("html_block", "", 0);
      head.content = foldable
        ? `<summary class="markdown-alert-title">${md.utils.escapeHtml(title)}</summary>\n`
        : `<p class="markdown-alert-title">${md.utils.escapeHtml(title)}</p>\n`;
      const rest = inline.content.slice(match[0].length);
      if (rest.trim()) {
        inline.content = rest;
        tokens.splice(i + 1, 0, head);
      } else {
        tokens.splice(i + 1, 3, head);
      }
    }
  });
}

export function wikilinks(md: NoteMarkdown) {
  md.inline.ruler.before("link", "wikilink", (state, silent) => {
    const src = state.src;
    let start = state.pos;
    const embed = src[start] === "!";
    if (embed) start++;
    if (src.slice(start, start + 2) !== "[[") return false;
    const end = src.indexOf("]]", start + 2);
    if (end < 0) return false;
    const inner = src.slice(start + 2, end);
    if (!inner || inner.includes("\n") || inner.includes("[")) return false;
    if (/^[([]/.test(src.slice(end + 2, end + 3))) return false;
    if (!silent) {
      const bar = inner.indexOf("|");
      const target = (bar < 0 ? inner : inner.slice(0, bar)).trim();
      const label = (bar < 0 ? target : inner.slice(bar + 1)).trim() || target;
      const token = state.push("html_inline", "", 0);
      token.content = `<span class="wikilink${embed ? " wikilink-embed" : ""}" title="${md.utils.escapeHtml(target)}">${md.utils.escapeHtml(label)}</span>`;
    }
    state.pos = end + 2;
    return true;
  });
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");

export function headingIds(md: NoteMarkdown) {
  md.core.ruler.push("heading_ids", (state) => {
    const seen = new Map<string, number>();
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length - 1; i++) {
      if (tokens[i].type !== "heading_open" || tokens[i + 1].type !== "inline") continue;
      const base = slug(tokens[i + 1].content.replace(/[*_`~=]/g, ""));
      if (!base) continue;
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      tokens[i].attrSet("id", count ? `${base}-${count}` : base);
    }
  });
}

export function stripComments(markdown: string): string {
  if (!markdown.includes("%%")) return markdown;
  const lines = markdown.split("\n");
  let fence: string | null = null;
  let hidden = false;
  const out: string[] = [];
  for (const line of lines) {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (!hidden && marker) {
      if (!fence) fence = marker[0];
      else if (marker[0] === fence) fence = null;
      out.push(line);
      continue;
    }
    if (fence) {
      out.push(line);
      continue;
    }
    if (hidden) {
      const end = line.indexOf("%%");
      if (end >= 0) {
        hidden = false;
        const tail = line.slice(end + 2);
        if (tail.trim()) out.push(tail);
      }
      continue;
    }
    let text = line.replace(/%%[^\n]*?%%/g, "");
    const open = text.indexOf("%%");
    if (open >= 0) {
      hidden = true;
      text = text.slice(0, open);
      if (!text.trim()) continue;
    }
    out.push(text);
  }
  return out.join("\n");
}
