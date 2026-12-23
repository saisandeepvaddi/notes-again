import { useSyncExternalStore } from "react";
import { draftKey, hasWriting, readNewNoteDraft } from "./newNoteDraft";

const listeners = new Set<() => void>();

export const draftTitleChanged = () => listeners.forEach((listener) => listener());

function read(tab: string) {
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
