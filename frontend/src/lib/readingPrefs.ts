export const MEASURES = ["narrow", "comfortable", "wide"] as const;
export const TEXT_SIZES = ["small", "medium", "large", "xlarge"] as const;
export const LINE_HEIGHTS = ["compact", "normal", "relaxed"] as const;
export const PARAGRAPH_GAPS = ["tight", "normal", "airy"] as const;

export const LINE_NUMBERS = ["off", "on"] as const;

export const MEASURE_REM: Record<(typeof MEASURES)[number], number> = {
  narrow: 36,
  comfortable: 44,
  wide: 62,
};
export const MIN_WIDTH_REM = 28;
export const MAX_WIDTH_REM = 90;

export function clampWidth(value: number): number {
  return Math.min(MAX_WIDTH_REM, Math.max(MIN_WIDTH_REM, Math.round(value)));
}

export interface ReadingPrefs {
  measure: (typeof MEASURES)[number];
  size: (typeof TEXT_SIZES)[number];
  line: (typeof LINE_HEIGHTS)[number];
  gap: (typeof PARAGRAPH_GAPS)[number];
  numbers: (typeof LINE_NUMBERS)[number];
}

export const DEFAULT_READING_PREFS: ReadingPrefs = {
  measure: "comfortable",
  size: "medium",
  line: "normal",
  gap: "normal",
  numbers: "off",
};

export const READING_PRESETS: {
  id: string;
  label: string;
  description: string;
  prefs: Omit<ReadingPrefs, "numbers">;
}[] = [
  {
    id: "comfortable",
    label: "Comfortable",
    description: "A medium line length with easy spacing. Best for most notes.",
    prefs: { measure: "comfortable", size: "medium", line: "normal", gap: "normal" },
  },
  {
    id: "wide",
    label: "Wide",
    description: "Longer lines for tables, code and reference notes.",
    prefs: { measure: "wide", size: "medium", line: "normal", gap: "tight" },
  },
  {
    id: "large",
    label: "Large print",
    description: "Bigger text with generous spacing for long reading.",
    prefs: { measure: "comfortable", size: "xlarge", line: "relaxed", gap: "airy" },
  },
];

const KEY = "reading-prefs";

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

export function sanitizeReadingPrefs(value: unknown): ReadingPrefs {
  const raw = (typeof value === "object" && value ? value : {}) as Record<string, unknown>;
  return {
    measure: pick(raw.measure, MEASURES, DEFAULT_READING_PREFS.measure),
    size: pick(raw.size, TEXT_SIZES, DEFAULT_READING_PREFS.size),
    line: pick(raw.line, LINE_HEIGHTS, DEFAULT_READING_PREFS.line),
    gap: pick(raw.gap, PARAGRAPH_GAPS, DEFAULT_READING_PREFS.gap),
    numbers: pick(raw.numbers, LINE_NUMBERS, DEFAULT_READING_PREFS.numbers),
  };
}

export function getStoredReadingPrefs(): ReadingPrefs {
  try {
    return sanitizeReadingPrefs(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return DEFAULT_READING_PREFS;
  }
}

export function storeReadingPrefs(prefs: ReadingPrefs) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {}
}

export function applyReadingPrefs(prefs: ReadingPrefs) {
  const data = document.documentElement.dataset;
  data.measure = prefs.measure;
  data.textSize = prefs.size;
  data.line = prefs.line;
  data.gap = prefs.gap;
  data.lineNumbers = prefs.numbers;
}

export const READING_PREFS_INIT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem("${KEY}")||"null")||{},d=document.documentElement.dataset;function f(v,a,b){return a.indexOf(v)>-1?v:b}d.measure=f(p.measure,${JSON.stringify(MEASURES)},"comfortable");d.textSize=f(p.size,${JSON.stringify(TEXT_SIZES)},"medium");d.line=f(p.line,${JSON.stringify(LINE_HEIGHTS)},"normal");d.gap=f(p.gap,${JSON.stringify(PARAGRAPH_GAPS)},"normal");d.lineNumbers=f(p.numbers,${JSON.stringify(LINE_NUMBERS)},"off");}catch(e){}})();`;
