import {
  BookBookmarkIcon,
  CopyIcon,
  DotsThreeIcon,
  FloppyDiskIcon,
  FolderOpenIcon,
} from "@phosphor-icons/react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { toast } from "@/components/ui/toast";
import { displayAttributes } from "@/lib/noteDisplay";
import { getStoredReadingPrefs } from "@/lib/readingPrefs";
import { MarkdownEditor } from "@/notes/MarkdownEditor";
import { LineNumbers } from "@/notes/LineNumbers";
import { NoteContent } from "@/notes/NoteContent";
import { SourceEditor } from "@/notes/SourceEditor";
import { OutlineButton } from "@/notes/note-detail/OutlineButton";
import { ViewModeSwitch, type NoteViewMode } from "@/notes/note-detail/ViewModeSwitch";
import { useCreateNewNote } from "@/notes/new-note-form/useCreateNewNote";
import { NewTabButton } from "@/workspace/NewTabButton";
import { workspace } from "@/workspace/store";
import {
  confirmPath,
  fileAssetUrl,
  fileName,
  openFileOnDisk,
  saveFileAs,
  saveFileToDisk,
  saveProblem,
  type OpenedFile,
} from "./api";
import { setFileDirty } from "./dirty";
import { rewriteRelativeLinks } from "./links";

type Load =
  | { status: "loading" }
  | { status: "confirm"; path: string }
  | { status: "error"; message: string }
  | { status: "ready"; file: OpenedFile };

const AUTOSAVE_KEY = "notes-again.file-autosave.v1";

export const getFileAutosave = () => {
  try {
    return window.localStorage.getItem(AUTOSAVE_KEY) === "on";
  } catch {
    return false;
  }
};

export const setFileAutosave = (on: boolean) => {
  try {
    window.localStorage.setItem(AUTOSAVE_KEY, on ? "on" : "off");
  } catch {}
};

export function FileView({ path }: { path: string }) {
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [file, setFile] = useState<OpenedFile | null>(null);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<NoteViewMode>("read");
  const lineNumbers = getStoredReadingPrefs().numbers === "on";
  const [editorKey, setEditorKey] = useState(0);
  const [problem, setProblem] = useState<"changed" | "missing" | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const createNote = useCreateNewNote();
  const textRef = useRef(text);
  textRef.current = text;
  const dirty = file !== null && text !== file.content;

  const open = useCallback(
    async (confirmed: boolean) => {
      setLoad({ status: "loading" });
      try {
        const opened = await openFileOnDisk(path, confirmed);
        setFile(opened);
        setText(opened.content);
        setEditorKey((key) => key + 1);
        setLoad({ status: "ready", file: opened });
      } catch (error) {
        const ask = confirmPath(error);
        if (ask) setLoad({ status: "confirm", path: ask });
        else
          setLoad({
            status: "error",
            message: error instanceof Error ? error.message : "That file could not be opened.",
          });
      }
    },
    [path],
  );

  useEffect(() => {
    void open(false);
  }, [open]);

  useEffect(() => {
    setFileDirty(path, dirty);
    if (dirty) workspace.keepFile(path);
    return () => setFileDirty(path, false);
  }, [path, dirty]);

  const save = useCallback(
    async (force = false) => {
      if (!file || saving) return;
      setSaving(true);
      try {
        const content = textRef.current;
        const result = await saveFileToDisk({
          path,
          content,
          expectedHash: file.hash,
          force,
        });
        setFile({ ...file, content, hash: result.hash, modified_ms: result.modified_ms });
        setProblem(null);
      } catch (error) {
        const kind = saveProblem(error);
        if (kind) setProblem(kind);
        else
          toast.add({
            type: "error",
            description: error instanceof Error ? error.message : "The file could not be saved.",
          });
      } finally {
        setSaving(false);
      }
    },
    [file, path, saving],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  useEffect(() => {
    if (!dirty || problem || !getFileAutosave()) return;
    const timer = setTimeout(() => void save(), 1500);
    return () => clearTimeout(timer);
  }, [text, dirty, problem, save]);

  const addToLibrary = async () => {
    try {
      const name = fileName(path).replace(/\.(md|markdown|txt)$/i, "");
      const note = await createNote.mutateAsync({
        name: name.slice(0, 200),
        content: textRef.current,
        first_reminder_at: new Date(),
        difficulty: null,
        tag_ids: [],
        project_id: null,
        in_review: false,
      });
      toast.add({ type: "success", description: "Added to your library as a Note only" });
      workspace.openNote(note.id, "tab");
      void navigate({ to: "/notes/$noteId", params: { noteId: String(note.id) } });
    } catch {
      toast.add({ type: "error", description: "Could not add this file to your library." });
    }
  };

  const saveCopy = async () => {
    try {
      const chosen = await invoke<string | null>("plugin:dialog|save", {
        options: { defaultPath: fileName(path), title: "Save a copy" },
      });
      if (!chosen) return;
      const copy = await saveFileAs(chosen, textRef.current);
      setProblem(null);
      toast.add({ type: "success", description: `Saved a copy as ${copy.name}` });
      workspace.openFile(copy.path, "tab");
      void navigate({ to: "/file", search: { path: copy.path } });
    } catch {
      toast.add({ type: "error", description: "Could not save a copy." });
    }
  };

  if (load.status === "loading") {
    return <p className="p-8 text-sm text-muted-foreground">Opening {fileName(path)}…</p>;
  }
  if (load.status === "confirm") {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-3 p-8">
        <h1 className="font-reading text-lg font-semibold">Open this file?</h1>
        <p className="text-sm break-all text-muted-foreground">{load.path}</p>
        <p className="text-xs text-muted-foreground">
          A link asked Notes Again to open it. It opens read-only until you choose Edit.
        </p>
        <div className="flex gap-2">
          <Button onClick={() => void open(true)}>Open file</Button>
          <Button variant="outline" onClick={() => closeThisTab(path, navigate)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }
  if (load.status === "error") {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-3 p-8">
        <h1 className="font-reading text-lg font-semibold">Could not open the file</h1>
        <p className="text-sm text-muted-foreground">{load.message}</p>
        <p className="text-xs break-all text-muted-foreground">{path}</p>
        <div>
          <Button variant="outline" onClick={() => closeThisTab(path, navigate)}>
            Close tab
          </Button>
        </div>
      </div>
    );
  }

  const shown = file ?? load.file;
  const fileActions = [
    {
      label: "Add to library",
      icon: BookBookmarkIcon,
      run: addToLibrary,
    },
    ...(isTauri()
      ? [
          { label: "Save a copy…", icon: FloppyDiskIcon, run: saveCopy },
          {
            label: "Show in folder",
            icon: FolderOpenIcon,
            run: () =>
              invoke("plugin:opener|reveal_item_in_dir", { paths: [path] }).catch(() =>
                toast.add({ type: "error", description: "Could not show the file." }),
              ),
          },
        ]
      : []),
    {
      label: "Copy path",
      icon: CopyIcon,
      run: () =>
        navigator.clipboard.writeText(path).then(
          () => toast.add({ type: "success", description: "Path copied" }),
          () => toast.add({ type: "error", description: "Could not copy the path." }),
        ),
    },
  ];
  return (
    <div
      className="note-page -m-4 flex min-h-[calc(100dvh-3rem)] flex-col md:min-h-dvh"
      {...displayAttributes({})}
    >
      <div
        data-window-drag
        className="note-bar @container sticky top-12 z-20 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 bg-background px-4 py-1.5 md:top-0"
      >
        <div className="flex min-w-0 flex-1 basis-40 items-center gap-1.5">
          <SidebarTrigger className="-ml-1 hidden md:inline-flex" />
          <span className="flex @max-[36rem]:hidden">
            <NewTabButton />
          </span>
          <p className="min-w-0 truncate text-sm" title={path}>
            <span className="text-muted-foreground">{folderName(path)}</span>
            <span className="font-medium">{shown.name}</span>
          </p>
          {dirty && (
            <span
              role="status"
              aria-label="Unsaved changes"
              className="size-2 shrink-0 rounded-full bg-primary"
            />
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          {mode === "source" ? null : <OutlineButton markdown={text} scope=".note-sheet" />}
          <ViewModeSwitch value={mode} onChange={setMode} />
          {(dirty || saving) && (
            <Button
              size="sm"
              onClick={() => void save()}
              disabled={saving}
              className="animate-in fade-in-0 zoom-in-95 duration-200"
            >
              <FloppyDiskIcon /> {saving ? "Saving…" : "Save"}
            </Button>
          )}
          <Popover open={actionsOpen} onOpenChange={setActionsOpen}>
            <PopoverTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="More file actions"
                  title="More file actions"
                >
                  <DotsThreeIcon />
                </Button>
              }
            />
            <PopoverContent align="end" className="w-52 gap-0 p-1">
              {fileActions.map((action) => (
                <Button
                  key={action.label}
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => {
                    setActionsOpen(false);
                    void action.run();
                  }}
                >
                  <action.icon /> {action.label}
                </Button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
      </div>
      <div className="flex-1 px-4 pt-4 pb-20 md:px-8">
        <div className="note-column note-sheet">
          {mode === "edit" ? (
            <MarkdownEditor
              key={editorKey}
              markdown={text}
              onChange={setText}
              resolveImage={(src) =>
                /^[a-z][a-z0-9+.-]*:|^\//i.test(src) ? src : fileAssetUrl(path, src)
              }
              className="rounded-none border-0 bg-transparent px-0 py-0 dark:bg-transparent"
              contentClassName="markdown-paper"
            />
          ) : mode === "source" ? (
            <SourceEditor value={text} onChange={setText} lineNumbers={lineNumbers} />
          ) : (
            <NoteContent markdown={rewriteRelativeLinks(text, path)} className="markdown-paper" />
          )}
          {lineNumbers && mode !== "source" && <LineNumbers key={mode} markdown={text} />}
        </div>
      </div>
      <AlertDialog open={problem !== null} onOpenChange={(value) => !value && setProblem(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {problem === "missing" ? "The file is gone" : "The file changed on disk"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {problem === "missing"
                ? "It no longer exists at this path. Save writes it again, or save a copy somewhere else."
                : "Another program changed it after you opened it. Reload to take that version (your edits here are discarded), overwrite it with your text, or save your text as a separate file."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            {problem === "changed" && (
              <Button
                variant="outline"
                onClick={() => {
                  setProblem(null);
                  void open(true);
                }}
              >
                Reload from disk
              </Button>
            )}
            <Button variant="outline" onClick={() => void saveCopy()}>
              Save a copy…
            </Button>
            <AlertDialogAction onClick={() => void save(true)}>Overwrite</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function folderName(path: string) {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length > 1 ? `${parts[parts.length - 2]} / ` : "";
}

function closeThisTab(path: string, navigate: ReturnType<typeof useNavigate>) {
  const state = workspace.get();
  for (let paneIndex = 0; paneIndex < state.panes.length; paneIndex++) {
    const tab = state.panes[paneIndex].tabs.find(
      (item) => item.target.kind === "file" && item.target.path === path,
    );
    if (tab) workspace.close(paneIndex, tab.id);
  }
  void navigate({ to: "/notes" });
}
