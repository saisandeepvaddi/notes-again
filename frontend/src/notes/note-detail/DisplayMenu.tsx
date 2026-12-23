import { TextAaIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FontPicker } from "@/components/FontPicker";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { getStoredNoteAlign, getStoredNoteBorder, type NoteAlign } from "@/lib/noteLayout";
import type { NoteBorder, NoteDisplay } from "@/lib/noteDisplay";
import { getStoredReadingFont, type ReadingFont } from "@/lib/readingFont";
import {
  getStoredReadingPrefs,
  LINE_HEIGHTS,
  LINE_NUMBERS,
  MAX_WIDTH_REM,
  MEASURE_REM,
  MEASURES,
  MIN_WIDTH_REM,
  PARAGRAPH_GAPS,
  READING_PRESETS,
  TEXT_SIZES,
  type ReadingPrefs,
} from "@/lib/readingPrefs";
import { setZen } from "@/lib/zenMode";

const LABELS = {
  size: { small: "S", medium: "M", large: "L", xlarge: "XL" },
  measure: { narrow: "Narrow", comfortable: "Medium", wide: "Wide" },
  line: { compact: "Tight", normal: "Normal", relaxed: "Loose" },
  gap: { tight: "Tight", normal: "Normal", airy: "Airy" },
  numbers: { off: "Off", on: "On" },
} as const;

const GROUPS = [
  { key: "size", title: "Text size", options: TEXT_SIZES },
  { key: "measure", title: "Line length", options: MEASURES },
  { key: "line", title: "Line spacing", options: LINE_HEIGHTS },
  { key: "gap", title: "Paragraph spacing", options: PARAGRAPH_GAPS },
  {
    key: "numbers",
    title: "Line numbers",
    hint: "Code blocks and Source view",
    options: LINE_NUMBERS,
  },
] as const;

function Segmented<T extends string>({
  label,
  hint,
  value,
  options,
  names,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: readonly T[];
  names: Record<string, string>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="flex justify-between gap-2 text-xs text-muted-foreground">
        {label}
        {hint && <span>{hint}</span>}
      </p>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid w-full auto-cols-fr grid-flow-col gap-0.5 rounded-md bg-muted p-0.5"
      >
        {options.map((option) => (
          <Button
            key={option}
            type="button"
            size="xs"
            variant="ghost"
            role="radio"
            aria-checked={value === option}
            className={cn(
              value === option &&
                "border-border bg-card text-foreground hover:bg-card dark:bg-accent dark:hover:bg-accent",
            )}
            onClick={() => onChange(option)}
          >
            {names[option]}
          </Button>
        ))}
      </div>
    </div>
  );
}

interface Props {
  display: NoteDisplay;
  onChange: (patch: NoteDisplay) => void;
  onReset: () => void;
}

export function DisplayMenu({ display, onChange, onReset }: Props) {
  const [open, setOpen] = useState(false);
  const defaults: ReadingPrefs = getStoredReadingPrefs();
  const effective: ReadingPrefs = { ...defaults, ...stripUndefined(display) };
  const font: ReadingFont = display.font ?? getStoredReadingFont();
  const align: NoteAlign = display.align ?? getStoredNoteAlign();
  const border: NoteBorder = display.border ?? (getStoredNoteBorder() ? "on" : "off");
  const customised = Object.keys(display).length > 0;
  const activePreset = READING_PRESETS.find((preset) =>
    (Object.keys(preset.prefs) as (keyof typeof preset.prefs)[]).every(
      (key) => preset.prefs[key] === effective[key],
    ),
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            size="icon"
            className="@max-[32rem]:size-6"
            variant={customised ? "secondary" : "ghost"}
            aria-label="Display options"
            title="Display options for this note"
          >
            <TextAaIcon className="size-5" />
          </Button>
        }
      />
      <PopoverContent
        align="end"
        className="max-h-(--available-height) w-80 gap-3 overflow-y-auto p-3"
      >
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium">Display</p>
          <p className="text-xs text-muted-foreground">
            Applies to this note only. Your defaults live in Settings.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">Font</p>
          <FontPicker value={font} onChange={(value) => onChange({ font: value })} />
        </div>
        <div role="radiogroup" aria-label="Layout" className="grid grid-cols-3 gap-1">
          {READING_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="xs"
              variant="outline"
              role="radio"
              aria-checked={activePreset?.id === preset.id}
              title={preset.description}
              className={cn(activePreset?.id === preset.id && "border-primary bg-primary/5")}
              onClick={() => onChange({ ...preset.prefs, width: undefined })}
            >
              {preset.label}
            </Button>
          ))}
        </div>
        {GROUPS.map((group) => (
          <Segmented
            key={group.key}
            label={group.title}
            hint={"hint" in group ? group.hint : undefined}
            value={
              group.key === "measure" && display.width !== undefined ? "" : effective[group.key]
            }
            options={group.options as readonly string[]}
            names={LABELS[group.key]}
            onChange={(value) =>
              onChange(
                (group.key === "measure"
                  ? { measure: value, width: undefined }
                  : { [group.key]: value }) as NoteDisplay,
              )
            }
          />
        ))}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <label htmlFor="note-width" className="text-xs text-muted-foreground">
              Custom width
            </label>
            <span className="text-xs text-muted-foreground tabular-nums">
              {display.width === undefined ? "Preset" : `${display.width} rem`}
            </span>
          </div>
          <input
            id="note-width"
            type="range"
            min={MIN_WIDTH_REM}
            max={MAX_WIDTH_REM}
            step={1}
            value={display.width ?? MEASURE_REM[effective.measure]}
            className="w-full accent-primary"
            onChange={(event) =>
              onChange({
                width: Number(event.target.value),
                ...(align === "full" ? { align: "center" as const } : {}),
              })
            }
          />
        </div>
        <Segmented
          label="Alignment"
          value={align}
          options={["center", "left", "full"] as const}
          names={{ center: "Centered", left: "Left", full: "Full width" }}
          onChange={(value) => onChange({ align: value })}
        />
        <Segmented
          label="Editor border"
          value={border}
          options={["off", "on"] as const}
          names={{ off: "Off", on: "On" }}
          onChange={(value) => onChange({ border: value })}
        />
        <Separator />
        <div className="flex items-center justify-between gap-2">
          <Button type="button" size="xs" variant="ghost" disabled={!customised} onClick={onReset}>
            Use my defaults
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => {
              setOpen(false);
              setZen(true);
            }}
          >
            Zen mode
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function stripUndefined(display: NoteDisplay): Partial<ReadingPrefs> {
  const { measure, size, line, gap, numbers } = display;
  return Object.fromEntries(
    Object.entries({ measure, size, line, gap, numbers }).filter(([, v]) => v !== undefined),
  );
}
