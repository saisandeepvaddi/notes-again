import type { ComponentProps, ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatBinding, highlightParts, keyMatches, type ShortcutId } from "./registry";
import { useShortcutLabel } from "./useBindings";
import { IS_MAC } from "./useShortcuts";

export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-[1.125rem] min-w-[1.125rem] shrink-0 items-center justify-center rounded-sm border border-b-2 border-border bg-muted px-1 font-mono text-[0.625rem] leading-none font-normal whitespace-nowrap text-muted-foreground in-data-[slot=tooltip-content]:border-background/30 in-data-[slot=tooltip-content]:bg-background/15 in-data-[slot=tooltip-content]:text-background",
        className,
      )}
      {...props}
    />
  );
}

export function ShortcutHint({ id, className }: { id: ShortcutId; className?: string }) {
  const label = useShortcutLabel(id);
  if (!label) return null;
  return (
    <Kbd aria-hidden="true" className={cn("[@media(pointer:coarse)]:hidden", className)}>
      {label}
    </Kbd>
  );
}

export function ShortcutTooltip({
  id,
  label,
  note,
  side = "bottom",
  delay = 300,
  children,
}: {
  id: ShortcutId;
  label: string;
  note?: string;
  side?: "top" | "bottom" | "left" | "right";
  delay?: number;
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger delay={delay} render={children} />
      <TooltipContent side={side} className="flex-col items-start gap-0.5">
        <span className="flex items-center gap-1.5">
          {label}
          <ShortcutHint id={id} />
        </span>
        {note && <span className="opacity-70">{note}</span>}
      </TooltipContent>
    </Tooltip>
  );
}

export function Highlight({ text, query }: { text: string; query: string }) {
  return highlightParts(text, query).map((part, index) =>
    part.hit ? (
      <mark key={index} className="rounded-sm bg-primary text-primary-foreground">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

export function Keys({ bindings, query = "" }: { bindings: readonly string[]; query?: string }) {
  if (bindings.length === 0) return <span className="text-muted-foreground">Not set</span>;
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {bindings.map((binding) => (
        <Kbd
          key={binding}
          data-match={keyMatches(binding, query, IS_MAC) || undefined}
          className="text-foreground data-match:border-primary data-match:bg-primary data-match:text-primary-foreground"
        >
          {formatBinding(binding, IS_MAC)}
        </Kbd>
      ))}
    </span>
  );
}
