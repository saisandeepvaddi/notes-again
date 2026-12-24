import { useRef, useState } from "react";
import { DEFAULT_NEW_NOTE_DEFAULTS, readNewNoteDefaults } from "../newNoteDefaults";
import {
  emptyNewNoteDraft,
  readNewNoteDraft,
  writeNewNoteDraft,
  type NewNoteDraft,
} from "./newNoteDraft";
import { clearUnsaved, draftTitleChanged, keepUnsaved, unsavedDraft } from "./draftTabs";

function initialDraft(tab?: string) {
  const kept = tab ? unsavedDraft(tab) : undefined;
  try {
    const defaults = readNewNoteDefaults(window.localStorage);
    const draft = kept ?? readNewNoteDraft(window.localStorage, tab);
    return {
      defaults,
      draft: draft ?? emptyNewNoteDraft(defaults),
      restored: draft !== null,
      saved: !kept,
    };
  } catch {
    return {
      defaults: DEFAULT_NEW_NOTE_DEFAULTS,
      draft: kept ?? emptyNewNoteDraft(),
      restored: kept !== undefined,
      saved: false,
    };
  }
}

export function useNewNoteDraft(tab?: string) {
  const [initial] = useState(() => initialDraft(tab));
  const [draft, setDraft] = useState(initial.draft);
  const [saved, setSaved] = useState(initial.saved);
  const [restored, setRestored] = useState(initial.restored);
  const latest = useRef(initial.draft);

  const persist = (next = latest.current) => {
    try {
      writeNewNoteDraft(window.localStorage, next, initial.defaults, tab);
      if (tab) {
        clearUnsaved(tab);
        draftTitleChanged();
      }
      setSaved(true);
      return true;
    } catch {
      if (tab) {
        keepUnsaved(tab, next);
        draftTitleChanged();
      }
      setSaved(false);
      return false;
    }
  };

  const update = (patch: Partial<NewNoteDraft>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
    persist(next);
  };

  const discard = () => {
    const next = emptyNewNoteDraft(initial.defaults);
    if (!persist(next)) return false;
    latest.current = next;
    setDraft(next);
    setRestored(false);
    return true;
  };

  return { draft, defaults: initial.defaults, saved, restored, update, persist, discard };
}
