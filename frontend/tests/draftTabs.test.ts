// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  draftHasWriting,
  keepUnsaved,
  removeDraft,
  savedDraftIds,
} from "../src/notes/new-note-form/draftTabs";
import { emptyNewNoteDraft, writeNewNoteDraft } from "../src/notes/new-note-form/newNoteDraft";
import { adoptDrafts, draftTarget, emptyWorkspace, findTarget } from "../src/workspace/layout";

const written = { ...emptyNewNoteDraft(), content: "Half a thought" };

describe("draft tabs", () => {
  beforeEach(() => window.localStorage.clear());

  it("gives a saved draft without a tab its tab back, once", () => {
    writeNewNoteDraft(window.localStorage, written, undefined, "dlost");
    writeNewNoteDraft(window.localStorage, written);
    expect(savedDraftIds()).toEqual(["dlost"]);
    const state = adoptDrafts(emptyWorkspace(), savedDraftIds());
    expect(findTarget(state, draftTarget("dlost"))).not.toBeNull();
    expect(adoptDrafts(state, savedDraftIds())).toBe(state);
  });

  it("still knows about writing that browser storage refused", () => {
    keepUnsaved("dfull", written);
    expect(draftHasWriting("dfull")).toBe(true);
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    removeDraft("dfull");
    expect(draftHasWriting("dfull")).toBe(false);
  });
});
