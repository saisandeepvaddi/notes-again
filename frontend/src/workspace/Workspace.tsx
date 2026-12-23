import { useShortcuts } from "@/shortcuts/useShortcuts";
import { PaneFocusContext } from "./paneFocus";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useLayoutEffect, useState } from "react";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { cn } from "@/lib/utils";
import { NoteDetailContainer } from "@/notes/note-detail/NoteDetailContainer";
import NewNoteForm from "@/notes/new-note-form/NewNoteForm";
import { draftHasWriting, removeDraft } from "@/notes/new-note-form/draftTabs";
import { FileView } from "@/files/FileView";
import { isFileDirty } from "@/files/dirty";
import { activeTarget, targetKey, type Pane, type Tab, type Target } from "./layout";
import { ScrollRootContext } from "./scrollRoot";
import { workspace, useWorkspace } from "./store";
import { TAB_DRAG, TabStrip, type TabEntry } from "./TabStrip";
import { useGoto } from "./useGoto";
import { useNarrow } from "./useNarrow";
import { useOpenNewTab } from "./useOpenNewTab";

function confirmClose(target: Target): boolean {
  if (target.kind === "draft") {
    return (
      !draftHasWriting(target.draftId) ||
      window.confirm("This note hasn't been created yet. Close it and discard the draft?")
    );
  }
  return (
    target.kind !== "file" ||
    !isFileDirty(target.path) ||
    window.confirm("This file has unsaved changes. Close it and discard them?")
  );
}

function closeTab(paneIndex: number, tab: Tab): boolean {
  if (!confirmClose(tab.target)) return false;
  workspace.close(paneIndex, tab.id);
  if (tab.target.kind === "draft") removeDraft(tab.target.draftId);
  return true;
}

interface PaneViewProps {
  pane: Pane;
  paneIndex: number;
  entries: TabEntry[];
  showStrip: boolean;
  canSplit: boolean;
  focusedPane: number;
  grouped?: boolean;
}

function PaneView({
  pane,
  paneIndex,
  entries,
  showStrip,
  canSplit,
  focusedPane,
  grouped,
}: PaneViewProps) {
  const goto = useGoto();
  const openNewTab = useOpenNewTab();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [dropSide, setDropSide] = useState(false);
  const active = pane.tabs.find((tab) => tab.id === pane.active) ?? null;
  const close = (entry: TabEntry) => {
    if (!closeTab(entry.paneIndex, entry.tab)) return;
    goto(activeTarget(workspace.get()));
  };
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col",
        showStrip && grouped && "h-full",
        showStrip && !grouped && "-m-4 h-[calc(100dvh-3rem)] md:h-dvh",
      )}
      onMouseDownCapture={() => {
        if (focusedPane !== paneIndex) {
          workspace.focus(paneIndex);
          const next = activeTarget(workspace.get());
          if (next !== null) goto(next);
        }
      }}
      onDragOver={(event) => {
        if (canSplit && event.dataTransfer.types.includes(TAB_DRAG)) {
          const rect = event.currentTarget.getBoundingClientRect();
          const near = event.clientX > rect.left + rect.width * 0.7;
          if (near) event.preventDefault();
          setDropSide(near);
        }
      }}
      onDragLeave={() => setDropSide(false)}
      onDrop={(event) => {
        const id = event.dataTransfer.getData(TAB_DRAG);
        if (dropSide && id) {
          event.preventDefault();
          workspace.toSide(id);
          const next = activeTarget(workspace.get());
          if (next !== null) goto(next);
        }
        setDropSide(false);
      }}
    >
      {showStrip && (
        <TabStrip
          entries={entries}
          focusedPane={focusedPane}
          canSplit={canSplit}
          onActivate={(entry) => {
            workspace.activate(entry.paneIndex, entry.tab.id);
            goto(entry.tab.target);
          }}
          onClose={close}
          onNew={() => {
            workspace.focus(paneIndex);
            openNewTab();
          }}
        />
      )}
      <div
        ref={setScroller}
        className={cn("min-h-0 flex-1", showStrip && "pane-scroller overflow-y-auto")}
      >
        <ScrollRootContext.Provider value={showStrip ? scroller : null}>
          {active?.target.kind === "note" && (
            <PaneFocusContext.Provider value={focusedPane === paneIndex}>
              <NoteDetailContainer key={active.target.noteId} noteId={active.target.noteId} />
            </PaneFocusContext.Provider>
          )}
          {active?.target.kind === "draft" && (
            <NewNoteForm
              key={active.target.draftId}
              tab={active.target.draftId}
              projectId={active.target.projectId}
            />
          )}
          {active?.target.kind === "file" && (
            <FileView key={active.target.path} path={active.target.path} />
          )}
        </ScrollRootContext.Provider>
      </div>
      {dropSide && (
        <div className="pointer-events-none absolute inset-y-0 right-0 z-30 w-[30%] border-l-2 border-ring bg-ring/10" />
      )}
    </div>
  );
}

export function Workspace({ routeTarget }: { routeTarget: Target }) {
  const ws = useWorkspace();
  const narrow = useNarrow();
  const goto = useGoto();

  const routeKey = targetKey(routeTarget);
  useLayoutEffect(() => {
    workspace.syncTarget(routeTarget);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  const focusedTab = () => {
    const state = workspace.get();
    const pane = state.panes[state.focused];
    const index = pane?.tabs.findIndex((tab) => tab.id === pane.active) ?? -1;
    return { paneIndex: state.focused, pane, index, tab: pane?.tabs[index] };
  };
  const closeCurrent = () => {
    const { paneIndex, tab } = focusedTab();
    if (!tab || !closeTab(paneIndex, tab)) return;
    goto(activeTarget(workspace.get()));
  };
  const showTab = (position: (index: number, count: number) => number) => {
    const { paneIndex, pane, index } = focusedTab();
    const next = pane?.tabs[position(index, pane.tabs.length)];
    if (!next) return;
    workspace.activate(paneIndex, next.id);
    goto(next.target);
  };
  useShortcuts({
    "tabs.close": closeCurrent,
    "tabs.previous": () => showTab((index, count) => (index - 1 + count) % count),
    "tabs.next": () => showTab((index, count) => (index + 1) % count),
    "tabs.side": () => {
      const { tab } = focusedTab();
      if (!tab || narrow) return;
      workspace.toSide(tab.id);
      goto(activeTarget(workspace.get()));
    },
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
      if (!digit || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      showTab(() => Number(digit) - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const close =
        event.key.toLowerCase() === "w" && isTauri() && (event.metaKey || event.ctrlKey);
      if (!close) return;
      event.preventDefault();
      closeCurrent();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const twoPanes = ws.panes.length > 1 && !narrow;
  const focused = Math.min(ws.focused, ws.panes.length - 1);
  const entriesFor = (paneIndex: number): TabEntry[] =>
    ws.panes[paneIndex].tabs.map((tab) => ({
      tab,
      paneIndex,
      active: ws.panes[paneIndex].active === tab.id,
    }));
  const allEntries = ws.panes.flatMap((_, index) => entriesFor(index));

  if (!twoPanes) {
    const pane = ws.panes[focused];
    const entries = narrow ? allEntries : entriesFor(focused);
    return (
      <PaneView
        pane={pane}
        paneIndex={focused}
        entries={entries}
        showStrip={entries.length > 1}
        canSplit={!narrow}
        focusedPane={focused}
      />
    );
  }
  return (
    <ResizablePanelGroup
      orientation="horizontal"
      className="-m-4 w-[calc(100%+2rem)]"
      style={{ height: "100dvh" }}
      onLayoutChanged={(layout) => {
        const first = layout["pane-a"];
        if (typeof first === "number") workspace.ratio(first / 100);
      }}
    >
      <ResizablePanel id="pane-a" defaultSize={`${ws.ratio * 100}%`} minSize="320px">
        <PaneView
          pane={ws.panes[0]}
          paneIndex={0}
          entries={entriesFor(0)}
          showStrip
          canSplit
          focusedPane={focused}
          grouped
        />
      </ResizablePanel>
      <ResizableHandle withHandle />
      <ResizablePanel id="pane-b" minSize="320px">
        <PaneView
          pane={ws.panes[1]}
          paneIndex={1}
          entries={entriesFor(1)}
          showStrip
          canSplit
          focusedPane={focused}
          grouped
        />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
