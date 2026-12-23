import {
  DotsThreeIcon,
  PushPinIcon,
  PushPinSlashIcon,
  SidebarSimpleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ShortcutHint } from "@/shortcuts/Keys";
import { cn } from "@/lib/utils";
import { useNote } from "@/notes/hooks/useNote";
import { noteTitleText } from "@/notes/NoteTitle";
import { fileName } from "@/files/api";
import { useDraftTitle } from "@/notes/new-note-form/draftTabs";
import { StripNewTabButton } from "./NewTabButton";
import type { Tab, Target } from "./layout";
import { workspace } from "./store";

export const TAB_DRAG = "application/x-notes-again-tab";

export interface TabEntry {
  paneIndex: number;
  tab: Tab;
  active: boolean;
}

function TabTitle({ target, preview }: { target: Target; preview: boolean }) {
  if (target.kind === "file") {
    return (
      <span className={cn("min-w-0 truncate", preview && "italic")} title={target.path}>
        {fileName(target.path)}
      </span>
    );
  }
  if (target.kind === "draft") return <DraftTabTitle draftId={target.draftId} />;
  return <NoteTabTitle noteId={target.noteId} preview={preview} />;
}

function DraftTabTitle({ draftId }: { draftId: string }) {
  const title = noteTitleText(useDraftTitle(draftId)).trim();
  return <span className="min-w-0 truncate">{title || "New note"}</span>;
}

function NoteTabTitle({ noteId, preview }: { noteId: number; preview: boolean }) {
  const note = useNote(noteId);
  const title = note.data ? noteTitleText(note.data.name).trim() : "";
  return (
    <span className={cn("min-w-0 truncate", preview && "italic")}>
      {title || (note.isError ? "Unavailable" : note.isPending ? "…" : "Untitled")}
    </span>
  );
}

interface Props {
  entries: TabEntry[];
  focusedPane: number;
  canSplit: boolean;
  onActivate: (entry: TabEntry) => void;
  onClose: (entry: TabEntry) => void;
  onNew: () => void;
}

export function TabStrip({ entries, focusedPane, canSplit, onActivate, onClose, onNew }: Props) {
  const [dragOver, setDragOver] = useState<string | null>(null);
  return (
    <div
      data-zen-hide
      data-slot="tab-strip"
      data-window-drag
      role="tablist"
      aria-label="Open notes"
      className="flex h-9 shrink-0 items-stretch gap-px overflow-x-auto border-b bg-muted/40 px-1 pt-1"
    >
      {entries.map((entry) => {
        const { tab, active, paneIndex } = entry;
        const current = active && paneIndex === focusedPane;
        return (
          <div
            key={tab.id}
            role="presentation"
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData(TAB_DRAG, tab.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes(TAB_DRAG)) {
                event.preventDefault();
                setDragOver(tab.id);
              }
            }}
            onDragLeave={() => setDragOver(null)}
            onDrop={(event) => {
              const id = event.dataTransfer.getData(TAB_DRAG);
              setDragOver(null);
              if (!id) return;
              event.preventDefault();
              const at = entries.findIndex((item) => item.tab.id === tab.id);
              workspace.reorder(paneIndex, id, at);
            }}
            onAuxClick={(event) => {
              if (event.button === 1) {
                event.preventDefault();
                onClose(entry);
              }
            }}
            className={cn(
              "group/tab relative flex min-w-24 max-w-52 items-center gap-1 rounded-t-md border border-b-0 border-transparent px-2 text-xs",
              active ? "bg-background" : "text-muted-foreground hover:bg-background/60",
              current && "border-border",
              dragOver === tab.id && "outline-2 outline-ring",
            )}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              title={undefined}
              onClick={() => onActivate(entry)}
              onDoubleClick={() => {
                if (tab.target.kind === "note") workspace.keep(tab.target.noteId);
                else if (tab.target.kind === "file") workspace.keepFile(tab.target.path);
              }}
              className="flex min-w-0 flex-1 items-center gap-1 py-1 text-left outline-none focus-visible:underline"
            >
              {tab.pinned && <PushPinIcon className="size-3 shrink-0" weight="fill" />}
              <TabTitle target={tab.target} preview={tab.preview} />
            </button>
            <Popover>
              <PopoverTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Tab actions"
                    className="opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
                  >
                    <DotsThreeIcon />
                  </Button>
                }
              />
              <PopoverContent align="start" className="w-52 gap-0 p-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => workspace.pin(tab.id, !tab.pinned)}
                >
                  {tab.pinned ? <PushPinSlashIcon /> : <PushPinIcon />}
                  {tab.pinned ? "Unpin tab" : "Pin tab"}
                </Button>
                {canSplit && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full justify-start"
                    onClick={() => workspace.toSide(tab.id)}
                  >
                    <SidebarSimpleIcon /> Move to the other pane
                    <ShortcutHint id="tabs.side" className="ml-auto" />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => onClose(entry)}
                >
                  <XIcon /> Close tab
                  <ShortcutHint id="tabs.close" className="ml-auto" />
                </Button>
              </PopoverContent>
            </Popover>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Close tab`}
              className={cn(
                "shrink-0",
                !active && "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100",
              )}
              onClick={() => onClose(entry)}
            >
              <XIcon />
            </Button>
          </div>
        );
      })}
      <span className="sticky right-0 flex items-center bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] px-0.5">
        <StripNewTabButton onClick={onNew} />
      </span>
    </div>
  );
}
