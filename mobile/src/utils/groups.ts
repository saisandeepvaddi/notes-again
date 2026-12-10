export interface Group {
  id: number;
  name: string;
  note_count: number;
  paused_count: number;
  note_only_count: number;
  paused?: boolean;
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";

export function groupCounts(group: Group) {
  const parts = [
    `${group.note_count.toLocaleString()} ${group.note_count === 1 ? "note" : "notes"}`,
  ];
  if (group.paused_count > 0) parts.push(`${group.paused_count.toLocaleString()} paused`);
  if (group.note_only_count > 0) parts.push(`${group.note_only_count.toLocaleString()} note only`);
  return parts.join(" · ");
}
