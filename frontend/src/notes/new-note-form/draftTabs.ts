import { useSyncExternalStore } from "react";
import {
  draftKey,
  hasWriting,
  NEW_NOTE_DRAFT_KEY,
  readNewNoteDraft,
  type NewNoteDraft,
} from "./newNoteDraft";

const listeners = new Set<() => void>();

export const draftTitleChanged = () => listeners.forEach((listener) => listener());

const unsaved = new Map<string, NewNoteDraft>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if ([...unsaved.values()].some(hasWriting)) event.preventDefault();
  });
}

export const keepUnsaved = (tab: string, draft: NewNoteDraft) => unsaved.set(tab, draft);
export const clearUnsaved = (tab: string) => unsaved.delete(tab);
export const unsavedDraft = (tab: string) => unsaved.get(tab);

export function savedDraftIds(): string[] {
  const prefix = `${NEW_NOTE_DRAFT_KEY}.`;
  return Object.keys(window.localStorage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length))
    .filter(draftHasWriting);
}

function read(tab: string) {
  const kept = unsaved.get(tab);
  if (kept) return kept;
  try {
    return readNewNoteDraft(window.localStorage, tab);
  } catch {
    return null;
  }
}

export function draftHasWriting(tab: string) {
  const draft = read(tab);
  return draft !== null && hasWriting(draft);
}

export function removeDraft(tab: string) {
  unsaved.delete(tab);
  try {
    window.localStorage.removeItem(draftKey(tab));
  } catch {}
}

export function useDraftTitle(tab: string): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => read(tab)?.name ?? "",
    () => "",
  );
}
