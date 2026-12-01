const FRONTMATTER = /^﻿?---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

export function frontmatterLength(markdown: string): number {
  return FRONTMATTER.exec(markdown)?.[0].length ?? 0;
}

export function stripFrontmatter(markdown: string): string {
  return markdown.slice(frontmatterLength(markdown));
}
