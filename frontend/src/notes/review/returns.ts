export interface NoteReturn<Rating extends string = string> {
  id: number;
  name: string;
  rating: Rating;
  at: Date;
}

export function sortReturns<T extends NoteReturn>(returns: T[]): T[] {
  return [...returns].sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function withoutReturn<T extends NoteReturn>(returns: T[], id: number): T[] {
  return returns.filter((item) => item.id !== id);
}

export function returnPosition(at: Date, farthest: Date, now: Date): number {
  const wait = (date: Date) => Math.log1p(Math.max(0, date.getTime() - now.getTime()) / 3_600_000);
  const span = wait(farthest);
  return span > 0 ? Math.min(1, wait(at) / span) : 0;
}
