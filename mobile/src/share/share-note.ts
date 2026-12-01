export interface SharedFile {
  path: string;
  mimeType: string;
  fileName: string;
  size?: number | null;
}

export interface SharedContent {
  text?: string | null;
  webUrl?: string | null;
  meta?: { title?: string | null } | null;
  files?: SharedFile[] | null;
}

export interface SharedNote {
  name: string;
  content: string;
  images: SharedFile[];
}

const URL_AT_START = /^https?:\/\/\S+$/i;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function sharedNote(content: SharedContent, now = new Date()): SharedNote | null {
  const url = content.webUrl?.trim() || (content.text && URL_AT_START.test(content.text.trim()) ? content.text.trim() : "");
  const text = content.text?.trim() && content.text.trim() !== url ? content.text.trim() : "";
  const images = (content.files ?? []).filter((file) => file.mimeType.startsWith("image/")).slice(0, 5);
  if (!url && !text && !images.length) return null;
  const title = content.meta?.title?.trim() || (url ? hostOf(url) : text.split("\n")[0].slice(0, 80)) || "Shared image";
  const parts: string[] = [];
  if (url) {
    parts.push(`---\nsource_url: ${JSON.stringify(url)}\ncaptured_at: ${JSON.stringify(now.toISOString())}\n---`);
    parts.push(url);
  }
  if (text) parts.push(text);
  return { name: title.slice(0, 200), content: parts.join("\n\n"), images };
}
