export interface Tab {
  id: string;
  noteId: number;
  pinned: boolean;
  preview: boolean;
}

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

export const emptyWorkspace = (): WorkspaceState => ({
  panes: [{ id: nextId("p"), tabs: [], active: null }],
  focused: 0,
  ratio: 0.5,
});

export function tabCount(state: WorkspaceState) {
  return state.panes.reduce((total, pane) => total + pane.tabs.length, 0);
}

export function findNote(state: WorkspaceState, noteId: number) {
  for (let paneIndex = 0; paneIndex < state.panes.length; paneIndex++) {
    const tab = state.panes[paneIndex].tabs.find((item) => item.noteId === noteId);
    if (tab) return { paneIndex, tab };
  }
  return null;
}

export function activeNoteId(state: WorkspaceState): number | null {
  const pane = state.panes[state.focused];
  return pane?.tabs.find((tab) => tab.id === pane.active)?.noteId ?? null;
}

function trim(state: WorkspaceState): WorkspaceState {
  let next = state;
  while (tabCount(next) > MAX_TABS) {
    let removed = false;
    for (const pane of next.panes) {
      const victim = pane.tabs.find((tab) => !tab.pinned && tab.id !== pane.active);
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

export function openNote(state: WorkspaceState, noteId: number, how: OpenHow): WorkspaceState {
  const existing = findNote(state, noteId);
  if (existing) return activate(state, existing.paneIndex, existing.tab.id);

  if (how === "side") {
    const panes =
      state.panes.length > 1
        ? state.panes
        : [...state.panes, { id: nextId("p"), tabs: [], active: null }];
    const target = state.panes.length > 1 ? 1 - state.focused : 1;
    const tab: Tab = { id: nextId("t"), noteId, pinned: false, preview: false };
    return trim(
      activate(
        withPane({ ...state, panes }, target, (pane) => ({ ...pane, tabs: [...pane.tabs, tab] })),
        target,
        tab.id,
      ),
    );
  }

  const index = state.focused;
  const pane = state.panes[index];
  if (how === "replace") {
    const preview = pane.tabs.find((tab) => tab.preview && !tab.pinned);
    if (preview) {
      const replaced: Tab = { ...preview, noteId };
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
  const tab: Tab = { id: nextId("t"), noteId, pinned: false, preview: how === "replace" };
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

export function keepNote(state: WorkspaceState, noteId: number): WorkspaceState {
  const found = findNote(state, noteId);
  if (!found || !found.tab.preview) return state;
  return withPane(state, found.paneIndex, (pane) => ({
    ...pane,
    tabs: pane.tabs.map((tab) => (tab.noteId === noteId ? { ...tab, preview: false } : tab)),
  }));
}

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

export function syncRoute(state: WorkspaceState, noteId: number): WorkspaceState {
  const existing = findNote(state, noteId);
  if (existing) {
    const pane = state.panes[existing.paneIndex];
    if (pane.active === existing.tab.id && state.focused === existing.paneIndex) return state;
    return activate(state, existing.paneIndex, existing.tab.id);
  }
  return openNote(state, noteId, "replace");
}

export function setRatio(state: WorkspaceState, ratio: number): WorkspaceState {
  const clamped = Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
  return Math.abs(clamped - state.ratio) < 0.001 ? state : { ...state, ratio: clamped };
}

export function sanitizeWorkspace(value: unknown): WorkspaceState {
  try {
    const raw = value as Partial<WorkspaceState> | null;
    if (!raw || !Array.isArray(raw.panes) || raw.panes.length < 1 || raw.panes.length > 2) {
      return emptyWorkspace();
    }
    const seen = new Set<number>();
    const panes: Pane[] = raw.panes.map((pane) => {
      const tabs: Tab[] = [];
      for (const tab of Array.isArray(pane?.tabs) ? pane.tabs : []) {
        if (
          tab &&
          Number.isSafeInteger(tab.noteId) &&
          tab.noteId > 0 &&
          typeof tab.id === "string" &&
          !seen.has(tab.noteId) &&
          tabs.length < MAX_TABS
        ) {
          seen.add(tab.noteId);
          tabs.push({
            id: tab.id,
            noteId: tab.noteId,
            pinned: !!tab.pinned,
            preview: !!tab.preview,
          });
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
