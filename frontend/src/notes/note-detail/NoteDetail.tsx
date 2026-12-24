import { use } from "react";
import { useShortcuts } from "@/shortcuts/useShortcuts";
import { ShortcutHint, ShortcutTooltip } from "@/shortcuts/Keys";
import { PaneFocusContext } from "@/workspace/paneFocus";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { usePageCommands, type PaletteCommand } from "@/command-palette/PaletteContext";
import { useAiEnabled } from "@/discussion/aiConfig";
import { displayAttributes } from "@/lib/noteDisplay";
import { getStoredReadingPrefs } from "@/lib/readingPrefs";
import { useScrollRoot } from "@/workspace/scrollRoot";
import { NewTabButton } from "@/workspace/NewTabButton";
import { workspace } from "@/workspace/store";
import { setZen } from "@/lib/zenMode";
import { LineNumbers } from "../LineNumbers";
import { DisplayMenu } from "./DisplayMenu";
import { useNoteDisplay } from "./useNoteDisplay";
import { ZenExit } from "../ZenExit";
import { forgetRecentNote, rememberRecentNote } from "@/command-palette/recentNotes";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { toast } from "@/components/ui/toast";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { cn } from "@/lib/utils";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  ArrowsInSimpleIcon,
  CheckCircleIcon,
  ClockCounterClockwiseIcon,
  ClockIcon,
  CopyIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  FilesIcon,
  LinkIcon,
  LinkSimpleIcon,
  MarkdownLogoIcon,
  PaperclipIcon,
  PushPinIcon,
  PushPinSlashIcon,
  SparkleIcon,
  SpinnerGapIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DifficultySelector } from "../DifficultySelector";
import { getDifficulty } from "../difficulty";
import { useAttachTag } from "../hooks/useAttachTag";
import { useDeleteNote } from "../hooks/useDeleteNote";
import { useDetachTag } from "../hooks/useDetachTag";
import type { NoteItem, Tag } from "../new-note-form/types";
import { useRestoreNote } from "../hooks/useRestoreNote";
import { useSetNoteStatus } from "../hooks/usePausing";
import { useDuplicateNote } from "../hooks/useDuplicateNote";
import { useSetPinned } from "../hooks/useSetPinned";
import { findTemplatesProject } from "../templates";
import { useSetProject } from "../hooks/useSetProject";
import { useUpdateNote } from "../hooks/useUpdateNote";
import { MarkdownEditor } from "../MarkdownEditor";
import { NoteContent } from "../NoteContent";
import { SourceEditor } from "../SourceEditor";
import { OutlineButton } from "./OutlineButton";
import {
  readViewMode,
  rememberViewMode,
  ViewModeSwitch,
  type NoteViewMode,
} from "./ViewModeSwitch";
import { lastNotesSearch } from "../notes-list/notesSearch";
import { NoteTitle, noteTitleText } from "../NoteTitle";
import { copyNoteMarkdown, downloadNoteMarkdown } from "./noteMarkdown";
import { NoteFooter } from "./NoteFooter";
import { ProjectPicker } from "../ProjectPicker";
import { REVIEW_STATUS_ICONS } from "../ReviewStatusPicker";
import { reviewStatusOf, type ReviewStatus } from "../reviewStatus";
import { TagPicker } from "../TagPicker";
import { SyncConflictBanner } from "@/sync/ConflictResolver";
import { uploadAttachment } from "@/attachments/api";
import { Backlinks } from "@/links/Backlinks";
import { LinkNotePanel } from "@/links/LinkNotePanel";
import { noteLinkMarkdown } from "@/links/uri";
import { ATTACHMENT_ACCEPT, attachmentMarkdown } from "@/attachments/uri";
const RevisionsPanel = lazy(() =>
  import("@/revisions/RevisionsPanel").then((module) => ({ default: module.RevisionsPanel })),
);
const DiscussionPanel = lazy(() =>
  import("@/discussion/DiscussionPanel").then((module) => ({ default: module.DiscussionPanel })),
);

const AUTOSAVE_DELAY_MS = 800;

type SaveState = "saved" | "unsaved" | "saving" | "error";

const STATUS_TOASTS: Record<ReviewStatus, string> = {
  active: "In review: it comes up on its schedule",
  paused: "Paused: kept out of review for now",
  "note-only": "Note only: no longer part of review",
};

const STATUS_NOTICES: Record<Exclude<ReviewStatus, "active">, string> = {
  paused: "Paused: kept out of review for now. Switch back to In review to pick up its schedule.",
  "note-only":
    "Note only: a plain note with no reviews or due dates. Switch to In review to start reviewing it.",
};

interface NoteDetailProps {
  note: NoteItem;
}

function focusEditor(attempt = 0) {
  const editor = document.querySelector<HTMLElement>(
    ".note-column [contenteditable='true'], .note-column .cm-content",
  );
  if (editor) editor.focus();
  else if (attempt < 20) setTimeout(() => focusEditor(attempt + 1), 50);
}

export function NoteDetail({ note }: NoteDetailProps) {
  const noteId = note.id;
  const navigate = useNavigate();
  const { mutateAsync: updateNote } = useUpdateNote({ noteId });
  const { mutateAsync: deleteNote } = useDeleteNote({ noteId });
  const { mutateAsync: restoreNote } = useRestoreNote({ noteId });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const aiEnabled = useAiEnabled();
  const [discussionOpen, setDiscussionOpen] = useState(false);
  const [discussionMounted, setDiscussionMounted] = useState(false);
  const contentRef = useRef(note.content);
  const fileInput = useRef<HTMLInputElement>(null);
  const [attaching, setAttaching] = useState(false);
  const attachFile = async (file: File) => {
    setAttaching(true);
    try {
      const info = await uploadAttachment(noteId, file);
      changeContent(`${contentRef.current.trimEnd()}\n\n${attachmentMarkdown(info)}\n`);
      setEditorKey((key) => key + 1);
    } catch (failure) {
      toast.add({
        type: "error",
        description: failure instanceof Error ? failure.message : "Could not attach the file.",
      });
    } finally {
      setAttaching(false);
    }
  };
  const [linkOpen, setLinkOpen] = useState(false);
  const {
    display,
    change: changeDisplay,
    reset: resetDisplay,
  } = useNoteDisplay(note.uid ?? `id-${noteId}`);
  const lineNumbers = (display.numbers ?? getStoredReadingPrefs().numbers) === "on";
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyMounted, setHistoryMounted] = useState(false);
  const { mutateAsync: attachTag } = useAttachTag({ noteId });
  const { mutateAsync: detachTag } = useDetachTag({ noteId });
  const { mutateAsync: setProject } = useSetProject({ noteId });
  const { mutate: setPinned } = useSetPinned(noteId);
  const pinned = note.pinned_at !== null;
  const { mutateAsync: setStatus, isPending: isChangingStatus } = useSetNoteStatus(noteId);

  const [name, setName] = useState(note.name);
  useDocumentTitle(name.trim() || "Untitled note");
  const [editingTitle, setEditingTitle] = useState(false);
  const [content, setContent] = useState(note.content);
  contentRef.current = content;
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveInFlight = useRef<Promise<unknown> | null>(null);
  const isFirstRender = useRef(true);
  const editVersion = useRef(0);
  const leaveAfterDelete = useRef(false);

  const changeName = (value: string) => {
    editVersion.current += 1;
    workspace.keep(noteId);
    setSaveState("unsaved");
    setName(value);
  };
  const changeContent = (value: string) => {
    editVersion.current += 1;
    workspace.keep(noteId);
    setSaveState("unsaved");
    setContent(value);
  };

  const [editorKey, setEditorKey] = useState(0);
  const [viewMode, setViewMode] = useState<NoteViewMode>(readViewMode);
  const changeViewMode = (mode: NoteViewMode) => {
    if (mode === "edit") setEditorKey((key) => key + 1);
    rememberViewMode(mode);
    setViewMode(mode);
  };
  const replaceText = useCallback((text: { name: string; content: string }) => {
    editVersion.current += 1;
    setName(text.name);
    setContent(text.content);
    setSaveState("saved");
    setEditorKey((key) => key + 1);
  }, []);

  const lastLoaded = useRef({ name: note.name, content: note.content });
  const baseUpdatedAt = useRef(note.updated_at);
  useEffect(() => {
    const previous = lastLoaded.current;
    lastLoaded.current = { name: note.name, content: note.content };
    const untouched =
      saveState === "saved" && name === previous.name && content === previous.content;
    const changedElsewhere = note.name !== previous.name || note.content !== previous.content;
    if (untouched || (name === note.name && content === note.content))
      baseUpdatedAt.current = note.updated_at;
    if (untouched && changedElsewhere) replaceText(note);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.name, note.content, note.updated_at.getTime()]);

  useEffect(() => {
    rememberRecentNote({ id: note.id, title: noteTitleText(note.name).trim() });
  }, [note.id, note.name]);

  const flushSaveRef = useRef<() => Promise<unknown>>(async () => undefined);
  const flushSave = () => flushSaveRef.current();

  const { mutateAsync: duplicateNote } = useDuplicateNote();
  const isTemplate =
    note.project !== null && findTemplatesProject([note.project ?? { name: "" }]) !== undefined;
  const duplicate = useCallback(
    async (mode: "copy" | "template") => {
      try {
        await flushSaveRef.current();
      } catch {
        toast.add({ type: "error", description: "Save this note successfully before copying it." });
        return;
      }
      const copy = await duplicateNote({ noteId, mode }).catch(() => null);
      if (!copy) return;
      if (mode === "template") {
        toast.add({ type: "success", description: "Saved to the Templates project" });
        return;
      }
      await navigate({ to: "/notes/$noteId", params: { noteId: String(copy.id) } });
    },
    [duplicateNote, navigate, noteId],
  );

  const copyMarkdown = useCallback(async () => {
    try {
      await copyNoteMarkdown(noteId, () => flushSaveRef.current());
      toast.add({ type: "success", description: "Copied as Markdown" });
    } catch (error) {
      console.error("error:", error);
      toast.add({ type: "error", priority: "high", description: "Couldn't copy the note" });
    }
  }, [noteId]);

  const downloadMarkdown = useCallback(async () => {
    try {
      await downloadNoteMarkdown(noteId, () => flushSaveRef.current());
    } catch (error) {
      console.error("error:", error);
      toast.add({ type: "error", priority: "high", description: "Couldn't download the note" });
    }
  }, [noteId]);

  const pageCommands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: "copy-note-markdown",
        label: "Copy note as Markdown",
        icon: MarkdownLogoIcon,
        keywords: "clipboard llm ai agent export frontmatter",
        run: () => void copyMarkdown(),
      },
      {
        id: "download-note-markdown",
        label: "Download note as Markdown",
        icon: DownloadSimpleIcon,
        keywords: "export save file md",
        run: () => void downloadMarkdown(),
      },
      {
        id: "copy-note-link",
        label: "Copy link to this note",
        icon: LinkIcon,
        keywords: "url share clipboard",
        run: () => {
          navigator.clipboard.writeText(window.location.href).then(
            () => toast.add({ type: "success", description: "Link copied" }),
            () => toast.add({ type: "error", description: "Couldn't copy the link" }),
          );
        },
      },
      {
        id: "zen-mode",
        label: "Zen mode (distraction-free reading)",
        icon: ArrowsInSimpleIcon,
        keywords: "focus fullscreen distraction free reading",
        run: () => setZen(true),
      },
      {
        id: "duplicate-note",
        label: "Duplicate this note",
        icon: CopyIcon,
        keywords: "copy clone",
        run: () => void duplicate("copy"),
      },
      ...(isTemplate
        ? []
        : [
            {
              id: "save-template",
              label: "Save this note as a template",
              icon: FilesIcon,
              keywords: "template reuse",
              run: () => void duplicate("template"),
            },
          ]),
      {
        id: "pin-note",
        label: pinned ? "Unpin this note" : "Pin this note",
        icon: pinned ? PushPinSlashIcon : PushPinIcon,
        keywords: "pin favorite star keep top",
        run: () => setPinned(!pinned),
      },
      {
        id: "trash-note",
        label: "Move this note to trash",
        icon: TrashIcon,
        keywords: "delete remove",
        destructive: true,
        run: () => setDeleteOpen(true),
      },
    ],
    [copyMarkdown, downloadMarkdown, pinned, setPinned, duplicate, isTemplate],
  );
  usePageCommands("note-detail", pageCommands);

  const paneFocused = use(PaneFocusContext);
  const switchMode = (mode: NoteViewMode) => {
    if (mode !== viewMode) changeViewMode(mode);
  };
  useShortcuts(
    paneFocused
      ? {
          "note.edit": () => {
            switchMode("edit");
            focusEditor();
          },
          "note.read": () => switchMode("read"),
          "note.source": () => switchMode("source"),
          "note.title": () => setEditingTitle(true),
          "note.copy": () => void copyMarkdown(),
          "note.back": () => void navigate({ to: "/notes", search: lastNotesSearch() }),
          "note.trash": () => setDeleteOpen(true),
        }
      : {},
  );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        target instanceof HTMLElement &&
        target.closest(".note-column [contenteditable='true'], .note-column .cm-editor")
      )
        target.blur();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const regularTags = note.tags.filter((tag) => !tag.is_difficulty);
  const project = note.project ?? null;
  const difficulty = getDifficulty(note.tags);

  useEffect(() => {
    lastLoaded.current = { name: note.name, content: note.content };
    baseUpdatedAt.current = note.updated_at;
    setName(note.name);
    setEditingTitle(false);
    setContent(note.content);
    setSaveState("saved");
    editVersion.current = 0;
    isFirstRender.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId]);

  const latestDraft = useRef({ name, content });
  latestDraft.current = { name, content };
  const failedSaves = useRef(0);
  const [failures, setFailures] = useState(0);
  const persist = async (version: number, draft: { name: string; content: string }) => {
    try {
      await saveInFlight.current?.catch(() => undefined);
      if (version !== editVersion.current) return;
      setSaveState("saving");
      const request = updateNote({ ...draft, base_updated_at: baseUpdatedAt.current });
      saveInFlight.current = request;
      try {
        baseUpdatedAt.current = new Date((await request).updated_at);
      } finally {
        if (saveInFlight.current === request) saveInFlight.current = null;
      }
      failedSaves.current = 0;
      setFailures(0);
      if (version === editVersion.current) setSaveState("saved");
    } catch (error) {
      if (version === editVersion.current) setSaveState("error");
      console.error("error:", error);
      setFailures((count) => count + 1);
      if (failedSaves.current++ === 0) {
        toast.add({
          type: "error",
          priority: "high",
          description: "Failed to save note. Retrying automatically.",
        });
      }
      throw error;
    }
  };

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const version = editVersion.current;
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      void persist(version, { name, content }).catch(() => undefined);
    }, AUTOSAVE_DELAY_MS);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, content]);

  const retrySave = () => {
    void persist(editVersion.current, latestDraft.current).catch(() => undefined);
  };
  useEffect(() => {
    if (saveState !== "error") return;
    const delay = Math.min(60_000, 3_000 * 2 ** Math.max(0, failedSaves.current - 1));
    const timer = setTimeout(retrySave, delay);
    window.addEventListener("online", retrySave);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", retrySave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveState, failures]);

  useBlocker({
    shouldBlockFn: async () => {
      if (leaveAfterDelete.current || saveState === "saved") return false;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      try {
        await persist(editVersion.current, { name, content });
        return false;
      } catch {
        return true;
      }
    },
    enableBeforeUnload: saveState !== "saved",
  });

  const toggleTag = (tag: Tag) => {
    if (note.tags.some((attached) => attached.id === tag.id)) {
      detachTag(tag.id);
    } else {
      attachTag(tag.id);
    }
  };

  const titleRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [condensed, setCondensed] = useState(false);
  const scrollRoot = useScrollRoot();
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const title = titleRef.current;
      const bar = barRef.current;
      if (!title || !bar) return;
      setCondensed(title.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    const target: HTMLElement | Window = scrollRoot ?? window;
    target.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      target.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [scrollRoot]);

  const trimmedContent = content.trim();
  const wordCount = trimmedContent ? trimmedContent.split(/\s+/).length : 0;

  const status = reviewStatusOf(note);
  const StatusIcon = REVIEW_STATUS_ICONS[status];
  const changeStatus = async (next: ReviewStatus) => {
    try {
      await setStatus(next);
      toast.add({ type: "success", description: STATUS_TOASTS[next] });
    } catch (error) {
      console.error("error:", error);
      toast.add({ type: "error", priority: "high", description: "Failed to update note" });
    }
  };

  useEffect(() => {
    flushSaveRef.current = async () => {
      if (saveState === "saved") return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      await persist(editVersion.current, { name, content });
    };
  });

  const remove = async () => {
    try {
      await flushSave();
      await deleteNote();
      forgetRecentNote(noteId);
      leaveAfterDelete.current = true;
      setDeleteOpen(false);
      navigate({ to: "/notes", search: lastNotesSearch() });
      toast.add({
        type: "success",
        title: "Note moved to trash",
        description: "Restore it from Trash anytime.",
        timeout: 8000,
        actionProps: {
          children: "Undo",
          onClick: async () => {
            try {
              await restoreNote();
              navigate({ to: "/notes/$noteId", params: { noteId: String(noteId) } });
            } catch (error) {
              console.error("error:", error);
              toast.add({
                type: "error",
                priority: "high",
                description: "Couldn't restore the note",
              });
            }
          },
        },
      });
    } catch (error) {
      console.error("error:", error);
      toast.add({ type: "error", priority: "high", description: "Failed to delete note" });
    }
  };

  return (
    <div
      className="note-page -m-4 flex min-h-[calc(100dvh-3rem)] flex-col md:min-h-dvh"
      {...displayAttributes(display)}
    >
      <div
        ref={barRef}
        data-condensed={condensed}
        data-window-drag
        className="group/bar note-bar @container sticky top-12 z-20 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 border-b border-transparent bg-background px-4 py-1.5 transition-colors duration-300 data-[condensed=true]:border-border md:top-0"
      >
        <div className="flex min-w-0 flex-1 basis-7 items-center gap-1 @min-[36rem]:basis-40">
          <SidebarTrigger className="-ml-1 hidden md:inline-flex" />
          <ShortcutTooltip id="note.back" label="All Notes">
            <Link
              to="/notes"
              search={lastNotesSearch()}
              className="flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <ArrowLeftIcon className="size-3.5" />
              <span className="sr-only lg:not-sr-only">All Notes</span>
            </Link>
          </ShortcutTooltip>
          <span data-zen-hide className="flex @max-[36rem]:hidden">
            <NewTabButton />
          </span>
          <button
            type="button"
            aria-hidden={!condensed}
            tabIndex={condensed ? 0 : -1}
            title="Back to top"
            onClick={() =>
              (scrollRoot ?? window).scrollTo({
                top: 0,
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? "auto"
                  : "smooth",
              })
            }
            className="min-w-0 translate-y-1.5 truncate rounded-sm @max-[28rem]:hidden text-left font-reading text-sm font-semibold tracking-tight opacity-0 transition-[opacity,translate] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring group-data-[condensed=true]/bar:translate-y-0 group-data-[condensed=true]/bar:opacity-100"
          >
            {noteTitleText(name).trim() || "Untitled"}
          </button>
        </div>
        <div className="note-tools ml-auto flex items-center gap-1">
          {viewMode === "read" ? null : (
            <div data-zen-hide className="flex items-center">
              <Button
                size="icon"
                className="@max-[32rem]:size-6"
                variant="ghost"
                aria-label={attaching ? "Attaching…" : "Attach"}
                title="Attach a file"
                disabled={attaching}
                onClick={() => fileInput.current?.click()}
              >
                <PaperclipIcon className="size-4" />
              </Button>
              <Button
                size="icon"
                className="@max-[32rem]:size-6"
                variant="ghost"
                aria-label="Link note"
                title="Link a note"
                onClick={() => setLinkOpen(true)}
              >
                <LinkSimpleIcon className="size-4" />
              </Button>
            </div>
          )}
          {viewMode === "source" ? null : <OutlineButton markdown={content} scope=".note-sheet" />}
          <ViewModeSwitch value={viewMode} onChange={changeViewMode} />
          <div data-zen-hide className="flex items-center gap-1">
            <input
              ref={fileInput}
              type="file"
              hidden
              accept={ATTACHMENT_ACCEPT}
              aria-label="Attach a file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void attachFile(file);
              }}
            />
            {aiEnabled && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void flushSave().then(
                    () => {
                      setDiscussionMounted(true);
                      setDiscussionOpen(true);
                    },
                    () =>
                      toast.add({
                        type: "error",
                        description: "Save this note successfully before asking AI about it.",
                      }),
                  );
                }}
              >
                <SparkleIcon aria-hidden />
                <span className="sr-only @min-[32rem]:not-sr-only">Ask AI</span>
              </Button>
            )}
            <span
              role="status"
              aria-live="polite"
              title={SAVE_STATE_LABELS[saveState]}
              className={cn(
                "flex items-center gap-1 px-1 text-xs text-muted-foreground",
                saveState === "error" && "text-destructive",
              )}
            >
              <SaveStateIcon state={saveState} />
              <span className={cn(saveState !== "error" && "sr-only @min-[64rem]:not-sr-only")}>
                {SAVE_STATE_LABELS[saveState]}
              </span>
              {saveState === "error" ? (
                <button type="button" onClick={retrySave} className="underline underline-offset-2">
                  Retry
                </button>
              ) : null}
            </span>
            <DisplayMenu display={display} onChange={changeDisplay} onReset={resetDisplay} />
            <Popover open={actionsOpen} onOpenChange={setActionsOpen}>
              <PopoverTrigger
                render={
                  <Button
                    size="icon"
                    className="@max-[32rem]:size-6"
                    variant="ghost"
                    aria-label="More note actions"
                    title="More note actions"
                  >
                    <DotsThreeIcon className="size-4.5" />
                  </Button>
                }
              />
              <PopoverContent align="end" className="w-52 gap-0 p-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => {
                    setActionsOpen(false);
                    setPinned(!pinned);
                  }}
                >
                  {pinned ? <PushPinSlashIcon /> : <PushPinIcon />}
                  {pinned ? "Unpin note" : "Pin note"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => {
                    setActionsOpen(false);
                    void duplicate("copy");
                  }}
                >
                  <CopyIcon /> Duplicate
                </Button>
                {!isTemplate && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full justify-start"
                    onClick={() => {
                      setActionsOpen(false);
                      void duplicate("template");
                    }}
                  >
                    <FilesIcon /> Save as template
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => {
                    setActionsOpen(false);
                    void copyMarkdown();
                  }}
                >
                  <MarkdownLogoIcon /> Copy as Markdown
                  <ShortcutHint id="note.copy" className="ml-auto" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => {
                    setActionsOpen(false);
                    void downloadMarkdown();
                  }}
                >
                  <DownloadSimpleIcon /> Download as Markdown
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => {
                    setActionsOpen(false);
                    void flushSave().then(
                      () => {
                        setHistoryMounted(true);
                        setHistoryOpen(true);
                      },
                      () =>
                        toast.add({
                          type: "error",
                          description: "Save this note successfully before opening its history.",
                        }),
                    );
                  }}
                >
                  <ClockCounterClockwiseIcon /> History
                </Button>
                <Separator className="my-1" />
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start text-destructive hover:text-destructive"
                  onClick={() => {
                    setActionsOpen(false);
                    setDeleteOpen(true);
                  }}
                >
                  <TrashIcon /> Move to trash
                  <ShortcutHint id="note.trash" className="ml-auto" />
                </Button>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </div>

      <header className="px-4 pt-3 md:px-8 md:pt-5">
        <div className="note-column flex flex-col gap-3">
          <div ref={titleRef} className="-mx-2 min-w-0">
            {editingTitle ? (
              <Input
                autoFocus
                value={name}
                onChange={(e) => changeName(e.target.value)}
                onBlur={() => setEditingTitle(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                }}
                aria-label="Note title"
                className="h-auto rounded-md border-0 bg-transparent px-2 py-0.5 font-reading text-[1.75rem] leading-tight font-semibold tracking-tight shadow-none focus-visible:bg-muted/40 focus-visible:ring-0 md:text-[2.125rem] dark:bg-transparent"
              />
            ) : (
              <div className="relative rounded-md px-2 py-0.5 transition-colors has-[button:hover]:bg-muted/40">
                <ShortcutTooltip id="note.title" label="Edit title" delay={700}>
                  <button
                    type="button"
                    aria-label="Edit title"
                    onClick={() => setEditingTitle(true)}
                    className="absolute inset-0 cursor-text rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                  />
                </ShortcutTooltip>
                <h1 className="font-reading text-[1.75rem] leading-tight font-semibold tracking-tight text-balance wrap-break-word md:text-[2.125rem]">
                  {name.trim() ? (
                    <NoteTitle title={name} />
                  ) : (
                    <span className="text-muted-foreground">Untitled</span>
                  )}
                </h1>
              </div>
            )}
          </div>

          <div data-zen-hide className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <DifficultySelector noteId={note.id} difficulty={difficulty} />
            <Separator orientation="vertical" className="mx-0.5 h-3.5 data-vertical:self-center" />
            <ProjectPicker
              value={project}
              onChange={(next) => setProject(next?.id ?? null)}
              onProjectClick={(proj) =>
                navigate({ to: "/notes", search: (prev) => ({ ...prev, projectId: proj.id }) })
              }
              compact
            />
            <Separator orientation="vertical" className="mx-0.5 h-3.5 data-vertical:self-center" />
            <TagPicker selectedTags={regularTags} onToggle={toggleTag} compact />
          </div>

          {status !== "active" && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <StatusIcon className="size-3.5 shrink-0" />
              {STATUS_NOTICES[status]}
            </p>
          )}

          <SyncConflictBanner noteId={note.id} mine={{ name, content }} onResolved={replaceText} />
        </div>
      </header>

      <LinkNotePanel
        open={linkOpen}
        excludeUid={note.uid}
        onOpenChange={setLinkOpen}
        onPick={(target) => {
          changeContent(
            `${contentRef.current.trimEnd()}\n\n${noteLinkMarkdown(target.title, target.uid)}\n`,
          );
          setEditorKey((key) => key + 1);
          setLinkOpen(false);
        }}
      />
      {historyMounted && (
        <Suspense fallback={null}>
          <RevisionsPanel
            noteId={noteId}
            name={name}
            content={content}
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            onRestored={replaceText}
          />
        </Suspense>
      )}
      {aiEnabled && discussionMounted && (
        <Suspense
          fallback={
            <p role="status" className="px-4 text-xs text-muted-foreground">
              Opening AI…
            </p>
          }
        >
          <DiscussionPanel
            key={noteId}
            noteId={noteId}
            title={noteTitleText(name)}
            open={discussionOpen}
            onOpenChange={setDiscussionOpen}
            beforeSend={flushSave}
          />
        </Suspense>
      )}

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogMedia>
              <TrashIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>Move this note to trash?</AlertDialogTitle>
            <AlertDialogDescription>
              It leaves review and can be restored from Trash later. You can also undo this from the
              notification.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteOpen(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={remove}>
              Move to trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex-1 px-4 pt-6 pb-20 md:px-8">
        <div className="note-column note-sheet">
          {viewMode === "edit" ? (
            <MarkdownEditor
              key={editorKey}
              markdown={content}
              noteId={noteId}
              excludeUid={note.uid}
              onChange={changeContent}
              className="rounded-none border-0 bg-transparent px-0 py-0 dark:bg-transparent"
              contentClassName="markdown-paper"
            />
          ) : viewMode === "source" ? (
            <SourceEditor value={content} onChange={changeContent} lineNumbers={lineNumbers} />
          ) : (
            <NoteContent markdown={content} className="markdown-paper" />
          )}
          {lineNumbers && viewMode !== "source" && (
            <LineNumbers key={viewMode} markdown={content} />
          )}
        </div>
        <Backlinks noteId={noteId} />
      </div>

      <div data-zen-hide className="contents">
        <NoteFooter
          note={note}
          status={status}
          onStatusChange={changeStatus}
          statusDisabled={isChangingStatus}
          wordCount={wordCount}
        />
      </div>
      <ZenExit />
    </div>
  );
}

const SAVE_STATE_LABELS: Record<SaveState, string> = {
  saved: "Saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  error: "Couldn't save. Your changes are still here.",
};

function SaveStateIcon({ state }: { state: SaveState }) {
  if (state === "saving") return <SpinnerGapIcon className="size-3.5 animate-spin" />;
  if (state === "error") return <WarningCircleIcon className="size-3.5" />;
  if (state === "unsaved") return <ClockIcon className="size-3.5" />;
  return <CheckCircleIcon className="size-3.5" />;
}
