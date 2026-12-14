import * as SecureStore from "expo-secure-store";
import { useState } from "react";

const KEY = "notes-again.note-view-mode";

function stored(): boolean {
  try {
    return process.env.EXPO_OS !== "web" && SecureStore.getItem(KEY) === "read";
  } catch {
    return false;
  }
}

export function useNoteReading() {
  const [reading, setReading] = useState(stored);
  const remember = (next: boolean) => {
    setReading(next);
    if (process.env.EXPO_OS !== "web") {
      void SecureStore.setItemAsync(KEY, next ? "read" : "edit").catch(() => undefined);
    }
  };
  return [reading, remember] as const;
}
