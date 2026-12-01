import { useSyncExternalStore } from "react";

let active = false;
const listeners = new Set<() => void>();

export function setZen(next: boolean) {
  if (active === next) return;
  active = next;
  if (typeof document !== "undefined") {
    if (next) document.documentElement.dataset.zen = "on";
    else delete document.documentElement.dataset.zen;
  }
  listeners.forEach((listener) => listener());
}

export const isZen = () => active;

export function useZen() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => active,
    () => false,
  );
}
