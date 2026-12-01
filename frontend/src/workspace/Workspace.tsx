import { useNavigate } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useLayoutEffect, useState } from "react";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { cn } from "@/lib/utils";
import { lastNotesSearch } from "@/notes/notes-list/notesSearch";
import { NoteDetailContainer } from "@/notes/note-detail/NoteDetailContainer";
import { activeNoteId, type Pane } from "./layout";
import { ScrollRootContext } from "./scrollRoot";
import { workspace, useWorkspace } from "./store";
import { TAB_DRAG, TabStrip, type TabEntry } from "./TabStrip";
import { useNarrow } from "./useNarrow";

function useGoto() {
  const navigate = useNavigate();
  return (noteId: number | null) => {
    if (noteId === null) void navigate({ to: "/notes", search: lastNotesSearch() });
    else void navigate({ to: "/notes/$noteId", params: { noteId: String(noteId) } });
  };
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
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [dropSide, setDropSide] = useState(false);
  const active = pane.tabs.find((tab) => tab.id === pane.active) ?? null;
  const close = (entry: TabEntry) => {
    workspace.close(entry.paneIndex, entry.tab.id);
    goto(activeNoteId(workspace.get()));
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
          const next = activeNoteId(workspace.get());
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
          const next = activeNoteId(workspace.get());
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
            goto(entry.tab.noteId);
          }}
          onClose={close}
        />
      )}
      <div
        ref={setScroller}
        className={cn("min-h-0 flex-1", showStrip && "pane-scroller overflow-y-auto")}
      >
        <ScrollRootContext.Provider value={showStrip ? scroller : null}>
          {active && <NoteDetailContainer key={active.noteId} noteId={active.noteId} />}
        </ScrollRootContext.Provider>
      </div>
      {dropSide && (
        <div className="pointer-events-none absolute inset-y-0 right-0 z-30 w-[30%] border-l-2 border-ring bg-ring/10" />
      )}
    </div>
  );
}

export function Workspace({ routeNoteId }: { routeNoteId: number }) {
  const ws = useWorkspace();
  const narrow = useNarrow();
  const goto = useGoto();

  useLayoutEffect(() => {
    workspace.syncRoute(routeNoteId);
  }, [routeNoteId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const close =
        event.key.toLowerCase() === "w" &&
        ((isTauri() && (event.metaKey || event.ctrlKey)) || (event.altKey && !event.shiftKey));
      if (!close) return;
      const state = workspace.get();
      const pane = state.panes[state.focused];
      if (!pane?.active) return;
      event.preventDefault();
      workspace.close(state.focused, pane.active);
      goto(activeNoteId(workspace.get()));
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
