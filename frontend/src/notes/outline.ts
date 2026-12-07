export interface OutlineItem {
  level: number;
  title: string;
  index: number;
}

export function extractOutline(markdown: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  let fence: string | null = null;
  for (const line of markdown.split("\n")) {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (fence === null) fence = marker[0];
      else if (marker[0] === fence) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const heading = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
    if (!heading) continue;
    const title = heading[2]
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_`~]/g, "")
      .trim();
    if (title) items.push({ level: heading[1].length, title, index: items.length });
  }
  return items;
}

const CONTENTS_HEADING =
  /^(?:table of contents|contents|toc|in this (?:article|post|guide|page|section)|on this page|inside this (?:article|post)|jump to|outline)$/i;

export function contentsHeading(items: OutlineItem[]): OutlineItem | null {
  return (
    items.find((item) => CONTENTS_HEADING.test(item.title.replace(/[\s :]+/g, " ").trim())) ?? null
  );
}

export function outlineLabel(items: OutlineItem[]): string {
  const title = contentsHeading(items)
    ?.title.replace(/[\s ]+/g, " ")
    .trim();
  if (!title) return "Contents";
  return title.length > 28 ? `${title.slice(0, 27).trimEnd()}…` : title;
}
