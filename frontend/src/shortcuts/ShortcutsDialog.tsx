import { useOpenNewTab } from "@/workspace/useOpenNewTab";
import { isTauri } from "@tauri-apps/api/core";
import { useNewNoteSearch } from "@/notes/useNewNoteSearch";
import { useCommandPalette } from "@/command-palette/PaletteContext";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { useAiEnabled } from "@/discussion/aiConfig";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Highlight, Keys } from "./Keys";
import { bindingsFor, FIXED, GROUPS, matchesShortcut, SHORTCUT_IDS, SHORTCUTS } from "./registry";
import { helpStore, overridesStore } from "./store";
import { IS_MAC, useShortcuts } from "./useShortcuts";

function ShortcutList({ query }: { query: string }) {
  const overrides = overridesStore.useValue();
  const groups = GROUPS.map((group) => ({
    group,
    rows: [
      ...SHORTCUT_IDS.filter((id) => SHORTCUTS[id].group === group).map((id) => ({
        label: SHORTCUTS[id].label,
        bindings: bindingsFor(id, overrides),
      })),
      ...FIXED.filter((item) => item.group === group).map((item) => ({
        label: item.label,
        bindings: [item.keys],
      })),
    ].filter((row) => matchesShortcut(query, group, row.label, row.bindings, IS_MAC)),
  })).filter(({ rows }) => rows.length > 0);
  if (groups.length === 0)
    return (
      <p role="status" className="text-xs text-muted-foreground">
        No shortcuts match.
      </p>
    );
  return (
    <div className="grid content-start gap-x-8 gap-y-4 sm:grid-cols-2">
      {groups.map(({ group, rows }) => (
        <section key={group} className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">
            <Highlight text={group} query={query} />
          </h3>
          <dl className="flex flex-col gap-1 text-xs">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3">
                <dt>
                  <Highlight text={row.label} query={query} />
                </dt>
                <dd>
                  <Keys bindings={row.bindings} query={query} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

export function GlobalShortcuts() {
  const navigate = useNavigate();
  const newNoteSearch = useNewNoteSearch();
  const openNewTab = useOpenNewTab();
  const aiEnabled = useAiEnabled();
  const { toggleSidebar } = useSidebar();
  const { open: paletteOpen, setOpen } = useCommandPalette();
  const open = helpStore.useValue();
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useShortcuts({
    "app.palette": () => setOpen(!paletteOpen),
    "app.help": () => helpStore.set(true),
    "app.new-note": () => void navigate({ to: "/notes/new", search: newNoteSearch }),
    "tabs.new": openNewTab,
    "app.sidebar": toggleSidebar,
    "go.notes": () => void navigate({ to: "/notes" }),
    "go.review": () => void navigate({ to: "/review" }),
    "go.chat": aiEnabled ? () => void navigate({ to: "/chat" }) : undefined,
    "go.organize": () => void navigate({ to: "/organize" }),
    "go.trash": () => void navigate({ to: "/trash" }),
    "go.settings": () => void navigate({ to: "/settings" }),
  });

  useEffect(() => {
    if (!isTauri()) return;
    const onKey = (event: KeyboardEvent) => {
      const mod = IS_MAC ? event.metaKey : event.ctrlKey;
      if (!mod || event.altKey || event.shiftKey || event.key.toLowerCase() !== "t") return;
      event.preventDefault();
      if (!event.repeat) openNewTab();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s")
        event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dialog open={open} onOpenChange={helpStore.set}>
      <DialogContent
        initialFocus={search}
        className="h-[min(85dvh,40rem)] content-start overflow-y-auto sm:max-w-2xl"
      >
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>
          Single keys work when you aren't typing.{" "}
          <Link
            to="/settings"
            search={{ section: "shortcuts" }}
            onClick={() => helpStore.set(false)}
            className="underline"
          >
            Change shortcuts
          </Link>
        </DialogDescription>
        <Input
          ref={search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by action or key..."
          aria-label="Search shortcuts"
        />
        <ShortcutList query={query} />
      </DialogContent>
    </Dialog>
  );
}
