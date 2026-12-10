import { describe, expect, it } from "vitest";
import { type NamedFilter, suggestFilters } from "../src/notes/filterSuggestions";

const filters: NamedFilter[] = [
  { kind: "project", value: 1, name: "Graph theory" },
  { kind: "tag", value: 2, name: "graphs" },
  { kind: "tag", value: 3, name: "dynamic-programming" },
  { kind: "tag", value: 4, name: "paragraphs" },
  { kind: "status", value: "paused", name: "Paused" },
];
const names = (query: string, limit?: number) =>
  suggestFilters(query, filters, limit).map((filter) => filter.name);

describe("filters offered while typing a search", () => {
  it("puts names that start with the text before words and fragments", () => {
    expect(names("grap")).toEqual(["Graph theory", "graphs", "paragraphs"]);
    expect(names("prog")).toEqual(["dynamic-programming"]);
  });

  it("limits to tags after #, ignores case and offers nothing for an empty search", () => {
    expect(names("#GRA")).toEqual(["graphs", "dynamic-programming", "paragraphs"]);
    expect(names("pau")).toEqual(["Paused"]);
    expect(names("  ")).toEqual([]);
    expect(names("#")).toEqual([]);
    expect(names("gra", 1)).toEqual(["Graph theory"]);
  });
});
