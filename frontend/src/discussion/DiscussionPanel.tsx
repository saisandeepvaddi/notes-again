import { useCallback, useEffect, useState } from "react";
import { SparkleIcon } from "@phosphor-icons/react";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { getHeaders, getURL } from "@/utils/fetchers";
import { useCreateNewNote } from "@/notes/new-note-form/useCreateNewNote";
import { answerAsNote, ACTIONS, type Turn, type DiscussionBody } from "./core";
import { ChatComposer, ChatThread } from "./ChatView";
import { ProposalCard } from "./ProposalCard";
import { ProposalSchema, type Proposal } from "./core";
import { postFetcher } from "@/utils/fetchers";
import { DiscussionSettings } from "./DiscussionSettings";
import { useDiscussion } from "./useDiscussion";
import { providerLabel, useAiConfig } from "./aiConfig";

interface Props {
  noteId: number;
  title: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  beforeSend(): Promise<unknown>;
}

export function DiscussionPanel({ noteId, title, open, onOpenChange, beforeSend }: Props) {
  const ai = useAiConfig();
  const transport = useCallback(
    async (body: DiscussionBody, signal: AbortSignal) =>
      fetch(`${getURL()}/ai/agent`, {
        method: "POST",
        headers: await getHeaders(),
        body: JSON.stringify({ ...body, note_id: noteId }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(170_000)]),
        credentials: "same-origin",
      }),
    [noteId],
  );
  const chat = useDiscussion(transport, beforeSend, undefined, {
    provider: ai.data?.provider ?? "",
    model: ai.data?.model ?? "",
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saving, setSaving] = useState<Turn | null>(null);
  const [questions, setQuestions] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; proposal: Proposal }
  >({ status: "idle" });
  const makeQuestions = async () => {
    setQuestions({ status: "loading" });
    try {
      await beforeSend();
      const result = await postFetcher(`/notes/${noteId}/questions`)(
        JSON.stringify({ stored: true, question: "questions" }),
      );
      const proposal = ProposalSchema.parse((result as { proposal: unknown }).proposal);
      setQuestions({ status: "ready", proposal });
    } catch (failure) {
      setQuestions({
        status: "error",
        message: failure instanceof Error ? failure.message : "Could not write questions.",
      });
    }
  };
  const createNote = useCreateNewNote();
  useEffect(() => {
    if (!open) chat.stop();
  }, [open, chat.stop]);

  const saveAnswer = async () => {
    if (!saving || createNote.isPending) return;
    try {
      await createNote.mutateAsync(answerAsNote(saving, saving.context?.title || title));
      setSaving(null);
      toast.add({ type: "success", description: "Answer saved as a Note only" });
    } catch {
      toast.add({
        type: "error",
        description: "Could not save the answer. It is still in this discussion.",
      });
    }
  };

  const configured = !!ai.data?.configured;
  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
          <SheetHeader className="shrink-0 border-b pr-12">
            <SheetTitle className="flex items-center gap-1.5">
              <SparkleIcon aria-hidden /> Ask AI
            </SheetTitle>
            <SheetDescription className="truncate">{title || "Untitled note"}</SheetDescription>
          </SheetHeader>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-1.5 text-xs text-muted-foreground">
            <span className="min-w-0">
              {providerLabel(ai.data)} gets this note and chat, and can read your other notes.
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setSettingsOpen((value) => !value)}
                disabled={chat.running}
              >
                {settingsOpen ? "Hide settings" : "Settings"}
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => void makeQuestions()}
                disabled={chat.running || questions.status === "loading" || !configured}
              >
                {questions.status === "loading" ? "Writing questions…" : "Review questions"}
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={chat.clear}
                disabled={chat.running || !chat.turns.length}
              >
                New chat
              </Button>
            </div>
          </div>
          {questions.status === "ready" && (
            <div className="max-h-[45%] shrink-0 overflow-y-auto border-b p-3">
              <ProposalCard key={questions.proposal.id} proposal={questions.proposal} />
            </div>
          )}
          {questions.status === "error" && (
            <p role="alert" className="shrink-0 border-b px-4 py-2 text-xs text-destructive">
              {questions.message}
            </p>
          )}
          {settingsOpen || !configured ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <DiscussionSettings />
            </div>
          ) : (
            <div className="min-h-0 flex-1">
              <ChatThread
                turns={chat.turns}
                onSave={setSaving}
                saveDisabled={chat.running}
                source={{ noteId, title, onNavigate: () => onOpenChange(false) }}
                empty={
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Ask anything about this note. Answers may be wrong; check them against the note.
                  </p>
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
              canSend
              placeholder="Ask about this note…"
              suggestions={ACTIONS}
            />
          )}
        </SheetContent>
      </Sheet>
      <AlertDialog
        open={!!saving}
        onOpenChange={(value) => {
          if (!value && !createNote.isPending) setSaving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save this answer as a new note?</AlertDialogTitle>
            <AlertDialogDescription>
              Creates a separate Note only with the question, answer and source identifier. Your
              original note and review schedule are unchanged.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={createNote.isPending} onClick={() => setSaving(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={createNote.isPending}
              onClick={(event) => {
                event.preventDefault();
                void saveAnswer();
              }}
            >
              {createNote.isPending ? "Saving…" : "Create note"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
