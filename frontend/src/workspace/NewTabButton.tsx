import { PlusIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { ShortcutTooltip } from "@/shortcuts/Keys";
import { cn } from "@/lib/utils";
import { useScrollRoot } from "./scrollRoot";
import { useOpenNewTab } from "./useOpenNewTab";

interface Props {
  className?: string;
  onClick: () => void;
}

export function StripNewTabButton({ className, onClick }: Props) {
  return (
    <ShortcutTooltip id="tabs.new" label="New tab" note="Opens an empty note">
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label="New tab"
        className={cn("shrink-0", className)}
        onClick={onClick}
      >
        <PlusIcon />
      </Button>
    </ShortcutTooltip>
  );
}

export function NewTabButton({ className }: { className?: string }) {
  const inStrip = useScrollRoot() !== null;
  const open = useOpenNewTab();
  return inStrip ? null : <StripNewTabButton className={className} onClick={open} />;
}
