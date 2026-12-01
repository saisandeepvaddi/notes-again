import { fileAssetUrl } from "./api";

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const TEXT_FILE = /\.(md|markdown|txt)(?:[#?].*)?$/i;

export function directoryOf(path: string): { dir: string; separator: string } {
  const separator = path.includes("\\") && !path.includes("/") ? "\\" : "/";
  const cut = path.lastIndexOf(separator);
  return { dir: cut <= 0 ? separator : path.slice(0, cut), separator };
}

export function resolveRelative(file: string, relative: string): string {
  const { dir, separator } = directoryOf(file);
  const parts = dir.split(/[\\/]/);
  for (const part of relative.split(/[\\/]/)) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length > 1) parts.pop();
    } else {
      parts.push(part);
    }
  }
  const joined = parts.join(separator);
  return joined === "" ? separator : joined;
}

function isRelative(target: string) {
  return (
    !!target &&
    !SCHEME.test(target) &&
    !target.startsWith("/") &&
    !target.startsWith("#") &&
    !target.startsWith("\\")
  );
}

function rewriteLine(line: string, file: string): string {
  return line.replace(
    /(!?)\[([^\]]*)\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g,
    (whole, bang: string, text: string, target: string, title: string) => {
      const decoded = (() => {
        try {
          return decodeURI(target);
        } catch {
          return target;
        }
      })();
      if (!isRelative(decoded)) return whole;
      if (bang) return `![${text}](${fileAssetUrl(file, decoded.split(/[?#]/)[0])}${title})`;
      if (TEXT_FILE.test(decoded)) {
        const [path, fragment] = decoded.split("#");
        const absolute = resolveRelative(file, path);
        return `[${text}](/file?path=${encodeURIComponent(absolute)}${fragment ? `#${fragment}` : ""}${title})`;
      }
      return whole;
    },
  );
}

export function rewriteRelativeLinks(markdown: string, file: string): string {
  if (!markdown.includes("](")) return markdown;
  let fence: string | null = null;
  return markdown
    .split("\n")
    .map((line) => {
      const marker = FENCE.exec(line)?.[1];
      if (fence) {
        if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
        return line;
      }
      if (marker) {
        fence = marker;
        return line;
      }
      return rewriteLine(line, file);
    })
    .join("\n");
}
