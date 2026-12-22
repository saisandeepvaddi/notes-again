import { useNavigate } from "@tanstack/react-router";
import { ShortcutTooltip } from "@/shortcuts/Keys";
import { useShortcuts } from "@/shortcuts/useShortcuts";
import { undoLastRating } from "../hooks/useRateReminder";
import { ReviewSkeleton } from "@/components/PageSkeletons";
import { Button } from "@/components/ui/button";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getFetcher } from "@/utils/fetchers";
import { cn } from "@/lib/utils";
import { CheckCircleIcon, SkipForwardIcon } from "@phosphor-icons/react";
import { createStore } from "@/lib/createStore";
import { useEffect, useRef, useState } from "react";
import { useNoteIntervals } from "../hooks/useNoteIntervals";
import { NoteContent } from "../NoteContent";
import { NoteTitle } from "../NoteTitle";
import { RatingButtons } from "../RatingButtons";
import { RATING_DOT_CLASSES, RATING_OPTIONS } from "../rating";
import { NoteItemSchema, type NoteItem, type Rating } from "../new-note-form/types";
import { dueNotesQuery, useDueNotes } from "../notes-list/useDueNotes";
import { reviewsLeftToday } from "./dailyLimit";
import { PracticeButtons } from "./PracticeButtons";
import { ReturnList } from "./ReturnList";
import { useDailyLimit, useReviewedToday } from "./useDailyLimit";
import {
  newSession,
  nextCard,
  practiseNote,
  rateNote,
  resumeSession,
  revealNote,
  undoRating,
  type SessionState,
} from "./session";

const sessionStore = createStore<SessionState<NoteItem>>(newSession());

function SessionProgress({
  reviewed,
  remaining,
  onEnd,
}: {
  reviewed: number;
  remaining: number;
  onEnd: () => void;
}) {
  const total = reviewed + remaining;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground tabular-nums">
        <span>
          {reviewed.toLocaleString()} of {total.toLocaleString()} reviewed
        </span>
        <div className="flex items-center gap-3">
          <span>{remaining.toLocaleString()} left</span>
          {remaining > 0 && (
            <button
              type="button"
              onClick={onEnd}
              className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              End session
            </button>
          )}
        </div>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full origin-left bg-primary transition-transform duration-300 motion-reduce:transition-none"
          style={{ transform: `scaleX(${total > 0 ? reviewed / total : 0})` }}
        />
      </div>
    </div>
  );
}

export function ReviewSession({ projectId }: { projectId: number | null }) {
  const { limit } = useDailyLimit();
  const reviewedToday = useReviewedToday(limit !== null);
  if (limit !== null && reviewedToday.isPending) return <ReviewSkeleton />;
  return (
    <SessionCards projectId={projectId} limit={limit} reviewedToday={reviewedToday.data ?? 0} />
  );
}

interface SessionCardsProps {
  projectId: number | null;
  limit: number | null;
  reviewedToday: number;
}

function SessionCards({ projectId, limit, reviewedToday }: SessionCardsProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: firstPage } = useDueNotes(projectId);
  useState(() => sessionStore.set(resumeSession(sessionStore.get(), projectId, Date.now())));
  const [allowance, setAllowance] = useState(() => reviewsLeftToday(limit, reviewedToday));
  const [queue, setQueue] = useState(firstPage.items);
  const [remaining, setRemaining] = useState(firstPage.total);
  const session = sessionStore.useValue();
  const { reviewed: reviewedCount, tallies, returns, revealed, repeats, pastLimit } = session;
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [endedEarly, setEndedEarly] = useState(false);
  const dueLeft = pastLimit ? remaining : Math.min(remaining, allowance);
  const card = nextCard(dueLeft > 0 ? queue : [], endedEarly ? [] : repeats, session.turn);
  const repeating = card?.repeat ?? false;
  const latest = useQuery({
    queryKey: ["notes", "repeat", card?.note.id],
    queryFn: () =>
      getFetcher(`/notes/${card?.note.id}`)().then((note) => NoteItemSchema.parse(note)),
    enabled: repeating,
  });
  const current = (repeating && latest.data) || card?.note;
  const pendingReminder = current?.reminders.find((reminder) => reminder.reviewed_at === null);
  const { data: intervals } = useNoteIntervals(
    current?.id ?? 0,
    Boolean(pendingReminder) && !repeating,
  );

  const hidden = Boolean(current?.content.trim()) && revealed !== current?.id;
  const heading = useRef<HTMLHeadingElement>(null);
  const cardKey = current ? `${current.id}:${session.turn}` : null;
  const shownCard = useRef(cardKey);

  useEffect(() => {
    if (shownCard.current === cardKey) return;
    shownCard.current = cardKey;
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [cardKey]);

  const finished = !current && !loadingMore && !loadFailed;
  useEffect(() => {
    if (sessionStore.get().finished !== finished) {
      sessionStore.set({ ...sessionStore.get(), finished });
    }
  }, [finished]);

  const loadMore = async () => {
    setLoadFailed(false);
    setLoadingMore(true);
    try {
      const page = await queryClient.fetchQuery({
        ...dueNotesQuery(projectId),
        staleTime: 0,
      });
      setQueue(page.items);
      setRemaining(page.total);
    } catch (error) {
      console.error("error:", error);
      setLoadFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const advance = async (rating: Rating, nextAt: Date | undefined) => {
    sessionStore.set(rateNote(sessionStore.get(), queue[0], rating, nextAt, Date.now()));
    setAllowance((count) => count - 1);
    const rest = queue.slice(1);
    const left = remaining - 1;
    setQueue(rest);
    setRemaining(left);
    if (rest.length === 0 && left > 0) await loadMore();
  };

  const practise = (remembered: boolean) => {
    if (current) {
      sessionStore.set(practiseNote(sessionStore.get(), current, remembered, Date.now()));
    }
  };

  const keepGoing = () => {
    sessionStore.set({ ...sessionStore.get(), pastLimit: true, touchedAt: Date.now() });
  };

  const reveal = () => {
    if (current) sessionStore.set(revealNote(sessionStore.get(), current.id, Date.now()));
  };

  const skip = () => {
    if (repeating || queue.length < 2) return;
    setQueue((notes) => [...notes.slice(1), notes[0]]);
  };

  const endSession = () => {
    setLoadFailed(false);
    setEndedEarly(true);
    setQueue([]);
  };

  const restore = (note: NoteItem, rating?: Rating) => {
    sessionStore.set(undoRating(sessionStore.get(), note.id, rating, Date.now()));
    setEndedEarly(false);
    setQueue((notes) => [note, ...notes.filter((n) => n.id !== note.id)]);
    setRemaining((count) => count + 1);
    setAllowance((count) => count + 1);
  };

  useShortcuts({
    "review.reveal": hidden ? reveal : undefined,
    "review.skip": skip,
    "review.undo": undoLastRating,
    "review.edit": current
      ? () => void navigate({ to: "/notes/$noteId", params: { noteId: String(current.id) } })
      : undefined,
  });

  if (loadingMore) {
    return <ReviewSkeleton />;
  }

  if (loadFailed) {
    return (
      <div
        role="alert"
        className="mx-auto flex min-h-[60dvh] w-full max-w-xl flex-col items-center justify-center gap-4 py-6 text-center sm:px-6"
      >
        <div className="flex flex-col gap-1">
          <p className="font-reading text-lg font-semibold tracking-tight">
            Couldn't load the next notes
          </p>
          <p className="text-sm text-muted-foreground">
            {remaining.toLocaleString()} still due. The {reviewedCount.toLocaleString()} you rated{" "}
            {reviewedCount === 1 ? "is" : "are"} saved.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => void loadMore()}>Try again</Button>
          <Button variant="outline" onClick={endSession}>
            End session
          </Button>
        </div>
      </div>
    );
  }

  if (!current) {
    const limitReached = !endedEarly && limit !== null && remaining > 0;
    const rated = RATING_OPTIONS.filter((option) => tallies[option.value] > 0);
    return (
      <div className="mx-auto flex min-h-[60dvh] w-full max-w-xl flex-col items-center justify-center gap-4 py-6 text-center sm:px-6 animate-in fade-in-0 zoom-in-95 duration-200 motion-reduce:animate-none">
        <CheckCircleIcon className="size-8 text-primary" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <p className="font-reading text-lg font-semibold tracking-tight">
            {limitReached
              ? "That's today's limit"
              : endedEarly
                ? "Session paused"
                : reviewedCount > 0
                  ? "Session complete"
                  : "All caught up"}
          </p>
          <p className="text-sm text-muted-foreground">
            {limitReached
              ? `You've reviewed ${limit.toLocaleString()} or more today. ${remaining.toLocaleString()} can wait until tomorrow.`
              : endedEarly
                ? `Reviewed ${reviewedCount.toLocaleString()} note${reviewedCount === 1 ? "" : "s"}. ${remaining.toLocaleString()} remain due for whenever you're ready.`
                : reviewedCount > 0
                  ? `Reviewed ${reviewedCount.toLocaleString()} note${reviewedCount === 1 ? "" : "s"} in this session.`
                  : projectId
                    ? "Nothing's due in this project right now."
                    : "Nothing's due right now. Check back later."}
          </p>
        </div>
        {limitReached && (
          <Button variant="outline" onClick={keepGoing}>
            Keep going
          </Button>
        )}
        {rated.length > 0 && (
          <dl className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs">
            {rated.map((option) => (
              <div key={option.value} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn("size-2 rounded-full", RATING_DOT_CLASSES[option.value])}
                />
                <dt className="text-muted-foreground">{option.label}</dt>
                <dd className="font-medium tabular-nums">{tallies[option.value]}</dd>
              </div>
            ))}
          </dl>
        )}
        {returns.length > 0 && <ReturnList returns={returns} />}
      </div>
    );
  }

  const reviewing = current;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-3xl flex-col gap-4 pb-2 md:justify-center">
      <SessionProgress
        reviewed={reviewedCount}
        remaining={dueLeft + repeats.length}
        onEnd={endSession}
      />
      <article
        key={cardKey}
        className="flex flex-col gap-4 rounded-lg bg-card p-5 ring-1 ring-foreground/10 sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <h2
            ref={heading}
            tabIndex={-1}
            className="font-reading text-xl font-semibold tracking-tight outline-hidden"
          >
            <NoteTitle title={current.name} />
          </h2>
          {!repeating && queue.length > 1 && dueLeft > 1 && (
            <ShortcutTooltip id="review.skip" label="Skip">
              <Button
                size="sm"
                variant="ghost"
                onClick={skip}
                className="shrink-0 text-muted-foreground"
              >
                <SkipForwardIcon /> Skip
              </Button>
            </ShortcutTooltip>
          )}
        </div>
        {hidden ? (
          <p className="text-sm text-muted-foreground">
            {repeating
              ? "You missed this one earlier. Try again, then show the note to check."
              : "Recall what you can, then show the note to check."}
          </p>
        ) : (
          <NoteContent markdown={current.content} />
        )}
      </article>
      {hidden && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-auto border-t bg-background/95 px-4 pt-4 pb-3 backdrop-blur-sm md:mt-0">
          <ShortcutTooltip id="review.reveal" label="Show note">
            <Button className="h-11 w-full" onClick={reveal}>
              Show note
            </Button>
          </ShortcutTooltip>
        </div>
      )}
      {!hidden && repeating && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 border-t bg-background/95 px-4 pt-4 pb-3 backdrop-blur-sm md:mt-0">
          <p className="text-sm font-medium">Did you remember it this time?</p>
          <PracticeButtons key={cardKey} onAnswer={practise} />
          <p className="text-xs text-muted-foreground">
            Extra practice. Its next review stays as you rated it.
          </p>
        </div>
      )}
      {!hidden && !repeating && pendingReminder && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 border-t bg-background/95 px-4 pt-4 pb-3 backdrop-blur-sm md:mt-0">
          <p className="text-sm font-medium">How well did you remember this?</p>
          <RatingButtons
            key={pendingReminder.id}
            reminderId={pendingReminder.id}
            intervals={intervals}
            onRated={advance}
            onUndone={(rating) => restore(reviewing, rating)}
            shortcuts
          />
          <p className="text-xs text-muted-foreground">
            Rates your recall, not the note's Easy/Medium/Hard label. Again also brings it back
            later in this session.
            <span className="[@media(pointer:coarse)]:hidden"> Press ? for shortcuts.</span>
          </p>
        </div>
      )}
    </div>
  );
}
