export type Target =
  | { kind: "note"; noteId: number }
  | { kind: "file"; path: string }
  | { kind: "draft"; draftId: string; projectId?: number };

export interface Tab {
  id: string;
  target: Target;
  pinned: boolean;
  preview: boolean;
}

export const noteTarget = (noteId: number): Target => ({ kind: "note", noteId });
export const fileTarget = (path: string): Target => ({ kind: "file", path });
export const DRAFT_ID = /^d[a-z0-9]{1,40}$/;
export const draftTarget = (draftId: string, projectId?: number): Target =>
  projectId ? { kind: "draft", draftId, projectId } : { kind: "draft", draftId };
export const targetKey = (target: Target) =>
  target.kind === "note"
    ? `note:${target.noteId}`
    : target.kind === "file"
      ? `file:${target.path}`
      : `draft:${target.draftId}`;
const sameTarget = (a: Target, b: Target) => targetKey(a) === targetKey(b);

export interface Pane {
  id: string;
  tabs: Tab[];
  active: string | null;
}

export interface WorkspaceState {
  panes: Pane[];
  focused: number;
  ratio: number;
}

export type OpenHow = "replace" | "tab" | "side";

export const MAX_TABS = 20;
export const MIN_RATIO = 0.2;
export const MAX_RATIO = 0.8;

let counter = 0;
const nextId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export const newDraftId = () => nextId("d");

export const emptyWorkspace = (): WorkspaceState => ({
  panes: [{ id: nextId("p"), tabs: [], active: null }],
  focused: 0,
  ratio: 0.5,
});

export function tabCount(state: WorkspaceState) {
  return state.panes.reduce((total, pane) => total + pane.tabs.length, 0);
}

export function findTarget(state: WorkspaceState, target: Target) {
  for (let paneIndex = 0; paneIndex < state.panes.length; paneIndex++) {
    const tab = state.panes[paneIndex].tabs.find((item) => sameTarget(item.target, target));
    if (tab) return { paneIndex, tab };
  }
  return null;
}

export const findNote = (state: WorkspaceState, noteId: number) =>
  findTarget(state, noteTarget(noteId));

export function activeTarget(state: WorkspaceState): Target | null {
  const pane = state.panes[state.focused];
  return pane?.tabs.find((tab) => tab.id === pane.active)?.target ?? null;
}

export function activeNoteId(state: WorkspaceState): number | null {
  const target = activeTarget(state);
  return target?.kind === "note" ? target.noteId : null;
}

function trim(state: WorkspaceState): WorkspaceState {
  let next = state;
  while (tabCount(next) > MAX_TABS) {
    let removed = false;
    for (const pane of next.panes) {
      const victim = pane.tabs.find(
        (tab) => !tab.pinned && tab.target.kind !== "draft" && tab.id !== pane.active,
      );
      if (victim) {
        next = {
          ...next,
          panes: next.panes.map((item) =>
            item.id === pane.id
              ? { ...item, tabs: item.tabs.filter((tab) => tab.id !== victim.id) }
              : item,
          ),
        };
        removed = true;
        break;
      }
    }
    if (!removed) break;
  }
  return next;
}

function withPane(state: WorkspaceState, index: number, change: (pane: Pane) => Pane) {
  return { ...state, panes: state.panes.map((pane, i) => (i === index ? change(pane) : pane)) };
}

function activate(state: WorkspaceState, paneIndex: number, tabId: string): WorkspaceState {
  return {
    ...withPane(state, paneIndex, (pane) => ({ ...pane, active: tabId })),
    focused: paneIndex,
  };
}

export function openTarget(
  state: WorkspaceState,
  target: Target,
  requested: OpenHow,
): WorkspaceState {
  const how = target.kind === "draft" && requested === "replace" ? "tab" : requested;
  const existing = findTarget(state, target);
  if (existing) return activate(state, existing.paneIndex, existing.tab.id);

  if (how === "side") {
    const panes =
      state.panes.length > 1
        ? state.panes
        : [...state.panes, { id: nextId("p"), tabs: [], active: null }];
    const side = state.panes.length > 1 ? 1 - state.focused : 1;
    const tab: Tab = { id: nextId("t"), target, pinned: false, preview: false };
    return trim(
      activate(
        withPane({ ...state, panes }, side, (pane) => ({ ...pane, tabs: [...pane.tabs, tab] })),
        side,
        tab.id,
      ),
    );
  }

  const index = state.focused;
  const pane = state.panes[index];
  if (how === "replace") {
    const preview = pane.tabs.find((tab) => tab.preview && !tab.pinned);
    if (preview) {
      const replaced: Tab = { ...preview, target };
      return activate(
        withPane(state, index, (item) => ({
          ...item,
          tabs: item.tabs.map((tab) => (tab.id === preview.id ? replaced : tab)),
        })),
        index,
        preview.id,
      );
    }
  }
  const tab: Tab = { id: nextId("t"), target, pinned: false, preview: how === "replace" };
  const at = pane.tabs.findIndex((item) => item.id === pane.active);
  return trim(
    activate(
      withPane(state, index, (item) => {
        const tabs = [...item.tabs];
        tabs.splice(at < 0 ? tabs.length : at + 1, 0, tab);
        return { ...item, tabs };
      }),
      index,
      tab.id,
    ),
  );
}

export const openNote = (state: WorkspaceState, noteId: number, how: OpenHow) =>
  openTarget(state, noteTarget(noteId), how);

export function replaceTarget(state: WorkspaceState, from: Target, to: Target): WorkspaceState {
  const found = findTarget(state, from);
  if (!found) return state;
  return withPane(state, found.paneIndex, (pane) => ({
    ...pane,
    tabs: pane.tabs.map((tab) => (tab.id === found.tab.id ? { ...tab, target: to } : tab)),
  }));
}

export function closeTab(state: WorkspaceState, paneIndex: number, tabId: string): WorkspaceState {
  const pane = state.panes[paneIndex];
  if (!pane) return state;
  const at = pane.tabs.findIndex((tab) => tab.id === tabId);
  if (at < 0) return state;
  const tabs = pane.tabs.filter((tab) => tab.id !== tabId);
  const active = pane.active === tabId ? (tabs[at]?.id ?? tabs[at - 1]?.id ?? null) : pane.active;
  if (!tabs.length && state.panes.length > 1) {
    const panes = state.panes.filter((_, i) => i !== paneIndex);
    return {
      ...state,
      panes,
      focused: Math.min(
        state.focused > paneIndex ? state.focused - 1 : state.focused,
        panes.length - 1,
      ),
    };
  }
  return withPane(state, paneIndex, (item) => ({ ...item, tabs, active }));
}

export function activateTab(state: WorkspaceState, paneIndex: number, tabId: string) {
  return state.panes[paneIndex]?.tabs.some((tab) => tab.id === tabId)
    ? activate(state, paneIndex, tabId)
    : state;
}

export function focusPane(state: WorkspaceState, paneIndex: number): WorkspaceState {
  return paneIndex === state.focused || !state.panes[paneIndex]
    ? state
    : { ...state, focused: paneIndex };
}

export function keepTarget(state: WorkspaceState, target: Target): WorkspaceState {
  const found = findTarget(state, target);
  if (!found || !found.tab.preview) return state;
  return withPane(state, found.paneIndex, (pane) => ({
    ...pane,
    tabs: pane.tabs.map((tab) =>
      sameTarget(tab.target, target) ? { ...tab, preview: false } : tab,
    ),
  }));
}

export const keepNote = (state: WorkspaceState, noteId: number) =>
  keepTarget(state, noteTarget(noteId));

export function pinTab(state: WorkspaceState, tabId: string, pinned: boolean): WorkspaceState {
  return {
    ...state,
    panes: state.panes.map((pane) => {
      const tab = pane.tabs.find((item) => item.id === tabId);
      if (!tab) return pane;
      const updated = { ...tab, pinned, preview: false };
      const rest = pane.tabs.filter((item) => item.id !== tabId);
      const pins = rest.filter((item) => item.pinned);
      const others = rest.filter((item) => !item.pinned);
      const tabs = pinned ? [...pins, updated, ...others] : [...pins, updated, ...others];
      return { ...pane, tabs };
    }),
  };
}

export function reorderTab(
  state: WorkspaceState,
  paneIndex: number,
  tabId: string,
  toIndex: number,
): WorkspaceState {
  return withPane(state, paneIndex, (pane) => {
    const from = pane.tabs.findIndex((tab) => tab.id === tabId);
    if (from < 0) return pane;
    const tabs = [...pane.tabs];
    const [moved] = tabs.splice(from, 1);
    tabs.splice(Math.max(0, Math.min(toIndex, tabs.length)), 0, moved);
    return { ...pane, tabs };
  });
}

export function moveTabToSide(state: WorkspaceState, tabId: string): WorkspaceState {
  const from = state.panes.findIndex((pane) => pane.tabs.some((tab) => tab.id === tabId));
  if (from < 0) return state;
  const tab = state.panes[from].tabs.find((item) => item.id === tabId)!;
  const withTwo =
    state.panes.length > 1
      ? state
      : { ...state, panes: [...state.panes, { id: nextId("p"), tabs: [], active: null }] };
  const to = state.panes.length > 1 ? 1 - from : 1;
  if (to === from) return state;
  let next = closeTabKeepingPane(withTwo, from, tabId);
  next = withPane(next, to, (pane) => ({
    ...pane,
    tabs: [...pane.tabs, { ...tab, preview: false }],
  }));
  next = activate(next, to, tab.id);
  const source = next.panes[from];
  if (source && !source.tabs.length && next.panes.length > 1) {
    const panes = next.panes.filter((_, i) => i !== from);
    next = { ...next, panes, focused: Math.min(to > from ? to - 1 : to, panes.length - 1) };
  }
  return next;
}

function closeTabKeepingPane(state: WorkspaceState, paneIndex: number, tabId: string) {
  return withPane(state, paneIndex, (pane) => {
    const at = pane.tabs.findIndex((tab) => tab.id === tabId);
    const tabs = pane.tabs.filter((tab) => tab.id !== tabId);
    const active = pane.active === tabId ? (tabs[at]?.id ?? tabs[at - 1]?.id ?? null) : pane.active;
    return { ...pane, tabs, active };
  });
}

export function syncTarget(state: WorkspaceState, target: Target): WorkspaceState {
  const existing = findTarget(state, target);
  if (existing) {
    const pane = state.panes[existing.paneIndex];
    if (pane.active === existing.tab.id && state.focused === existing.paneIndex) return state;
    return activate(state, existing.paneIndex, existing.tab.id);
  }
  return openTarget(state, target, "replace");
}

export const syncRoute = (state: WorkspaceState, noteId: number) =>
  syncTarget(state, noteTarget(noteId));

export function setRatio(state: WorkspaceState, ratio: number): WorkspaceState {
  const clamped = Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
  return Math.abs(clamped - state.ratio) < 0.001 ? state : { ...state, ratio: clamped };
}

function sanitizeTarget(tab: unknown): Target | null {
  const raw = tab as { noteId?: unknown; target?: Record<string, unknown> } | null;
  const target = raw?.target ?? { kind: "note", noteId: raw?.noteId };
  const positive = (value: unknown): value is number =>
    Number.isSafeInteger(value) && (value as number) > 0;
  if (target.kind === "file" && typeof target.path === "string") return fileTarget(target.path);
  if (target.kind === "note" && positive(target.noteId)) return noteTarget(target.noteId);
  if (
    target.kind === "draft" &&
    typeof target.draftId === "string" &&
    DRAFT_ID.test(target.draftId)
  ) {
    return draftTarget(target.draftId, positive(target.projectId) ? target.projectId : undefined);
  }
  return null;
}

export function adoptDrafts(state: WorkspaceState, draftIds: string[]): WorkspaceState {
  const tabs = draftIds
    .filter((id) => DRAFT_ID.test(id) && !findTarget(state, draftTarget(id)))
    .map((id): Tab => ({
      id: nextId("t"),
      target: draftTarget(id),
      pinned: false,
      preview: false,
    }));
  if (!tabs.length) return state;
  return withPane(state, 0, (pane) => ({
    ...pane,
    tabs: [...pane.tabs, ...tabs],
    active: pane.active ?? tabs[0].id,
  }));
}

export function sanitizeWorkspace(value: unknown): WorkspaceState {
  try {
    const raw = value as Partial<WorkspaceState> | null;
    if (!raw || !Array.isArray(raw.panes) || raw.panes.length < 1 || raw.panes.length > 2) {
      return emptyWorkspace();
    }
    const seen = new Set<string>();
    const panes: Pane[] = raw.panes.map((pane) => {
      const tabs: Tab[] = [];
      for (const tab of Array.isArray(pane?.tabs) ? pane.tabs : []) {
        const target = sanitizeTarget(tab);
        if (
          tab &&
          target &&
          typeof tab.id === "string" &&
          !seen.has(targetKey(target)) &&
          (tabs.length < MAX_TABS || target.kind === "draft")
        ) {
          seen.add(targetKey(target));
          tabs.push({ id: tab.id, target, pinned: !!tab.pinned, preview: !!tab.preview });
        }
      }
      const active = tabs.some((tab) => tab.id === pane?.active)
        ? pane!.active!
        : (tabs[0]?.id ?? null);
      return { id: typeof pane?.id === "string" ? pane.id : nextId("p"), tabs, active };
    });
    const nonEmpty = panes.filter((pane) => pane.tabs.length > 0);
    const finalPanes = nonEmpty.length ? nonEmpty : [panes[0]];
    const focused = Math.min(Math.max(0, Number(raw.focused) || 0), finalPanes.length - 1);
    const ratio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, Number(raw.ratio) || 0.5));
    return { panes: finalPanes, focused, ratio };
  } catch {
    return emptyWorkspace();
  }
}
