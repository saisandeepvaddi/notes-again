import {
  clampWidth,
  LINE_HEIGHTS,
  LINE_NUMBERS,
  MEASURES,
  PARAGRAPH_GAPS,
  TEXT_SIZES,
  type ReadingPrefs,
} from "./readingPrefs";
import type { CSSProperties } from "react";
import type { NoteAlign } from "./noteLayout";
import { fontStack, parseReadingFont, type ReadingFont } from "./readingFont";

export type NoteBorder = "on" | "off";

export type NoteDisplay = Partial<ReadingPrefs> & {
  font?: ReadingFont;
  align?: NoteAlign;
  border?: NoteBorder;
  width?: number;
};

const KEY = "note-display.v1";
const LIMIT = 300;

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.includes(value as T) ? (value as T) : undefined;

export function sanitizeNoteDisplay(value: unknown): NoteDisplay {
  const raw = (typeof value === "object" && value ? value : {}) as Record<string, unknown>;
  const out: NoteDisplay = {
    measure: pick(raw.measure, MEASURES),
    size: pick(raw.size, TEXT_SIZES),
    line: pick(raw.line, LINE_HEIGHTS),
    gap: pick(raw.gap, PARAGRAPH_GAPS),
    numbers: pick(raw.numbers, LINE_NUMBERS),
    font: parseReadingFont(raw.font),
    align: pick(raw.align, ["center", "left", "full"] as const),
    border: pick(raw.border, ["on", "off"] as const),
    width:
      typeof raw.width === "number" && Number.isFinite(raw.width)
        ? clampWidth(raw.width)
        : undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

function readAll(): Record<string, NoteDisplay> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).map(([uid, display]) => [uid, sanitizeNoteDisplay(display)]),
    );
  } catch {
    return {};
  }
}

export function getNoteDisplay(uid: string): NoteDisplay {
  return readAll()[uid] ?? {};
}

export function setNoteDisplay(uid: string, display: NoteDisplay) {
  try {
    const all = readAll();
    delete all[uid];
    if (Object.keys(display).length) all[uid] = display;
    const entries = Object.entries(all).slice(-LIMIT);
    window.localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

export function displayAttributes(display: NoteDisplay) {
  const style: Record<string, string> = {};
  if (display.width !== undefined) style["--note-measure"] = `${clampWidth(display.width)}rem`;
  if (display.font !== undefined) style["--reading-font"] = fontStack(display.font);
  return {
    "data-measure": display.measure,
    "data-text-size": display.size,
    "data-line": display.line,
    "data-gap": display.gap,
    "data-line-numbers": display.numbers,
    "data-reading-font": display.font,
    "data-note-align": display.align,
    "data-note-border": display.border,
    style: Object.keys(style).length ? (style as CSSProperties) : undefined,
  };
}
