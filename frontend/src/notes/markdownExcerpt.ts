import { stripFrontmatter } from "../markdown/frontmatter";
import { noteTitleText } from "./titleMarkdown";

export function markdownExcerpt(markdown: string, maxLength = 140): string {
  const firstLine = stripFrontmatter(markdown)
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) {
    return "";
  }

  const plain = noteTitleText(
    firstLine
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*+]\s+/, "")
      .replace(/^\d+\.\s+/, "")
      .replace(/^>\s?/, ""),
  ).trim();

  return plain.length > maxLength ? `${plain.slice(0, maxLength - 1)}…` : plain;
}
