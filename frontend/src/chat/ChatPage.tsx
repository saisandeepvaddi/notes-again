import { useCallback, useEffect, useRef, useState } from "react";
import { ClockCounterClockwiseIcon, GearIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { chatAnswerAsNote } from "@/discussion/citations";
import { ChatComposer, ChatThread } from "@/discussion/ChatView";
import type { ChatScope, DiscussionBody, Turn } from "@/discussion/core";
import { DiscussionSettings } from "@/discussion/DiscussionSettings";
import { useDiscussion } from "@/discussion/useDiscussion";
import { providerLabel, useAiConfig } from "@/discussion/aiConfig";
import { fetchThread, useDeleteThread, useSaveThread, useThreads } from "@/discussion/aiThreads";
import { useProjects } from "@/notes/hooks/useProjects";
import { useTags } from "@/notes/hooks/useTags";
import { useCreateNewNote } from "@/notes/new-note-form/useCreateNewNote";
import { getHeaders, getURL } from "@/utils/fetchers";

type ScopeChoice = "library" | "project" | "tag";

export function ChatPage() {
  const ai = useAiConfig();
  const projects = useProjects();
  const tags = useTags();
  const [choice, setChoice] = useState<ScopeChoice>("library");
  const [groupId, setGroupId] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const createNote = useCreateNewNote();
  const [mode, setMode] = useState<"passages" | "agent">("agent");
  const scope: ChatScope | undefined =
    mode === "agent" || choice === "library"
      ? { kind: "library" }
      : groupId === null
        ? undefined
        : { kind: choice, id: groupId };
  const scopeLabel =
    choice === "library"
      ? "Whole library"
      : choice === "project"
        ? `Project: ${projects.data?.find((item) => item.id === groupId)?.name ?? ""}`
        : `Tag: ${tags.data?.find((item) => item.id === groupId)?.name ?? ""}`;
  const transport = useCallback(
    async (body: DiscussionBody, signal: AbortSignal) =>
      fetch(`${getURL()}${mode === "agent" ? "/ai/agent" : "/chat"}`, {
        method: "POST",
        headers: await getHeaders(),
        body: JSON.stringify(body),
        signal: AbortSignal.any([signal, AbortSignal.timeout(mode === "agent" ? 170_000 : 95_000)]),
        credentials: "same-origin",
      }),
    [mode],
  );
  const chat = useDiscussion(transport, undefined, scope, {
    provider: ai.data?.provider ?? "",
    model: ai.data?.model ?? "",
  });
  const threads = useThreads();
  const saveThread = useSaveThread();
  const deleteThread = useDeleteThread();
  const [threadId, setThreadId] = useState<number | null>(null);
  const savedTurns = useRef<Turn[]>([]);
  useEffect(() => {
    if (chat.running || !chat.turns.length || !scope) return;
    if (chat.turns === savedTurns.current) return;
    savedTurns.current = chat.turns;
    saveThread.mutate(
      { id: threadId, scope, turns: chat.turns },
      { onSuccess: (id) => setThreadId(id) },
    );
  }, [chat.running, chat.turns]);
  const openThread = async (id: number) => {
    try {
      const thread = await fetchThread(id);
      const kind = thread.scope?.kind;
      const target = thread.scope as { id?: number } | null;
      if (kind === "project" || kind === "tag") setMode("passages");
      setChoice(kind === "project" || kind === "tag" ? kind : "library");
      setGroupId(kind === "project" || kind === "tag" ? (target?.id ?? null) : null);
      savedTurns.current = thread.turns;
      chat.load(thread.turns);
      setThreadId(id);
    } catch {
      toast.add({ type: "error", description: "Could not open that conversation." });
    }
  };
  const startNew = () => {
    chat.clear();
    savedTurns.current = [];
    setThreadId(null);
  };
  const groups =
    choice === "project"
      ? (projects.data ?? [])
      : choice === "tag"
        ? (tags.data ?? []).filter((tag) => !tag.is_difficulty)
        : [];

  const save = async (turn: Turn) => {
    try {
      await createNote.mutateAsync(chatAnswerAsNote(turn, scopeLabel));
      toast.add({ type: "success", description: "Answer saved as a Note only" });
    } catch {
      toast.add({
        type: "error",
        description: "Could not save the answer. It is still on this page.",
      });
    }
  };

  const selectClass =
    "h-7 rounded-md border border-input bg-input/20 px-2 text-xs dark:bg-input/30";
  const configured = !!ai.data?.configured;
  return (
    <div className="flex h-[calc(100svh-8.5rem)] min-h-96 flex-col rounded-lg border">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Mode
          <select
            className={selectClass}
            value={mode}
            disabled={chat.running}
            onChange={(event) => setMode(event.target.value as "passages" | "agent")}
          >
            <option value="agent">Search and suggest edits</option>
            <option value="passages">Answer from passages</option>
          </select>
        </label>
        {mode === "passages" && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Ask about
            <select
              className={selectClass}
              value={choice}
              disabled={chat.running}
              onChange={(event) => {
                setChoice(event.target.value as ScopeChoice);
                setGroupId(null);
              }}
            >
              <option value="library">Whole library</option>
              <option value="project">A project</option>
              <option value="tag">A tag</option>
            </select>
          </label>
        )}
        {mode === "passages" && choice !== "library" && (
          <select
            aria-label={choice === "project" ? "Project" : "Tag"}
            className={selectClass}
            value={groupId ?? ""}
            disabled={chat.running}
            onChange={(event) => setGroupId(event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">Choose…</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Popover>
            <PopoverTrigger
              render={
                <Button variant="ghost" size="xs" disabled={chat.running}>
                  <ClockCounterClockwiseIcon /> History
                  {(threads.data?.length ?? 0) > 0 ? ` · ${threads.data?.length}` : ""}
                </Button>
              }
            />
            <PopoverContent align="end" className="w-80 gap-1 p-1">
              {(threads.data?.length ?? 0) === 0 && (
                <p className="p-2 text-xs text-muted-foreground">No earlier chats yet.</p>
              )}
              {threads.data?.map((thread) => (
                <div key={thread.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void openThread(thread.id)}
                    aria-current={thread.id === threadId}
                    className="min-w-0 flex-1 truncate rounded px-2 py-1.5 text-left text-xs hover:bg-muted aria-[current=true]:bg-muted"
                  >
                    {thread.title}
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Delete chat: ${thread.title}`}
                    onClick={() => {
                      if (thread.id === threadId) startNew();
                      deleteThread.mutate(thread.id);
                    }}
                  >
                    <TrashIcon />
                  </Button>
                </div>
              ))}
            </PopoverContent>
          </Popover>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setSettingsOpen((value) => !value)}
            disabled={chat.running}
          >
            <GearIcon /> {settingsOpen ? "Hide settings" : "Settings"}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={startNew}
            disabled={chat.running || !chat.turns.length}
          >
            <PlusIcon /> New chat
          </Button>
        </div>
      </div>
      {settingsOpen || !configured ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <DiscussionSettings />
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <ChatThread
            turns={chat.turns}
            citations={mode === "passages"}
            onSave={(turn) => void save(turn)}
            saveDisabled={chat.running || createNote.isPending}
            empty={
              <div className="flex flex-col items-center gap-1 py-12 text-center">
                <p className="text-sm font-medium">Ask about what you have written</p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  {mode === "agent"
                    ? `${providerLabel(ai.data)} can search and read your notes on its own and propose edits, new notes or tags. Nothing changes until you press Apply.`
                    : `A few relevant passages go to ${providerLabel(ai.data)}, never the whole library. Answers cite their passages; check them against your notes.`}
                </p>
              </div>
            }
          />
        </div>
      )}
      {chat.error && (
        <Alert variant="destructive" className="mx-4 mb-2 w-auto">
          <AlertDescription>{chat.error}</AlertDescription>
        </Alert>
      )}
      {configured && !settingsOpen && (
        <ChatComposer
          value={chat.question}
          onChange={chat.setQuestion}
          onSend={() => void chat.send()}
          onStop={chat.stop}
          running={chat.running}
          canSend={!!scope}
          placeholder={scope ? "What do my notes say about…?" : "Choose a project or tag first"}
        />
      )}
    </div>
  );
}
