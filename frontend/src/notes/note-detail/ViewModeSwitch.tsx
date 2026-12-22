import { cn } from "@/lib/utils";
import { ShortcutTooltip } from "@/shortcuts/Keys";
import type { ShortcutId } from "@/shortcuts/registry";

export type NoteViewMode = "edit" | "source" | "read";

const MODES: { value: NoteViewMode; label: string; shortcut: ShortcutId }[] = [
  { value: "edit", label: "Edit", shortcut: "note.edit" },
  { value: "source", label: "Source", shortcut: "note.source" },
  { value: "read", label: "Read", shortcut: "note.read" },
];

const STORAGE_KEY = "notes-again.note-view-mode.v1";

export function readViewMode(): NoteViewMode {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return MODES.some((mode) => mode.value === stored) ? (stored as NoteViewMode) : "edit";
  } catch {
    return "edit";
  }
}

export function rememberViewMode(mode: NoteViewMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    return;
  }
}

interface ViewModeSwitchProps {
  value: NoteViewMode;
  onChange: (mode: NoteViewMode) => void;
}

export function ViewModeSwitch({ value, onChange }: ViewModeSwitchProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Note view"
      className="inline-flex rounded-md bg-muted p-0.5 text-xs"
    >
      {MODES.map((mode) => (
        <ShortcutTooltip
          key={mode.value}
          id={mode.shortcut}
          label={mode.label}
          note="Press Esc first while typing in the note"
        >
          <button
            type="button"
            role="radio"
            aria-checked={value === mode.value}
            onClick={() => onChange(mode.value)}
            className={cn(
              "rounded-sm border border-transparent bg-clip-padding px-2 py-0.5 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
              value === mode.value &&
                "border-border bg-card font-medium text-foreground dark:bg-accent",
            )}
          >
            {mode.label}
          </button>
        </ShortcutTooltip>
      ))}
    </div>
  );
}
