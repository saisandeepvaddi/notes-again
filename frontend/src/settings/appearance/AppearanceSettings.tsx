import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { NoteAlign } from "@/lib/noteLayout";
import type { ReadingFont } from "@/lib/readingFont";
import { cn } from "@/lib/utils";
import ThemeToggle from "@/theme/ThemeToggle";
import {
  ArrowsOutLineHorizontalIcon,
  TextAlignCenterIcon,
  TextAlignLeftIcon,
} from "@phosphor-icons/react";
import {
  LINE_HEIGHTS,
  LINE_NUMBERS,
  MEASURES,
  PARAGRAPH_GAPS,
  READING_PRESETS,
  TEXT_SIZES,
  type ReadingPrefs,
} from "@/lib/readingPrefs";
import { useNoteLayout } from "./useNoteLayout";
import { useReadingPrefs } from "./useReadingPrefs";
import { useReadingFont } from "./useReadingFont";

const READING_FONT_OPTIONS: {
  value: ReadingFont;
  label: string;
  description: string;
  previewClassName: string;
}[] = [
  {
    value: "sans",
    label: "Sans-serif",
    description: "Compact and even. Suits notes full of code.",
    previewClassName: "font-sans",
  },
  {
    value: "serif",
    label: "Serif",
    description: "Bookish and calm. Easier on long passages.",
    previewClassName: "font-serif",
  },
];

const NOTE_ALIGN_OPTIONS: { value: NoteAlign; label: string; icon: typeof TextAlignLeftIcon }[] = [
  { value: "center", label: "Centered", icon: TextAlignCenterIcon },
  { value: "left", label: "Left", icon: TextAlignLeftIcon },
  { value: "full", label: "Full width", icon: ArrowsOutLineHorizontalIcon },
];

const LABELS = {
  measure: { narrow: "Narrow", comfortable: "Comfortable", wide: "Wide" },
  size: { small: "Small", medium: "Medium", large: "Large", xlarge: "Extra large" },
  line: { compact: "Compact", normal: "Normal", relaxed: "Relaxed" },
  gap: { tight: "Tight", normal: "Normal", airy: "Airy" },
  numbers: { off: "Off", on: "On" },
} as const;

const CONTROLS: {
  key: keyof ReadingPrefs;
  title: string;
  hint: string;
  options: readonly string[];
}[] = [
  {
    key: "size",
    title: "Text size",
    hint: "Body text in notes.",
    options: TEXT_SIZES,
  },
  {
    key: "measure",
    title: "Line length",
    hint: "How wide a column of text is. About 55 to 75 characters per line reads most easily.",
    options: MEASURES,
  },
  {
    key: "line",
    title: "Line spacing",
    hint: "Space between lines of a paragraph.",
    options: LINE_HEIGHTS,
  },
  {
    key: "gap",
    title: "Paragraph spacing",
    hint: "Space between paragraphs.",
    options: PARAGRAPH_GAPS,
  },
  {
    key: "numbers",
    title: "Line numbers",
    hint: "In code blocks and the Source view.",
    options: LINE_NUMBERS,
  },
];

const PREVIEW_TEXT = "Spaced repetition turns what you read into what you remember.";

export function AppearanceSettings() {
  const [readingFont, setReadingFont] = useReadingFont();
  const noteLayout = useNoteLayout();
  const reading = useReadingPrefs();
  const activePreset = READING_PRESETS.find((preset) =>
    (Object.keys(preset.prefs) as (keyof typeof preset.prefs)[]).every(
      (key) => preset.prefs[key] === reading.prefs[key],
    ),
  );

  return (
    <div className="flex max-w-xl flex-col gap-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium">Theme</p>
          <p className="text-xs text-muted-foreground">Light, dark, or follow your system.</p>
        </div>
        <ThemeToggle />
      </div>
      <div className="flex flex-col gap-3">
        <div>
          <p id="reading-preset-label" className="text-sm font-medium">
            Reading layout
          </p>
          <p className="text-xs text-muted-foreground">
            Start from a preset, then adjust below. Saved on this device. For a distraction-free
            view, open a note and choose Zen (Esc leaves it).
          </p>
        </div>
        <div
          role="radiogroup"
          aria-labelledby="reading-preset-label"
          className="grid gap-2 sm:grid-cols-3"
        >
          {READING_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={activePreset?.id === preset.id}
              onClick={() => reading.set(preset.prefs)}
              className={cn(
                "flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
                activePreset?.id === preset.id && "border-primary bg-primary/5 hover:bg-primary/5",
              )}
            >
              <span className="text-xs font-medium">{preset.label}</span>
              <span className="text-xs text-muted-foreground">{preset.description}</span>
            </button>
          ))}
        </div>
        {CONTROLS.map((control) => (
          <div key={control.key} className="flex flex-col gap-1.5">
            <p id={`reading-${control.key}-label`} className="text-xs font-medium">
              {control.title}
              <span className="ml-2 font-normal text-muted-foreground">{control.hint}</span>
            </p>
            <div
              role="radiogroup"
              aria-labelledby={`reading-${control.key}-label`}
              className="flex w-fit flex-wrap items-center gap-0.5 rounded-md bg-muted p-0.5"
            >
              {control.options.map((option) => (
                <Button
                  key={option}
                  type="button"
                  size="sm"
                  variant="ghost"
                  role="radio"
                  aria-checked={reading.prefs[control.key] === option}
                  className={cn(
                    reading.prefs[control.key] === option &&
                      "border-border bg-card text-foreground hover:bg-card dark:bg-accent dark:hover:bg-accent",
                  )}
                  onClick={() => reading.update({ [control.key]: option })}
                >
                  {(LABELS[control.key] as Record<string, string>)[option]}
                </Button>
              ))}
            </div>
          </div>
        ))}
        <div
          className="markdown-content markdown-paper rounded-lg border p-4"
          style={{ maxWidth: "var(--note-measure)" }}
          aria-label="Preview"
        >
          <h2>A note, as you will read it</h2>
          <p>
            {PREVIEW_TEXT} Good spacing keeps long passages easy on the eyes, whether you are
            skimming a reference note or settling in with an article you clipped last week.
          </p>
          <p>A second paragraph shows the space between paragraphs.</p>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div>
          <p id="reading-font-label" className="text-sm font-medium">
            Reading font
          </p>
          <p className="text-xs text-muted-foreground">
            Used for note titles and note text. The rest of the app stays sans-serif. Saved on this
            device.
          </p>
        </div>
        <div
          role="radiogroup"
          aria-labelledby="reading-font-label"
          className="grid gap-2 sm:grid-cols-2"
        >
          {READING_FONT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={readingFont === option.value}
              onClick={() => setReadingFont(option.value)}
              className={cn(
                "flex flex-col gap-2 rounded-lg border p-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
                readingFont === option.value && "border-primary bg-primary/5 hover:bg-primary/5",
              )}
            >
              <span className="flex flex-col">
                <span className="text-xs font-medium">{option.label}</span>
                <span className="text-xs text-muted-foreground">{option.description}</span>
              </span>
              <span className={cn("text-sm leading-relaxed", option.previewClassName)}>
                {PREVIEW_TEXT}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div>
          <p id="note-align-label" className="text-sm font-medium">
            Alignment
          </p>
          <p className="text-xs text-muted-foreground">
            Where the note column sits on wide screens. Full width ignores line length. Saved on
            this device.
          </p>
        </div>
        <div
          role="radiogroup"
          aria-labelledby="note-align-label"
          className="flex w-fit items-center gap-0.5 rounded-md bg-muted p-0.5"
        >
          {NOTE_ALIGN_OPTIONS.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant="ghost"
              role="radio"
              aria-checked={noteLayout.align === option.value}
              className={cn(
                noteLayout.align === option.value &&
                  "border-border bg-card text-foreground hover:bg-card dark:bg-accent dark:hover:bg-accent",
              )}
              onClick={() => noteLayout.chooseAlign(option.value)}
            >
              <option.icon />
              {option.label}
            </Button>
          ))}
        </div>
      </div>
      <label className="flex items-center justify-between gap-4">
        <span>
          <span className="block text-sm font-medium">Editor border</span>
          <span className="block text-xs text-muted-foreground">
            Outline the writing area on the note page. Saved on this device.
          </span>
        </span>
        <Switch checked={noteLayout.border} onCheckedChange={noteLayout.chooseBorder} />
      </label>
    </div>
  );
}
