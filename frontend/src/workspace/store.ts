import { useSyncExternalStore } from "react";
import { savedDraftIds } from "@/notes/new-note-form/draftTabs";
import {
  activateTab,
  adoptDrafts,
  closeTab,
  draftTarget,
  emptyWorkspace,
  focusPane,
  keepTarget,
  moveTabToSide,
  noteTarget,
  openTarget,
  pinTab,
  reorderTab,
  replaceTarget,
  sanitizeWorkspace,
  setRatio,
  syncTarget,
  fileTarget,
  type OpenHow,
  type Target,
  type WorkspaceState,
} from "./layout";

const KEY = "workspace.v1";
const SERVER_STATE = emptyWorkspace();

function load(): WorkspaceState {
  try {
    const saved = sanitizeWorkspace(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
    return adoptDrafts(saved, savedDraftIds());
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
  openNote: (noteId: number, how: OpenHow) => update(openTarget(state, noteTarget(noteId), how)),
  openFile: (path: string, how: OpenHow) => update(openTarget(state, fileTarget(path), how)),
  openDraft: (draftId: string, projectId?: number) =>
    update(openTarget(state, draftTarget(draftId, projectId), "tab")),
  draftCreated: (draftId: string, noteId: number) =>
    update(replaceTarget(state, draftTarget(draftId), noteTarget(noteId))),
  syncRoute: (noteId: number) => update(syncTarget(state, noteTarget(noteId))),
  syncTarget: (target: Target) => update(syncTarget(state, target)),
  close: (paneIndex: number, tabId: string) => update(closeTab(state, paneIndex, tabId)),
  activate: (paneIndex: number, tabId: string) => update(activateTab(state, paneIndex, tabId)),
  focus: (paneIndex: number) => update(focusPane(state, paneIndex)),
  keep: (noteId: number) => update(keepTarget(state, noteTarget(noteId))),
  keepFile: (path: string) => update(keepTarget(state, fileTarget(path))),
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
