import type { Rating } from "../new-note-form/types";
import { withoutReturn, type NoteReturn } from "./returns";

export const SESSION_GAP_MS = 30 * 60_000;

export interface SessionState {
  reviewed: number;
  tallies: Record<Rating, number>;
  returns: NoteReturn<Rating>[];
  revealed: number | null;
  touchedAt: number;
}

export const NEW_SESSION: SessionState = {
  reviewed: 0,
  tallies: { again: 0, hard: 0, good: 0, easy: 0 },
  returns: [],
  revealed: null,
  touchedAt: 0,
};

export function resumeSession(state: SessionState, now: number): SessionState {
  return now - state.touchedAt < SESSION_GAP_MS ? state : NEW_SESSION;
}

export function revealNote(state: SessionState, id: number, now: number): SessionState {
  return { ...state, revealed: id, touchedAt: now };
}

export function rateNote(
  state: SessionState,
  note: { id: number; name: string },
  rating: Rating,
  at: Date | undefined,
  now: number,
): SessionState {
  const returns = withoutReturn(state.returns, note.id);
  return {
    reviewed: state.reviewed + 1,
    tallies: { ...state.tallies, [rating]: state.tallies[rating] + 1 },
    returns: at ? [...returns, { ...note, rating, at }] : returns,
    revealed: null,
    touchedAt: now,
  };
}

export function undoRating(
  state: SessionState,
  id: number,
  rating: Rating | undefined,
  now: number,
): SessionState {
  return {
    reviewed: Math.max(0, state.reviewed - 1),
    tallies: rating
      ? { ...state.tallies, [rating]: Math.max(0, state.tallies[rating] - 1) }
      : state.tallies,
    returns: withoutReturn(state.returns, id),
    revealed: id,
    touchedAt: now,
  };
}
