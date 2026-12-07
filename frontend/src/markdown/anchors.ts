import { frontmatterLength } from "./frontmatter";

export function sourceUrlOf(markdown: string): string | null {
  const length = frontmatterLength(markdown);
  if (!length) return null;
  const raw = /^source_url:[ \t]*(.+?)[ \t]*$/m.exec(markdown.slice(0, length))?.[1];
  if (!raw) return null;
  try {
    const value: unknown = raw.startsWith('"') ? JSON.parse(raw) : raw.replace(/^'|'$/g, "");
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

const withoutHash = (url: string) => {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return null;
  }
};

export function inPageFragment(href: string, sourceUrl: string | null): string | null {
  let fragment: string;
  if (href.startsWith("#")) fragment = href.slice(1);
  else {
    if (!sourceUrl || !href.includes("#")) return null;
    const page = withoutHash(sourceUrl);
    if (!page || withoutHash(href) !== page) return null;
    fragment = href.slice(href.indexOf("#") + 1);
  }
  if (!fragment) return null;
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

export function anchorTarget(root: ParentNode, fragment: string): HTMLElement | null {
  for (const element of root.querySelectorAll<HTMLElement>("[id]")) {
    if (element.id === fragment) return element;
  }
  return null;
}
