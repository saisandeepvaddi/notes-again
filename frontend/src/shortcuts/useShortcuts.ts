import { useEffect, useRef } from "react";
import {
  bindingsFor,
  chordOf,
  SHORTCUT_IDS,
  SHORTCUTS,
  type Definition,
  type ShortcutId,
} from "./registry";
import { overridesStore } from "./store";

type Handlers = Partial<Record<ShortcutId, () => void>>;

const SEQUENCE_MS = 1500;
const registered: { current: Handlers }[] = [];
let pending: { chord: string; at: number } | null = null;
let suspended = false;

export const IS_MAC =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

export function suspendShortcuts(value: boolean) {
  suspended = value;
}

const matches = (target: EventTarget | null, selector: string) =>
  target instanceof Element && target.closest(selector) !== null;

const isEditor = (target: EventTarget | null) =>
  matches(target, "[contenteditable='true'], .cm-editor");

const isTyping = (target: EventTarget | null) =>
  isEditor(target) || matches(target, "input, textarea, select");

const overlayOpen = (selector: string) => document.querySelector(selector) !== null;

const MODALS =
  "[data-slot='dialog-content'], [data-slot='alert-dialog-content'], [data-slot='sheet-content']";

function handlerFor(id: ShortcutId) {
  for (let index = registered.length - 1; index >= 0; index -= 1) {
    const handler = registered[index].current[id];
    if (handler) return handler;
  }
  return null;
}

function allowed(id: ShortcutId, chord: string, target: EventTarget | null) {
  const definition: Definition = SHORTCUTS[id];
  const modified = /(^|\+)(mod|alt)\+/.test(chord);
  if (chord === "mod+k" && isEditor(target)) return false;
  if (modified) return definition.whileTyping !== false || !isTyping(target);
  if (isTyping(target) || matches(target, "[role='menu'], [role='listbox'], [role='combobox']"))
    return false;
  if ((chord === "enter" || chord === "space") && matches(target, "a, button, [role='button']")) return false;
  if (overlayOpen(MODALS)) return false;
  return definition.inPopover === true || !overlayOpen("[data-slot='popover-content']");
}

function onKeyDown(event: KeyboardEvent) {
  if (suspended || event.isComposing) return;
  const chord = chordOf(event);
  if (!chord) return;
  const overrides = overridesStore.get();
  const previous = pending && Date.now() - pending.at < SEQUENCE_MS ? pending.chord : null;
  pending = null;
  const candidates = previous ? [`${previous} ${chord}`, chord] : [chord];
  for (const binding of candidates) {
    for (const id of SHORTCUT_IDS) {
      if (!bindingsFor(id, overrides).includes(binding)) continue;
      const handler = handlerFor(id);
      if (!handler || !allowed(id, chord, event.target)) continue;
      const repeatable = id === "list.next" || id === "list.previous";
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat || repeatable) handler();
      return;
    }
  }
  const startsSequence = SHORTCUT_IDS.some(
    (id) =>
      handlerFor(id) &&
      allowed(id, chord, event.target) &&
      bindingsFor(id, overrides).some((binding) => binding.startsWith(`${chord} `)),
  );
  if (startsSequence) {
    pending = { chord, at: Date.now() };
    event.preventDefault();
  }
}

export function useShortcuts(handlers: Handlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    if (registered.length === 0) window.addEventListener("keydown", onKeyDown, { capture: true });
    registered.push(ref);
    return () => {
      registered.splice(registered.indexOf(ref), 1);
      if (registered.length === 0)
        window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, []);
}
