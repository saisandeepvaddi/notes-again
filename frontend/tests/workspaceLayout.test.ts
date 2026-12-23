import { describe, expect, it } from "vitest";
import {
  MAX_TABS,
  draftTarget,
  fileTarget,
  findTarget,
  newDraftId,
  noteTarget,
  replaceTarget,
  openTarget,
  targetKey,
  activeNoteId,
  closeTab,
  emptyWorkspace,
  findNote,
  keepNote,
  moveTabToSide,
  openNote,
  pinTab,
  reorderTab,
  sanitizeWorkspace,
  setRatio,
  syncRoute,
  tabCount,
} from "../src/workspace/layout";

const ids = (state: ReturnType<typeof emptyWorkspace>, pane = 0) =>
  state.panes[pane].tabs.map((tab) => (tab.target.kind === "note" ? tab.target.noteId : -1));

describe("file tabs", () => {
  it("open once per path, sit beside notes, and replace the preview like notes do", () => {
    let state = openTarget(emptyWorkspace(), fileTarget("/docs/a.md"), "replace");
    expect(state.panes[0].tabs[0].preview).toBe(true);
    state = openTarget(state, fileTarget("/docs/b.md"), "replace");
    expect(state.panes[0].tabs.map((tab) => targetKey(tab.target))).toEqual(["file:/docs/b.md"]);
    state = openNote(state, 7, "tab");
    state = openTarget(state, fileTarget("/docs/b.md"), "tab");
    expect(state.panes[0].tabs).toHaveLength(2);
    expect(findNote(state, 7)).not.toBeNull();
  });
});

describe("workspace tabs", () => {
  it("replaces the preview tab on a plain open and keeps regular tabs", () => {
    let state = syncRoute(emptyWorkspace(), 1);
    expect(ids(state)).toEqual([1]);
    expect(state.panes[0].tabs[0].preview).toBe(true);
    state = openNote(state, 2, "replace");
    expect(ids(state)).toEqual([2]);
    state = keepNote(state, 2);
    state = openNote(state, 3, "replace");
    expect(ids(state)).toEqual([2, 3]);
    state = openNote(state, 4, "replace");
    expect(ids(state)).toEqual([2, 4]);
    expect(activeNoteId(state)).toBe(4);
  });

  it("opens a new tab next to the active one and focuses an already open note", () => {
    let state = openNote(emptyWorkspace(), 1, "tab");
    state = openNote(state, 2, "tab");
    state = openNote(state, 3, "tab");
    expect(ids(state)).toEqual([1, 2, 3]);
    state = openNote(state, 1, "tab");
    expect(ids(state)).toEqual([1, 2, 3]);
    expect(activeNoteId(state)).toBe(1);
    state = openNote(state, 4, "tab");
    expect(ids(state)).toEqual([1, 4, 2, 3]);
  });

  it("never opens one note twice, even in the other pane", () => {
    let state = openNote(emptyWorkspace(), 1, "tab");
    state = openNote(state, 2, "side");
    expect(state.panes).toHaveLength(2);
    state = openNote(state, 1, "side");
    expect(tabCount(state)).toBe(2);
    expect(findNote(state, 1)?.paneIndex).toBe(0);
    expect(state.focused).toBe(0);
  });

  it("opens to the side and closes the pane with its last tab", () => {
    let state = openNote(emptyWorkspace(), 1, "tab");
    state = openNote(state, 2, "side");
    expect(ids(state, 0)).toEqual([1]);
    expect(ids(state, 1)).toEqual([2]);
    expect(state.focused).toBe(1);
    state = closeTab(state, 1, state.panes[1].tabs[0].id);
    expect(state.panes).toHaveLength(1);
    expect(activeNoteId(state)).toBe(1);
  });

  it("closing a tab activates a neighbour, and closing the only tab leaves an empty pane", () => {
    let state = openNote(openNote(openNote(emptyWorkspace(), 1, "tab"), 2, "tab"), 3, "tab");
    state = closeTab(state, 0, state.panes[0].tabs[2].id);
    expect(activeNoteId(state)).toBe(2);
    state = closeTab(state, 0, state.panes[0].tabs[0].id);
    state = closeTab(state, 0, state.panes[0].tabs[0].id);
    expect(state.panes).toHaveLength(1);
    expect(state.panes[0].tabs).toEqual([]);
    expect(activeNoteId(state)).toBeNull();
  });

  it("pins to the front, reorders, and moves a tab to the other pane", () => {
    let state = openNote(openNote(openNote(emptyWorkspace(), 1, "tab"), 2, "tab"), 3, "tab");
    state = pinTab(state, state.panes[0].tabs[2].id, true);
    expect(ids(state)).toEqual([3, 1, 2]);
    state = reorderTab(state, 0, state.panes[0].tabs[2].id, 1);
    expect(ids(state)).toEqual([3, 2, 1]);
    state = moveTabToSide(state, state.panes[0].tabs[1].id);
    expect(state.panes).toHaveLength(2);
    expect(ids(state, 1)).toEqual([2]);
    expect(state.focused).toBe(1);
  });

  it("keeps at most 20 tabs by closing the oldest unpinned one", () => {
    let state = emptyWorkspace();
    for (let i = 1; i <= MAX_TABS + 3; i++) state = openNote(state, i, "tab");
    expect(tabCount(state)).toBe(MAX_TABS);
    expect(findNote(state, MAX_TABS + 3)).not.toBeNull();
    expect(findNote(state, 1)).toBeNull();
  });

  it("clamps the split ratio and rebuilds a safe state from damaged storage", () => {
    expect(setRatio(emptyWorkspace(), 0.99).ratio).toBe(0.8);
    expect(setRatio(emptyWorkspace(), 0.01).ratio).toBe(0.2);
    expect(sanitizeWorkspace("junk")).toMatchObject({ focused: 0 });
    const repaired = sanitizeWorkspace({
      panes: [
        {
          id: "a",
          tabs: [
            { id: "x", noteId: 1 },
            { id: "y", noteId: 1 },
            { id: "z", noteId: -4 },
            { id: "w", target: { kind: "file", path: "/a.md" } },
          ],
          active: "nope",
        },
        { id: "b", tabs: [] },
      ],
      focused: 9,
      ratio: 5,
    });
    expect(repaired.panes).toHaveLength(1);
    expect(ids(repaired)).toEqual([1, -1]);
    expect(repaired.panes[0].active).toBe("x");
    expect(repaired.focused).toBe(0);
    expect(repaired.ratio).toBe(0.8);
  });
});

describe("draft tabs", () => {
  it("never become a preview, so opening a note doesn't replace them", () => {
    const id = newDraftId();
    let state = openTarget(emptyWorkspace(), draftTarget(id), "replace");
    state = openNote(state, 5, "replace");
    expect(tabCount(state)).toBe(2);
    expect(findTarget(state, draftTarget(id))).not.toBeNull();
  });

  it("are never closed to make room", () => {
    const id = newDraftId();
    let state = openTarget(emptyWorkspace(), draftTarget(id), "tab");
    for (let i = 1; i <= MAX_TABS + 3; i++) state = openNote(state, i, "tab");
    expect(tabCount(state)).toBe(MAX_TABS);
    expect(findTarget(state, draftTarget(id))).not.toBeNull();
  });

  it("turn into the created note in place and survive a reload", () => {
    const id = newDraftId();
    let state = openNote(emptyWorkspace(), 1, "tab");
    state = openTarget(state, draftTarget(id, 7), "tab");
    const restored = sanitizeWorkspace(JSON.parse(JSON.stringify(state)));
    expect(restored.panes[0].tabs[1].target).toEqual(draftTarget(id, 7));
    state = replaceTarget(restored, draftTarget(id), noteTarget(9));
    expect(ids(state)).toEqual([1, 9]);
    expect(activeNoteId(state)).toBe(9);
  });
});
