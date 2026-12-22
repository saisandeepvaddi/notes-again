import { describe, expect, it } from "vitest";
import { listAfterCreate } from "../src/notes/notes-list/notesSearch";

describe("listAfterCreate", () => {
  it("returns to the project the note was started in", () => {
    expect(listAfterCreate({ projectId: 2, sort: undefined, page: 3 }, 2, 2)).toEqual({
      projectId: 2,
    });
    expect(listAfterCreate({ projectId: 9 }, 2, 2)).toEqual({ projectId: 2 });
  });

  it("shows every note when the project was changed or never asked for", () => {
    expect(listAfterCreate({ projectId: 2 }, 2, 5)).toEqual({});
    expect(listAfterCreate({ projectId: 2 }, undefined, 2)).toEqual({});
  });
});
