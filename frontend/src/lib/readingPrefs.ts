export const MEASURES = ["narrow", "comfortable", "wide"] as const;
export const TEXT_SIZES = ["small", "medium", "large", "xlarge"] as const;
export const LINE_HEIGHTS = ["compact", "normal", "relaxed"] as const;
export const PARAGRAPH_GAPS = ["tight", "normal", "airy"] as const;

export interface ReadingPrefs {
  measure: (typeof MEASURES)[number];
  size: (typeof TEXT_SIZES)[number];
  line: (typeof LINE_HEIGHTS)[number];
  gap: (typeof PARAGRAPH_GAPS)[number];
}

export const DEFAULT_READING_PREFS: ReadingPrefs = {
  measure: "comfortable",
  size: "medium",
  line: "normal",
  gap: "normal",
};

export const READING_PRESETS: {
  id: string;
  label: string;
  description: string;
  prefs: ReadingPrefs;
}[] = [
  {
    id: "comfortable",
    label: "Comfortable",
    description: "A medium line length with easy spacing. Best for most notes.",
    prefs: DEFAULT_READING_PREFS,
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
}

export const READING_PREFS_INIT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem("${KEY}")||"null")||{},d=document.documentElement.dataset;function f(v,a,b){return a.indexOf(v)>-1?v:b}d.measure=f(p.measure,${JSON.stringify(MEASURES)},"comfortable");d.textSize=f(p.size,${JSON.stringify(TEXT_SIZES)},"medium");d.line=f(p.line,${JSON.stringify(LINE_HEIGHTS)},"normal");d.gap=f(p.gap,${JSON.stringify(PARAGRAPH_GAPS)},"normal");}catch(e){}})();`;
