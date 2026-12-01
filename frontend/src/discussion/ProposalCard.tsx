import { CheckIcon, XIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { lineDiff } from "@/revisions/lineDiff";
import { deleteFetcher, postFetcher } from "@/utils/fetchers";
import type { Proposal } from "./core";

type State = "idle" | "applied" | "dismissed";

const KIND_LABEL = { edit: "Suggested edit", note: "Suggested new note", tags: "Suggested tags" };

function Diff({ before, after }: { before: string; after: string }) {
  const lines = useMemo(() => lineDiff(before, after), [before, after]);
  return (
    <pre className="max-h-64 overflow-auto rounded-md border bg-background p-2 font-mono text-xs leading-relaxed whitespace-pre-wrap">
      {lines.map((line, index) => (
        <div
          key={index}
          className={cn(
            line.kind === "added" && "bg-primary/10 text-foreground",
            line.kind === "removed" && "bg-destructive/10 text-muted-foreground line-through",
            line.kind === "same" && "text-muted-foreground",
          )}
        >
          {line.kind === "added" ? "+ " : line.kind === "removed" ? "- " : "  "}
          {line.text}
        </div>
      ))}
    </pre>
  );
}

export function ProposalCard({ proposal }: { proposal: Proposal }) {
  const client = useQueryClient();
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);
  const apply = useMutation({
    mutationFn: () => postFetcher(`/ai/proposals/${proposal.id}/apply`)(),
    onSuccess: () => {
      setState("applied");
      for (const key of ["notes", "due-notes"]) void client.invalidateQueries({ queryKey: [key] });
      toast.add({ type: "success", description: "Suggestion applied" });
    },
    onError: (failure) =>
      setError(failure instanceof Error ? failure.message : "Could not apply the suggestion."),
  });
  const dismiss = useMutation({
    mutationFn: () => deleteFetcher(`/ai/proposals/${proposal.id}`)(),
    onSettled: () => setState("dismissed"),
  });
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {KIND_LABEL[proposal.kind]}: {proposal.title}
        </span>
        {proposal.note_id !== undefined && (
          <Link
            to="/notes/$noteId"
            params={{ noteId: String(proposal.note_id) }}
            className="text-muted-foreground underline underline-offset-2"
          >
            Open note
          </Link>
        )}
      </div>
      {proposal.summary && <p className="text-muted-foreground">{proposal.summary}</p>}
      {proposal.kind === "edit" && (
        <Diff before={proposal.before ?? ""} after={proposal.after ?? ""} />
      )}
      {proposal.kind === "note" && (
        <>
          <pre className="max-h-48 overflow-auto rounded-md border bg-background p-2 whitespace-pre-wrap">
            {proposal.after}
          </pre>
          <p className="text-muted-foreground">
            Saved as a Note only{proposal.project ? ` in ${proposal.project}` : ""}
            {proposal.tags?.length ? `, tagged ${proposal.tags.join(", ")}` : ""}.
          </p>
        </>
      )}
      {proposal.kind === "tags" && (
        <p>
          {proposal.add?.length ? `Add: ${proposal.add.join(", ")}. ` : ""}
          {proposal.remove?.length ? `Remove: ${proposal.remove.join(", ")}.` : ""}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {state === "idle" ? (
        <div className="flex gap-2">
          <Button size="xs" onClick={() => apply.mutate()} disabled={apply.isPending}>
            <CheckIcon /> Apply
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => dismiss.mutate()}
            disabled={apply.isPending}
          >
            <XIcon /> Dismiss
          </Button>
        </div>
      ) : (
        <p role="status" className="text-muted-foreground">
          {state === "applied" ? "Applied." : "Dismissed."}
        </p>
      )}
    </div>
  );
}
