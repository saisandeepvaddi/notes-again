export type ReadingFont = string;

export type FontKind = "sans" | "serif" | "mono";

export interface FontOption {
  id: ReadingFont;
  label: string;
  family: string;
  kind: FontKind;
}

const included = (id: string, label: string, kind: FontKind): FontOption => ({
  id,
  label,
  family: `${label} Variable`,
  kind,
});

export const INCLUDED_FONTS: FontOption[] = [
  included("sans", "Geist", "sans"),
  included("inter", "Inter", "sans"),
  included("figtree", "Figtree", "sans"),
  included("source-sans", "Source Sans 3", "sans"),
  included("atkinson", "Atkinson Hyperlegible Next", "sans"),
  included("lexend", "Lexend", "sans"),
  included("serif", "Literata", "serif"),
  included("source-serif", "Source Serif 4", "serif"),
  included("newsreader", "Newsreader", "serif"),
  included("lora", "Lora", "serif"),
  included("mono", "Geist Mono", "mono"),
];

const device = (label: string, kind: FontKind): FontOption => ({
  id: `device:${label}`,
  label,
  family: label,
  kind,
});

export const COMMON_DEVICE_FONTS: FontOption[] = [
  device("Avenir Next", "sans"),
  device("Helvetica Neue", "sans"),
  device("Optima", "sans"),
  device("Verdana", "sans"),
  device("Segoe UI", "sans"),
  device("Aptos", "sans"),
  device("Calibri", "sans"),
  device("Ubuntu", "sans"),
  device("Ubuntu Sans", "sans"),
  device("Cantarell", "sans"),
  device("Noto Sans", "sans"),
  device("DejaVu Sans", "sans"),
  device("Charter", "serif"),
  device("Iowan Old Style", "serif"),
  device("Palatino", "serif"),
  device("Palatino Linotype", "serif"),
  device("Hoefler Text", "serif"),
  device("Baskerville", "serif"),
  device("Georgia", "serif"),
  device("Cambria", "serif"),
  device("Noto Serif", "serif"),
  device("DejaVu Serif", "serif"),
  device("OpenDyslexic", "sans"),
];

const STORAGE_KEY = "reading-font";
const STACK_KEY = "reading-font-stack";
const DEVICE = "device:";
const FALLBACK: Record<FontKind, string> = {
  sans: "sans-serif",
  serif: "serif",
  mono: "ui-monospace, monospace",
};

export function deviceFontId(name: string): ReadingFont | null {
  const clean = name
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return clean ? `${DEVICE}${clean}` : null;
}

export function parseReadingFont(value: unknown): ReadingFont | undefined {
  if (typeof value !== "string") return undefined;
  if (INCLUDED_FONTS.some((font) => font.id === value)) return value;
  if (!value.startsWith(DEVICE)) return undefined;
  return deviceFontId(value.slice(DEVICE.length)) ?? undefined;
}

export function fontOption(id: ReadingFont): FontOption {
  const known = [...INCLUDED_FONTS, ...COMMON_DEVICE_FONTS].find((font) => font.id === id);
  if (known) return known;
  return id.startsWith(DEVICE) ? device(id.slice(DEVICE.length), "sans") : INCLUDED_FONTS[0];
}

export function fontStack(id: ReadingFont): string {
  const { family, kind } = fontOption(id);
  return `"${family}", ${FALLBACK[kind]}`;
}

export function getStoredReadingFont(): ReadingFont {
  try {
    return parseReadingFont(window.localStorage.getItem(STORAGE_KEY)) ?? "sans";
  } catch {
    return "sans";
  }
}

export function storeReadingFont(font: ReadingFont) {
  try {
    window.localStorage.setItem(STORAGE_KEY, font);
    window.localStorage.setItem(STACK_KEY, fontStack(font));
  } catch {}
}

export function applyReadingFont(font: ReadingFont) {
  document.documentElement.dataset.readingFont = font;
  document.documentElement.style.setProperty("--reading-font", fontStack(font));
}

export function isFontInstalled(name: string): boolean {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return false;
  const width = (font: string) => {
    context.font = `72px ${font}`;
    return context.measureText("mmmmwwwwiiiillllQ&@0179").width;
  };
  return ["monospace", "serif", "sans-serif"].some(
    (base) => width(`"${name}", ${base}`) !== width(base),
  );
}

export const READING_FONT_INIT_SCRIPT = `(function(){try{var d=document.documentElement,f=localStorage.getItem("${STORAGE_KEY}")||"sans",s=localStorage.getItem("${STACK_KEY}");d.dataset.readingFont=f;if(s)d.style.setProperty("--reading-font",s);}catch(e){}})();`;
