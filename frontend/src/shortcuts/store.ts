import { useSyncExternalStore } from "react";
import { sanitizeOverrides, type Overrides } from "./registry";

function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
      listeners.forEach((listener) => listener());
    },
    useValue: () =>
      useSyncExternalStore(
        subscribe,
        () => value,
        () => initial,
      ),
  };
}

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
