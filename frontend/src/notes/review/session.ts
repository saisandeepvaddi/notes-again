import type { Rating } from "../new-note-form/types";
import { withoutReturn, type NoteReturn } from "./returns";

export const SESSION_GAP_MS = 30 * 60_000;
export const REPEAT_AFTER = 5;

interface SessionNote {
  id: number;
  name: string;
}

export interface Repeat<N extends SessionNote = SessionNote> {
  note: N;
  at: number;
}

export interface SessionState<N extends SessionNote = SessionNote> {
  projectId: number | null;
  reviewed: number;
  turn: number;
  tallies: Record<Rating, number>;
  returns: NoteReturn<Rating>[];
  repeats: Repeat<N>[];
  revealed: number | null;
  pastLimit: boolean;
  finished: boolean;
  touchedAt: number;
}

export const newSession = <N extends SessionNote>(
  projectId: number | null = null,
): SessionState<N> => ({
  projectId,
  reviewed: 0,
  turn: 0,
  tallies: { again: 0, hard: 0, good: 0, easy: 0 },
  returns: [],
  repeats: [],
  revealed: null,
  pastLimit: false,
  finished: false,
  touchedAt: 0,
});

export function resumeSession<N extends SessionNote>(
  state: SessionState<N>,
  projectId: number | null,
  now: number,
): SessionState<N> {
  const current =
    !state.finished && state.projectId === projectId && now - state.touchedAt < SESSION_GAP_MS;
  return current ? state : newSession(projectId);
}

export function revealNote<N extends SessionNote>(
  state: SessionState<N>,
  id: number,
  now: number,
): SessionState<N> {
  return { ...state, revealed: id, touchedAt: now };
}

const withoutRepeat = <N extends SessionNote>(repeats: Repeat<N>[], id: number) =>
  repeats.filter((repeat) => repeat.note.id !== id);

export function rateNote<N extends SessionNote>(
  state: SessionState<N>,
  note: N,
  rating: Rating,
  at: Date | undefined,
  now: number,
): SessionState<N> {
  const { id, name } = note;
  const turn = state.turn + 1;
  const returns = withoutReturn(state.returns, id);
  const repeats = withoutRepeat(state.repeats, id);
  return {
    ...state,
    reviewed: state.reviewed + 1,
    turn,
    tallies: { ...state.tallies, [rating]: state.tallies[rating] + 1 },
    returns: at ? [...returns, { id, name, rating, at }] : returns,
    repeats: rating === "again" ? [...repeats, { note, at: turn + REPEAT_AFTER }] : repeats,
    revealed: null,
    touchedAt: now,
  };
}

export function practiseNote<N extends SessionNote>(
  state: SessionState<N>,
  note: N,
  remembered: boolean,
  now: number,
): SessionState<N> {
  const turn = state.turn + 1;
  const repeats = withoutRepeat(state.repeats, note.id);
  return {
    ...state,
    turn,
    repeats: remembered ? repeats : [...repeats, { note, at: turn + REPEAT_AFTER }],
    revealed: null,
    touchedAt: now,
  };
}

export function undoRating<N extends SessionNote>(
  state: SessionState<N>,
  id: number,
  rating: Rating | undefined,
  now: number,
): SessionState<N> {
  return {
    ...state,
    reviewed: Math.max(0, state.reviewed - 1),
    tallies: rating
      ? { ...state.tallies, [rating]: Math.max(0, state.tallies[rating] - 1) }
      : state.tallies,
    returns: withoutReturn(state.returns, id),
    repeats: withoutRepeat(state.repeats, id),
    revealed: id,
    finished: false,
    touchedAt: now,
  };
}

export type NextCard<N> = { note: N; repeat: boolean } | null;

export function nextCard<N extends SessionNote>(
  due: N[],
  repeats: Repeat<N>[],
  turn: number,
): NextCard<N> {
  const waiting = repeats.find((repeat) => repeat.at <= turn) ?? (due.length ? null : repeats[0]);
  if (waiting) return { note: waiting.note, repeat: true };
  return due.length ? { note: due[0], repeat: false } : null;
}
