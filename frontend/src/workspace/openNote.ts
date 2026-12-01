import { workspace } from "./store";

export type Opening = "replace" | "tab" | "side";

export function openingFor(event: {
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  button?: number;
}): Opening {
  if (event.altKey) return "side";
  if (event.metaKey || event.ctrlKey || event.button === 1) return "tab";
  return "replace";
}

export const NOTE_HREF = /^\/notes\/([1-9]\d*)(?:[?#].*)?$/;

export function installNoteLinkModifiers(navigate: (noteId: number) => void) {
  const handler = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button > 1) return;
    const how = openingFor(event);
    if (how === "replace") return;
    const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!link || link.target === "_blank") return;
    const match = NOTE_HREF.exec(link.getAttribute("href") ?? "");
    if (!match) return;
    event.preventDefault();
    event.stopPropagation();
    const noteId = Number(match[1]);
    workspace.openNote(noteId, how);
    navigate(noteId);
  };
  document.addEventListener("click", handler, true);
  document.addEventListener("auxclick", handler, true);
  return () => {
    document.removeEventListener("click", handler, true);
    document.removeEventListener("auxclick", handler, true);
  };
}
