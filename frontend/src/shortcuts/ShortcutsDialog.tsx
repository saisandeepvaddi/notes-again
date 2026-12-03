import { useCommandPalette } from "@/command-palette/PaletteContext";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { useAiEnabled } from "@/discussion/aiConfig";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Keys } from "./Keys";
import { bindingsFor, FIXED, GROUPS, SHORTCUT_IDS, SHORTCUTS } from "./registry";
import { helpStore, overridesStore } from "./store";
import { useShortcuts } from "./useShortcuts";

function ShortcutList() {
  const overrides = overridesStore.useValue();
  return (
    <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {GROUPS.map((group) => (
        <section key={group} className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">{group}</h3>
          <dl className="flex flex-col gap-1 text-xs">
            {[
              ...SHORTCUT_IDS.filter((id) => SHORTCUTS[id].group === group).map((id) => ({
                label: SHORTCUTS[id].label,
                bindings: bindingsFor(id, overrides),
              })),
              ...FIXED.filter((item) => item.group === group).map((item) => ({
                label: item.label,
                bindings: [item.keys],
              })),
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3">
                <dt>{row.label}</dt>
                <dd>
                  <Keys bindings={row.bindings} />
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
  const aiEnabled = useAiEnabled();
  const { toggleSidebar } = useSidebar();
  const { open: paletteOpen, setOpen } = useCommandPalette();
  const open = helpStore.useValue();

  useShortcuts({
    "app.palette": () => setOpen(!paletteOpen),
    "app.help": () => helpStore.set(true),
    "app.new-note": () => void navigate({ to: "/notes/new" }),
    "app.sidebar": toggleSidebar,
    "go.notes": () => void navigate({ to: "/notes" }),
    "go.review": () => void navigate({ to: "/review" }),
    "go.chat": aiEnabled ? () => void navigate({ to: "/chat" }) : undefined,
    "go.organize": () => void navigate({ to: "/organize" }),
    "go.trash": () => void navigate({ to: "/trash" }),
    "go.settings": () => void navigate({ to: "/settings" }),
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
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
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
        <ShortcutList />
      </DialogContent>
    </Dialog>
  );
}
