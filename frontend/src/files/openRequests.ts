import { workspace } from "@/workspace/store";
import { fetchLinkTargets } from "@/links/api";
import {
  emptyNewNoteDraft,
  hasNewNoteDraft,
  readNewNoteDraft,
  writeNewNoteDraft,
} from "@/notes/new-note-form/newNoteDraft";
import { toast } from "@/components/ui/toast";
import { openFileOnDisk } from "./api";

export const SCHEME = "notesagain:";

export type Router = {
  note: (noteId: number) => void;
  file: (path: string) => void;
  newNote: () => void;
  search: (query: string) => void;
};

export function parseOpenUrl(raw: string) {
  try {
    const url = new URL(raw);
    if (url.protocol !== SCHEME) return null;
    const action = (url.hostname || url.pathname.split("/").filter(Boolean)[0] || "").toLowerCase();
    const rest = url.hostname
      ? url.pathname.split("/").filter(Boolean)
      : url.pathname.split("/").filter(Boolean).slice(1);
    return { action, rest, params: url.searchParams };
  } catch {
    return null;
  }
}

export async function handleOpenRequest(raw: string, router: Router): Promise<void> {
  if (!raw.startsWith(`${SCHEME}//`)) {
    try {
      await openFileOnDisk(raw, true);
      workspace.openFile(raw, "tab");
      router.file(raw);
    } catch (error) {
      toast.add({
        type: "error",
        description: error instanceof Error ? error.message : "That file could not be opened.",
      });
    }
    return;
  }
  const parsed = parseOpenUrl(raw);
  if (!parsed) return;
  const { action, rest, params } = parsed;
  if (action === "note" && /^[a-f0-9]{32}$/.test(rest[0] ?? "")) {
    try {
      const [target] = await fetchLinkTargets([rest[0]]);
      if (target && !target.trashed) {
        workspace.openNote(target.id, "replace");
        router.note(target.id);
      } else toast.add({ type: "error", description: "That note is not in this library." });
    } catch {
      toast.add({ type: "error", description: "Could not look up that note." });
    }
  } else if (action === "search") {
    router.search((params.get("q") ?? "").slice(0, 200));
  } else if (action === "new") {
    const existing = readNewNoteDraft(window.localStorage);
    if (existing && hasNewNoteDraft(existing)) {
      toast.add({
        type: "info",
        description: "Finish or discard your current draft; the link's text was not added.",
      });
    } else {
      const draft = emptyNewNoteDraft();
      draft.name = (params.get("title") ?? "").slice(0, 200);
      draft.content = [params.get("url"), params.get("text")]
        .filter((value): value is string => !!value)
        .join("\n\n")
        .slice(0, 100_000);
      try {
        writeNewNoteDraft(window.localStorage, draft);
      } catch {}
    }
    router.newNote();
  } else if (action === "open") {
    const path = params.get("path") ?? "";
    if (path) {
      workspace.openFile(path, "tab");
      router.file(path);
    }
  } else if (action === "connect") {
    toast.add({
      type: "info",
      description: "Connection links are pasted into the app or extension that needs them.",
    });
  }
}
