import { useEffect, useState } from "react";
import { getNoteDisplay, setNoteDisplay, type NoteDisplay } from "@/lib/noteDisplay";

export function useNoteDisplay(uid: string) {
  const [display, setDisplay] = useState<NoteDisplay>({});
  useEffect(() => setDisplay(getNoteDisplay(uid)), [uid]);
  const change = (patch: NoteDisplay) => {
    const next = { ...display, ...patch };
    setDisplay(next);
    setNoteDisplay(uid, next);
  };
  const reset = () => {
    setDisplay({});
    setNoteDisplay(uid, {});
  };
  return { display, change, reset };
}
