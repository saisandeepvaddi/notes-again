import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpIcon, CheckIcon, CopyIcon, NotePencilIcon, StopIcon } from "@phosphor-icons/react";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Message, MessageContent, MessageFooter } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { answerHtml } from "./answerHtml";
import { ProposalCard } from "./ProposalCard";
import { checkCitations } from "./citations";
import type { Turn } from "./core";

interface ThreadProps {
  turns: Turn[];
  empty?: ReactNode;
  citations?: boolean;
  onSave?: (turn: Turn) => void;
  saveDisabled?: boolean;
  source?: { noteId: number; title: string; onNavigate?: () => void };
}

function AnswerText({ turn, citations }: { turn: Turn; citations: boolean }) {
  const check = useMemo(
    () => (citations ? checkCitations(turn.answer, turn.sources ?? []) : null),
    [citations, turn.answer, turn.sources],
  );
  return (
    <>
      <div
        className="markdown-content min-w-0 text-sm leading-relaxed wrap-break-word"
        dangerouslySetInnerHTML={{ __html: answerHtml(check ? check.text : turn.answer) }}
      />
      {check && turn.status !== "streaming" && check.unverified.length > 0 && (
        <p role="status" className="text-xs text-destructive">
          {check.unverified.map((n) => `[${n}]`).join(", ")} did not match any passage that was
          sent, so treat {check.unverified.length === 1 ? "that citation" : "those citations"} as
          unverified.
        </p>
      )}
    </>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label="Copy answer"
      onClick={() => {
        void navigator.clipboard
          .writeText(text)
          .then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          })
          .catch(() => toast.add({ type: "error", description: "Could not copy." }));
      }}
    >
      {done ? <CheckIcon /> : <CopyIcon />}
    </Button>
  );
}

function Sources({ turn, source }: { turn: Turn; source: ThreadProps["source"] }) {
  const passages = turn.sources ?? [];
  if (!passages.length && !source && !turn.context) return null;
  return (
    <div className="flex flex-col gap-2 text-xs">
      <div className="flex flex-wrap gap-1.5">
        {source && (
          <Link
            to="/notes/$noteId"
            params={{ noteId: String(source.noteId) }}
            onClick={source.onNavigate}
            className="max-w-full truncate rounded-full border px-2 py-0.5 hover:bg-muted"
          >
            [1] {turn.context?.title || source.title || "Untitled note"}
          </Link>
        )}
        {passages.map((passage) => (
          <Link
            key={passage.n}
            to="/notes/$noteId"
            params={{ noteId: String(passage.note_id) }}
            title={passage.text}
            className="max-w-full truncate rounded-full border px-2 py-0.5 hover:bg-muted"
          >
            [{passage.n}] {passage.title || "Untitled"}
          </Link>
        ))}
      </div>
      <details className="text-muted-foreground">
        <summary className="w-fit cursor-pointer">What was sent</summary>
        {turn.context && (
          <pre className="mt-2 max-h-52 overflow-auto font-sans whitespace-pre-wrap wrap-break-word">
            {turn.context.content}
            {turn.context.truncated ? "\n\n(note truncated)" : ""}
          </pre>
        )}
        {passages.length > 0 && (
          <ol className="mt-2 flex flex-col gap-2">
            {passages.map((passage) => (
              <li key={passage.n}>
                <span className="font-medium text-foreground">
                  [{passage.n}] {passage.title || "Untitled"}
                </span>
                <p className="line-clamp-4 whitespace-pre-wrap">{passage.text}</p>
              </li>
            ))}
          </ol>
        )}
      </details>
    </div>
  );
}

export function ChatThread({
  turns,
  empty,
  citations = false,
  onSave,
  saveDisabled,
  source,
}: ThreadProps) {
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent
            className="mx-auto w-full max-w-3xl px-4 py-4"
            aria-label="Conversation"
          >
            {turns.length === 0 && empty}
            {turns.map((turn) => (
              <div key={turn.id} className="flex flex-col gap-4">
                <MessageScrollerItem messageId={`${turn.id}-q`} scrollAnchor>
                  <Message align="end">
                    <MessageContent>
                      <Bubble align="end" variant="muted">
                        <BubbleContent className="text-sm whitespace-pre-wrap">
                          {turn.question}
                        </BubbleContent>
                      </Bubble>
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
                <MessageScrollerItem messageId={`${turn.id}-a`}>
                  <Message>
                    <MessageContent className="gap-3">
                      {turn.steps?.length ? (
                        <ul
                          className="flex flex-col gap-0.5 text-xs text-muted-foreground"
                          aria-label="What the assistant did"
                        >
                          {turn.steps.map((step, index) => (
                            <li key={index}>• {step}</li>
                          ))}
                        </ul>
                      ) : null}
                      {turn.answer ? (
                        <AnswerText turn={turn} citations={citations} />
                      ) : (
                        <p
                          role="status"
                          className="flex items-center gap-2 text-sm text-muted-foreground"
                        >
                          {turn.status === "streaming" ? (
                            <>
                              <Spinner /> Thinking…
                            </>
                          ) : (
                            "No answer text received."
                          )}
                        </p>
                      )}
                      {turn.proposals?.map((proposal) => (
                        <ProposalCard key={proposal.id} proposal={proposal} />
                      ))}
                      {turn.notice && (
                        <p className="text-xs text-muted-foreground">{turn.notice}</p>
                      )}
                      <Sources turn={turn} source={source} />
                      <MessageFooter className="items-center gap-1 px-0 text-xs text-muted-foreground">
                        {turn.answer && turn.status !== "streaming" && (
                          <>
                            <CopyButton text={turn.answer} />
                            {onSave && (
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                aria-label="Save answer as note"
                                title="Save answer as note"
                                disabled={saveDisabled}
                                onClick={() => onSave(turn)}
                              >
                                <NotePencilIcon />
                              </Button>
                            )}
                          </>
                        )}
                        <span className="truncate">
                          {[
                            turn.model,
                            turn.status === "stopped" && "stopped",
                            turn.status === "error" && "interrupted",
                            turn.usage &&
                              `${turn.usage.input ?? "—"} in · ${turn.usage.output ?? "—"} out`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </MessageFooter>
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              </div>
            ))}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  running: boolean;
  canSend: boolean;
  placeholder: string;
  hint?: string;
  suggestions?: readonly { label: string; question: string }[];
}

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  running,
  canSend,
  placeholder,
  hint,
  suggestions,
}: ComposerProps) {
  return (
    <form
      className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend && !running) onSend();
      }}
    >
      {suggestions && suggestions.length > 0 && !value && (
        <div className="flex flex-wrap gap-1.5" aria-label="Suggested questions">
          {suggestions.map((item) => (
            <Button
              key={item.label}
              type="button"
              size="xs"
              variant="outline"
              className="rounded-full"
              disabled={running}
              onClick={() => onChange(item.question)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      )}
      <InputGroup>
        <InputGroupTextarea
          aria-label="Your question"
          value={value}
          maxLength={2_000}
          rows={1}
          placeholder={placeholder}
          disabled={running}
          className="max-h-48 min-h-10 [field-sizing:content]"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (canSend && !running) onSend();
            }
          }}
        />
        <InputGroupAddon align="block-end">
          <span className="truncate text-xs text-muted-foreground">
            {hint ?? "Enter to send · Shift+Enter for a new line"}
          </span>
          {running ? (
            <InputGroupButton
              aria-label="Stop"
              variant="outline"
              size="icon-xs"
              className="ml-auto rounded-full"
              onClick={onStop}
            >
              <StopIcon weight="fill" />
            </InputGroupButton>
          ) : (
            <InputGroupButton
              type="submit"
              aria-label="Send"
              variant="default"
              size="icon-xs"
              className="ml-auto rounded-full"
              disabled={!canSend || !value.trim()}
            >
              <ArrowUpIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
