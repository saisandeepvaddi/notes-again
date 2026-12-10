export interface NamedFilter {
  kind: "project" | "tag" | "status";
  value: number | string;
  name: string;
}

export function suggestFilters(
  query: string,
  filters: readonly NamedFilter[],
  limit = 5,
): NamedFilter[] {
  const needle = query.trim().toLowerCase();
  const tagsOnly = needle.startsWith("#");
  const text = tagsOnly ? needle.slice(1) : needle;
  if (!text) return [];
  const rank = (filter: NamedFilter) => {
    const name = filter.name.toLowerCase();
    if (name.startsWith(text)) return 0;
    if (name.split(/[\s\-_/]+/).some((word) => word.startsWith(text))) return 1;
    return name.includes(text) ? 2 : null;
  };
  return filters
    .filter((filter) => !tagsOnly || filter.kind === "tag")
    .map((filter) => ({ filter, rank: rank(filter) }))
    .filter((entry): entry is { filter: NamedFilter; rank: 0 | 1 | 2 } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.filter.name.localeCompare(b.filter.name))
    .slice(0, limit)
    .map((entry) => entry.filter);
}
