import { invoke, isTauri } from "@tauri-apps/api/core";

export function externalUrl(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function installExternalLinks() {
  if (!isTauri()) return () => {};
  const handler = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button > 1) return;
    const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    const url = externalUrl(link?.getAttribute("href"));
    if (!link || !url || link.closest('[contenteditable="true"]')) return;
    const sameApp = url.startsWith(window.location.origin);
    if (sameApp) return;
    event.preventDefault();
    event.stopPropagation();
    invoke("plugin:opener|open_url", { url }).catch(() => window.open(url, "_blank", "noopener"));
  };
  document.addEventListener("click", handler, true);
  document.addEventListener("auxclick", handler, true);
  return () => {
    document.removeEventListener("click", handler, true);
    document.removeEventListener("auxclick", handler, true);
  };
}
