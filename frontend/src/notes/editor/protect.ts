const FENCE_LANGUAGE = "raw-md";

const LEGIT = [
  ["‹", ""],
  ["›", ""],
  ["⟪", ""],
  ["⟫", ""],
  ["⟦", ""],
  ["⟧", ""],
  ["∼", ""],
] as const;

const CALLOUT = /^ {0,3}>[ \t]*\[![A-Za-z][\w-]*\]/;
const DEFINITION = /^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*\S/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

function backtickRun(text: string) {
  let longest = 0;
  for (const match of text.matchAll(/`+/g)) longest = Math.max(longest, match[0].length);
  return longest;
}

function raw(lines: string[]) {
  const body = lines.join("\n");
  const fence = "`".repeat(Math.max(4, backtickRun(body) + 1));
  return [`${fence}${FENCE_LANGUAGE}`, ...lines, fence];
}

function blockEnd(lines: string[], start: number): number {
  const first = lines[start];
  if (CALLOUT.test(first)) {
    let end = start;
    while (end + 1 < lines.length && /^ {0,3}>/.test(lines[end + 1])) end++;
    return end;
  }
  if (/^ {0,3}<details[\s>]/i.test(first)) {
    let depth = 0;
    for (let i = start; i < lines.length; i++) {
      depth += (lines[i].match(/<details[\s>]/gi) ?? []).length;
      depth -= (lines[i].match(/<\/details>/gi) ?? []).length;
      if (depth <= 0) return i;
    }
    return -1;
  }
  if (/^ {0,3}<!--/.test(first)) {
    for (let i = start; i < lines.length; i++) {
      if (lines[i].includes("-->")) {
        return /-->\s*$/.test(lines[i]) && (i > start || /^ {0,3}<!--.*-->\s*$/.test(first))
          ? i
          : -1;
      }
    }
    return -1;
  }
  if (DEFINITION.test(first)) {
    let end = start;
    while (end + 1 < lines.length && DEFINITION.test(lines[end + 1])) end++;
    return end;
  }
  return -1;
}

function protectInline(line: string): string {
  let out = "";
  let rest = line;
  while (rest.length) {
    const code = /(`+)(?:(?!\1)[\s\S])*?\1/.exec(rest);
    const head = code ? rest.slice(0, code.index) : rest;
    out += protectText(head);
    if (!code) break;
    out += code[0];
    rest = rest.slice(code.index + code[0].length);
  }
  return out;
}

function protectText(text: string): string {
  let value = text;
  for (const [from, to] of LEGIT) value = value.split(from).join(to);
  value = value.replace(/<!--(.*?)-->/g, "⟪$1⟫");
  value = value.replace(/<(https?:\/\/[^\s<>]+|mailto:[^\s<>]+)>/g, "‹$1›");
  value = value.replace(/\[([^[\]\n]+)\]\[([^[\]\n]*)\]/g, "⟦$1⟧⟦$2⟧");
  value = value.replace(/(?<![~\\])~(?!~)([^~\s](?:[^~\n]*[^~\s])?)~(?!~)/g, "∼$1∼");
  return value;
}

export function protectMarkdown(markdown: string): string {
  const lines = markdown.split("\n");
  const out: string[] = [];
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const marker = FENCE.exec(line)?.[1];
    if (fence) {
      out.push(line);
      if (
        marker &&
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        /^\s*$/.test(line.slice(line.indexOf(marker) + marker.length))
      ) {
        fence = null;
      }
      continue;
    }
    if (marker) {
      fence = marker;
      out.push(line);
      continue;
    }
    const end = blockEnd(lines, i);
    if (end >= i) {
      out.push(...raw(lines.slice(i, end + 1)));
      i = end;
      continue;
    }
    out.push(protectInline(line));
  }
  return out.join("\n");
}

function unescapeMarks(value: string) {
  return value.replace(/\\([!-/:-@[-`{-~])/g, "$1");
}

function restoreText(text: string): string {
  let value = text;
  value = value.replace(/\\\[\\\[/g, "[[");
  value = value.replace(/\]\(([a-z][a-z0-9+.-]*)\\:/gi, "]($1:");
  value = value.replace(/‹([^›\n]*)›/g, (_all, url: string) => `<${unescapeMarks(url)}>`);
  value = value.replace(/⟪(.*?)⟫/g, "<!--$1-->");
  value = value.replace(
    /⟦([^⟦⟧\n]*)⟧⟦([^⟦⟧\n]*)⟧/g,
    (_all, text2: string, ref: string) => `[${text2}][${ref}]`,
  );
  value = value.replace(/∼([^∼\n]*)∼/g, "~$1~");
  for (const [from, to] of LEGIT) value = value.split(to).join(from);
  return value;
}

export function restoreMarkdown(markdown: string): string {
  const lines = markdown.split("\n");
  const out: string[] = [];
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      out.push(line);
      if (
        marker(line) &&
        marker(line)![0] === fence[0] &&
        marker(line)!.length >= fence.length &&
        /^\s*$/.test(line.slice(line.indexOf(marker(line)!) + marker(line)!.length))
      ) {
        fence = null;
      }
      continue;
    }
    const open = /^(`{3,})raw-md\s*$/.exec(line);
    if (open) {
      let end = i + 1;
      while (end < lines.length && !new RegExp(`^\`{${open[1].length},}\\s*$`).test(lines[end]))
        end++;
      if (end < lines.length) {
        out.push(...lines.slice(i + 1, end));
        i = end;
        continue;
      }
    }
    const m = marker(line);
    if (m) {
      fence = m;
      out.push(line);
      continue;
    }
    out.push(restoreInline(line));
  }
  return out.join("\n");
}

function marker(line: string) {
  return FENCE.exec(line)?.[1];
}

function restoreInline(line: string): string {
  let out = "";
  let rest = line;
  while (rest.length) {
    const code = /(`+)(?:(?!\1)[\s\S])*?\1/.exec(rest);
    const head = code ? rest.slice(0, code.index) : rest;
    out += restoreText(head);
    if (!code) break;
    out += code[0];
    rest = rest.slice(code.index + code[0].length);
  }
  return out;
}

export const RAW_FENCE_LANGUAGE = FENCE_LANGUAGE;
