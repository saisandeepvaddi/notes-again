import { NotePageSchema, type NoteItem, type NotePage } from "@web/notes/new-note-form/types";
import { reviewsLeftToday } from "@web/notes/review/dailyLimit";
import {
  newSession,
  nextCard,
  practiseNote,
  rateNote,
  undoRating,
  type SessionState,
} from "@web/notes/review/session";
import { statsPath, StatsSchema } from "@web/stats/core";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/api/client";
import { DUE_PAGE_SIZE, duePath, useNoteIntervals } from "@/api/notes";
import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { NoteBody, openLink } from "@/components/note-body";
import { NoteMeta } from "@/components/note-meta";
import { RatingBar } from "@/components/rating-bar";
import { ErrorState, InlineError, LoadingState } from "@/components/screen-state";
import { UndoBar } from "@/components/undo-bar";
import { readDailyLimit } from "@/hooks/use-daily-limit";
import { useReviewActions } from "@/hooks/use-review-actions";
import { useTheme } from "@/hooks/use-theme";
import { fonts, space } from "@/theme";
import { NoteTitle } from "@/components/note-title";

function ReviewHeader({ left, reviewed }: { left: number | null; reviewed: number }) {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const progress = left === null || left + reviewed === 0 ? 0 : reviewed / (left + reviewed);

  return (
    <View style={{ paddingTop: insets.top, backgroundColor: colors.background }}>
      <View
        style={{ flexDirection: "row", alignItems: "center", height: 52, paddingHorizontal: 8 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="End review"
          onPress={() => router.back()}
          hitSlop={8}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon ios="xmark" android="close" color={colors.foreground} />
        </Pressable>
        <AppText
          style={{ flex: 1, textAlign: "center", fontFamily: fonts.sansSemibold, fontSize: 17 }}
        >
          Review
        </AppText>
        <View style={{ width: 72, alignItems: "flex-end", paddingRight: 8 }}>
          {left !== null ? (
            <AppText variant="label" tone="muted" style={{ fontVariant: ["tabular-nums"] }}>
              {left.toLocaleString()} left
            </AppText>
          ) : null}
        </View>
      </View>
      <View style={{ height: 3, backgroundColor: colors.secondary }}>
        <View
          style={{
            height: 3,
            width: `${Math.round(progress * 100)}%`,
            backgroundColor: colors.primary,
          }}
        />
      </View>
    </View>
  );
}

interface SessionDoneProps {
  reviewed: number;
  waiting: number;
  onKeepGoing: () => void;
}

function SessionDone({ reviewed, waiting, onKeepGoing }: SessionDoneProps) {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 10 }}>
      <Icon ios="checkmark.circle.fill" android="check_circle" size={44} color={colors.primary} />
      <AppText variant="title" style={{ textAlign: "center" }}>
        {waiting > 0 ? "That’s today’s limit" : reviewed > 0 ? "Session complete" : "All caught up"}
      </AppText>
      <AppText tone="muted" style={{ textAlign: "center" }}>
        {waiting > 0
          ? `${waiting.toLocaleString()} more can wait until tomorrow.`
          : reviewed > 0
            ? `Reviewed ${reviewed.toLocaleString()} ${reviewed === 1 ? "note" : "notes"}. Nothing else is due right now.`
            : "Nothing’s due right now. Check back later."}
      </AppText>
      <Button style={{ marginTop: 12, alignSelf: "stretch" }} onPress={() => router.back()}>
        Done
      </Button>
      {waiting > 0 ? (
        <Button variant="secondary" style={{ alignSelf: "stretch" }} onPress={onKeepGoing}>
          Keep going
        </Button>
      ) : null}
    </View>
  );
}

interface SessionStart {
  page: NotePage;
  allowance: number;
}

async function startSession(projectId: number | null): Promise<SessionStart> {
  const [page, limit] = await Promise.all([
    api(NotePageSchema, duePath(DUE_PAGE_SIZE, projectId)),
    readDailyLimit(),
  ]);
  if (limit === null) return { page, allowance: Infinity };
  const stats = await api(StatsSchema, statsPath()).catch(() => null);
  return { page, allowance: reviewsLeftToday(limit, stats?.reviewed_today ?? 0) };
}

function Session({ start, projectId }: { start: SessionStart; projectId: number | null }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState(start.page.items);
  const [remaining, setRemaining] = useState(start.page.total);
  const [allowance, setAllowance] = useState(start.allowance);
  const [session, setSession] = useState<SessionState<NoteItem>>(() => newSession(projectId));
  const { reviewed, repeats, revealed } = session;
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const actions = useReviewActions();
  const dueLeft = Math.min(remaining, allowance);
  const card = nextCard(dueLeft > 0 ? queue : [], repeats, session.turn);
  const current = card?.note;
  const repeating = card?.repeat ?? false;
  const hidden = Boolean(current?.content.trim()) && revealed !== current?.id;
  const intervals = useNoteIntervals(repeating ? undefined : current);

  const loadMore = async () => {
    setLoadingMore(true);
    setLoadError(null);
    try {
      const page = await api(NotePageSchema, duePath(DUE_PAGE_SIZE, projectId));
      setQueue(page.items);
      setRemaining(page.total);
    } catch (failure) {
      setLoadError(failure instanceof Error ? failure.message : "Couldn't load more notes");
    } finally {
      setLoadingMore(false);
    }
  };

  const rate = async (rating: Parameters<typeof actions.rate>[1]) => {
    if (!current) return;
    if (!(await actions.rate(current, rating))) return;
    const rest = queue.slice(1);
    const left = remaining - 1;
    setSession((state) => rateNote(state, current, rating, undefined, Date.now()));
    setAllowance((count) => count - 1);
    setQueue(rest);
    setRemaining(left);
    if (rest.length === 0 && left > 0) {
      await loadMore();
    } else if (
      left <= 0 &&
      rating !== "again" &&
      repeats.length === 0 &&
      process.env.EXPO_OS !== "web"
    ) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  };

  const practise = (remembered: boolean) => {
    if (!current) return;
    actions.dismiss();
    setSession((state) => practiseNote(state, current, remembered, Date.now()));
  };

  const undo = async () => {
    const restored = await actions.undo();
    if (!restored) return;
    setSession((state) => undoRating(state, restored.id, undefined, Date.now()));
    setAllowance((count) => count + 1);
    setQueue((notes) => [restored, ...notes.filter((note) => note.id !== restored.id)]);
    setRemaining((count) => count + 1);
  };

  const footer = (
    <>
      {actions.last ? (
        <UndoBar
          message={actions.last.message}
          onUndo={() => void undo()}
          onTimeout={actions.dismiss}
          disabled={actions.pending}
        />
      ) : null}
      {actions.error ? <InlineError message={actions.error} /> : null}
    </>
  );

  let body;
  if (loadingMore) {
    body = <LoadingState label="Loading the next batch…" />;
  } else if (loadError) {
    body = <ErrorState error={new Error(loadError)} onRetry={() => void loadMore()} />;
  } else if (!current) {
    body = (
      <SessionDone
        reviewed={reviewed}
        waiting={remaining}
        onKeepGoing={() => setAllowance(Infinity)}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ReviewHeader left={current ? dueLeft + repeats.length : 0} reviewed={reviewed} />
      {body ??
        (current ? (
          <ScrollView
            key={`${current.id}:${session.turn}`}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: space.gutter, paddingBottom: 24, gap: 14 }}
          >
            <AppText variant="title" reading selectable>
              <NoteTitle title={current.name} onOpenLink={openLink} />
            </AppText>
            <NoteMeta note={current} />
            {hidden ? (
              <AppText tone="muted">
                {repeating
                  ? "You missed this one earlier. Try again, then show the note to check."
                  : "Recall what you can, then show the note to check."}
              </AppText>
            ) : (
              <NoteBody markdown={current.content} />
            )}
          </ScrollView>
        ) : null)}
      <View
        style={{
          gap: 10,
          paddingHorizontal: space.gutter,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 12),
          backgroundColor: current && !body ? colors.shelf : colors.background,
          borderTopWidth: current && !body ? 1 : 0,
          borderTopColor: colors.border,
        }}
      >
        {footer}
        {current && !body && hidden ? (
          <Button onPress={() => setSession((state) => ({ ...state, revealed: current.id }))}>
            Show note
          </Button>
        ) : null}
        {current && !body && !hidden && repeating ? (
          <>
            <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
              Extra practice. Its next review stays as you rated it.
            </AppText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button variant="secondary" style={{ flex: 1 }} onPress={() => practise(false)}>
                Not yet
              </Button>
              <Button style={{ flex: 1 }} onPress={() => practise(true)}>
                Got it
              </Button>
            </View>
          </>
        ) : null}
        {current && !body && !hidden && !repeating ? (
          <>
            <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
              How well did you remember this?
            </AppText>
            <RatingBar
              onRate={(rating) => void rate(rating)}
              disabled={actions.pending}
              intervals={intervals.data}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

export function ReviewScreen({ projectId }: { projectId: number | null }) {
  const { colors } = useTheme();
  const [start, setStart] = useState<SessionStart | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    startSession(projectId)
      .then((next) => !cancelled && setStart(next))
      .catch((failure: unknown) => !cancelled && setError(failure));
    return () => {
      cancelled = true;
    };
  }, [attempt, projectId]);

  const retry = () => {
    setError(null);
    setAttempt((count) => count + 1);
  };

  if (!start) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <ReviewHeader left={null} reviewed={0} />
        {error ? <ErrorState error={error} onRetry={retry} /> : <LoadingState />}
      </View>
    );
  }

  return <Session start={start} projectId={projectId} />;
}
