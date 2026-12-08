import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useEffect, useState } from "react";
import { Highlight, Keys } from "./Keys";
import {
  assign,
  bindingsFor,
  chordOf,
  conflictsFor,
  formatBinding,
  GROUPS,
  matchesShortcut,
  SHORTCUT_IDS,
  SHORTCUTS,
  type ShortcutId,
} from "./registry";
import { overridesStore, saveOverrides } from "./store";
import { IS_MAC, suspendShortcuts } from "./useShortcuts";

const SEQUENCE_WAIT_MS = 1000;

function Recorder({ onDone }: { onDone: (binding: string | null) => void }) {
  const [first, setFirst] = useState<string | null>(null);

  useEffect(() => {
    suspendShortcuts(true);
    return () => suspendShortcuts(false);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const chord = chordOf(event);
      if (!chord || chord === "tab" || chord === "shift+tab") return;
      event.preventDefault();
      event.stopPropagation();
      if (chord === "escape") onDone(null);
      else if (first) onDone(`${first} ${chord}`);
      else if (chord === "g") setFirst(chord);
      else onDone(chord);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    const timer = first ? setTimeout(() => onDone(first), SEQUENCE_WAIT_MS) : undefined;
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      clearTimeout(timer);
    };
  }, [first, onDone]);

  return (
    <span role="status" className="text-xs text-primary">
      {first ? `${first} then…` : "Press keys, Esc to cancel"}
    </span>
  );
}

export function ShortcutsSettings() {
  const overrides = overridesStore.useValue();
  const [query, setQuery] = useState("");
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const visible = SHORTCUT_IDS.filter((id) => {
    const { group, label } = SHORTCUTS[id];
    return matchesShortcut(query, group, label, bindingsFor(id, overrides), IS_MAC);
  });

  const finish = (id: ShortcutId, binding: string | null) => {
    setRecording(null);
    if (!binding) return;
    const taken = conflictsFor(id, binding, overrides);
    saveOverrides(assign(id, binding, overrides));
    if (taken.length > 0) {
      toast.add({
        type: "info",
        description: `Removed ${formatBinding(binding, IS_MAC)} from ${taken
          .map((other) => `"${SHORTCUTS[other].label}"`)
          .join(", ")}`,
      });
    }
  };

  const reset = (id: ShortcutId) => {
    const next = { ...overrides };
    delete next[id];
    saveOverrides(next);
  };

  return (
    <section className="flex max-w-xl flex-col gap-4" aria-labelledby="shortcuts-heading">
      <div>
        <h2 id="shortcuts-heading" className="text-sm font-medium">
          Keyboard shortcuts
        </h2>
        <p className="text-xs text-muted-foreground">
          Saved on this device. Your browser may keep some key combinations for itself.
        </p>
      </div>
      <div className="flex gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search shortcuts..."
          aria-label="Search shortcuts"
        />
        <Button
          variant="outline"
          size="sm"
          disabled={Object.keys(overrides).length === 0}
          onClick={() => saveOverrides({})}
        >
          Reset all
        </Button>
      </div>
      {visible.length === 0 && <p className="text-xs text-muted-foreground">No shortcuts match.</p>}
      {GROUPS.map((group) => {
        const ids = visible.filter((id) => SHORTCUTS[id].group === group);
        if (ids.length === 0) return null;
        return (
          <div key={group} className="flex flex-col gap-1">
            <h3 className="text-xs font-medium text-muted-foreground">
              <Highlight text={group} query={query} />
            </h3>
            <ul className="divide-y rounded-md border">
              {ids.map((id) => {
                const { label } = SHORTCUTS[id];
                const bindings = bindingsFor(id, overrides);
                return (
                  <li key={id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs">
                    <span className="min-w-0 flex-1">
                      <Highlight text={label} query={query} />
                    </span>
                    {recording === id ? (
                      <Recorder onDone={(binding) => finish(id, binding)} />
                    ) : (
                      <Keys bindings={bindings} query={query} />
                    )}
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Change shortcut: ${label}`}
                      onClick={() => setRecording(id)}
                    >
                      Change
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Remove shortcut: ${label}`}
                      disabled={bindings.length === 0}
                      onClick={() => saveOverrides({ ...overrides, [id]: [] })}
                    >
                      Remove
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={`Reset shortcut: ${label}`}
                      disabled={!overrides[id]}
                      onClick={() => reset(id)}
                    >
                      Reset
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
