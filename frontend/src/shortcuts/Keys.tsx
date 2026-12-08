import { cn } from "@/lib/utils";
import { formatBinding, type ShortcutId } from "./registry";
import { useShortcutLabel } from "./useBindings";
import { IS_MAC } from "./useShortcuts";

export function ShortcutHint({ id, className }: { id: ShortcutId; className?: string }) {
  const label = useShortcutLabel(id);
  if (!label) return null;
  return (
    <kbd
      aria-hidden="true"
      className={cn(
        "font-sans text-[0.625rem] font-normal whitespace-nowrap text-muted-foreground [@media(pointer:coarse)]:hidden",
        className,
      )}
    >
      {label}
    </kbd>
  );
}

export function Keys({ bindings }: { bindings: readonly string[] }) {
  if (bindings.length === 0) return <span className="text-muted-foreground">Not set</span>;
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {bindings.map((binding) => (
        <kbd
          key={binding}
          className="rounded border bg-muted px-1.5 py-0.5 font-sans text-[0.6875rem] whitespace-nowrap"
        >
          {formatBinding(binding, IS_MAC)}
        </kbd>
      ))}
    </span>
  );
}
