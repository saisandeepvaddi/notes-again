import { createStore } from "@/lib/createStore";
import { sanitizeOverrides, type Overrides } from "./registry";

const KEY = "shortcuts.v1";

function load(): Overrides {
  try {
    return sanitizeOverrides(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return {};
  }
}

export const overridesStore = createStore<Overrides>(typeof window === "undefined" ? {} : load());

export function saveOverrides(next: Overrides) {
  overridesStore.set(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

export const helpStore = createStore(false);
