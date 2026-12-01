import { useSyncExternalStore } from "react";
import {
  activateTab,
  closeTab,
  emptyWorkspace,
  focusPane,
  keepNote,
  moveTabToSide,
  openNote,
  pinTab,
  reorderTab,
  sanitizeWorkspace,
  setRatio,
  syncRoute,
  type OpenHow,
  type WorkspaceState,
} from "./layout";

const KEY = "workspace.v1";
const SERVER_STATE = emptyWorkspace();

function load(): WorkspaceState {
  try {
    return sanitizeWorkspace(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return emptyWorkspace();
  }
}

let state: WorkspaceState = typeof window === "undefined" ? SERVER_STATE : load();
const listeners = new Set<() => void>();

function update(next: WorkspaceState) {
  if (next === state) return;
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  listeners.forEach((listener) => listener());
}

export const workspace = {
  get: () => state,
  openNote: (noteId: number, how: OpenHow) => update(openNote(state, noteId, how)),
  syncRoute: (noteId: number) => update(syncRoute(state, noteId)),
  close: (paneIndex: number, tabId: string) => update(closeTab(state, paneIndex, tabId)),
  activate: (paneIndex: number, tabId: string) => update(activateTab(state, paneIndex, tabId)),
  focus: (paneIndex: number) => update(focusPane(state, paneIndex)),
  keep: (noteId: number) => update(keepNote(state, noteId)),
  pin: (tabId: string, pinned: boolean) => update(pinTab(state, tabId, pinned)),
  reorder: (paneIndex: number, tabId: string, toIndex: number) =>
    update(reorderTab(state, paneIndex, tabId, toIndex)),
  toSide: (tabId: string) => update(moveTabToSide(state, tabId)),
  ratio: (ratio: number) => update(setRatio(state, ratio)),
};

export function useWorkspace(): WorkspaceState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => state,
    () => SERVER_STATE,
  );
}
