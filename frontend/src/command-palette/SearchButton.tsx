import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useShortcutLabel } from "@/shortcuts/useBindings";
import { useCommandPalette } from "./PaletteContext";

interface SearchButtonProps {
  variant: "sidebar" | "icon" | "field";
  className?: string;
}

export function SearchButton({ variant, className }: SearchButtonProps) {
  const { setOpen } = useCommandPalette();
  const label = useShortcutLabel("app.palette");
  if (variant === "icon") {
    return (
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label="Search"
        className={className}
        onClick={() => setOpen(true)}
      >
        <MagnifyingGlassIcon />
      </Button>
    );
  }
  if (variant === "field") {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-sidebar-border bg-background/60 px-2 text-xs font-normal text-muted-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30",
          className,
        )}
      >
        <MagnifyingGlassIcon className="size-3.5 shrink-0" />
        <span>Search</span>
        <kbd className="ml-auto font-sans text-[0.625rem] tracking-wide">{label}</kbd>
      </button>
    );
  }
  return (
    <SidebarMenuButton className={className} onClick={() => setOpen(true)}>
      <MagnifyingGlassIcon />
      <span>Search</span>
      <kbd className="ml-auto font-sans text-[0.625rem] tracking-wide text-muted-foreground [@media(pointer:coarse)]:hidden">
        {label}
      </kbd>
    </SidebarMenuButton>
  );
}
