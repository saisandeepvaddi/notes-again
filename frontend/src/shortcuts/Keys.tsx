import { formatBinding } from "./registry";
import { IS_MAC } from "./useShortcuts";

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
