import { Button } from "@/components/ui/button";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { ShortcutHint, ShortcutTooltip } from "@/shortcuts/Keys";
import { useCommandPalette } from "./PaletteContext";

interface SearchButtonProps {
  variant: "sidebar" | "icon";
  className?: string;
}

export function SearchButton({ variant, className }: SearchButtonProps) {
  const { setOpen } = useCommandPalette();
  if (variant === "icon") {
    return (
      <ShortcutTooltip id="app.palette" label="Search">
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
      </ShortcutTooltip>
    );
  }
  return (
    <SidebarMenuButton className={className} onClick={() => setOpen(true)}>
      <MagnifyingGlassIcon />
      <span>Search</span>
      <ShortcutHint
        id="app.palette"
        className="ml-auto opacity-0 group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100"
      />
    </SidebarMenuButton>
  );
}
