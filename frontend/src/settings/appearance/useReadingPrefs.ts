import {
  applyReadingPrefs,
  getStoredReadingPrefs,
  storeReadingPrefs,
  DEFAULT_READING_PREFS,
  type ReadingPrefs,
} from "@/lib/readingPrefs";
import { useEffect, useState } from "react";

export function useReadingPrefs() {
  const [prefs, setPrefs] = useState<ReadingPrefs>(DEFAULT_READING_PREFS);
  useEffect(() => setPrefs(getStoredReadingPrefs()), []);
  const update = (change: Partial<ReadingPrefs>) => {
    const next = { ...prefs, ...change };
    setPrefs(next);
    storeReadingPrefs(next);
    applyReadingPrefs(next);
  };
  return { prefs, update, set: (next: Partial<ReadingPrefs>) => update(next) };
}
