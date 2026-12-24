import { PlusIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { ShortcutTooltip } from "@/shortcuts/Keys";
import { useScrollRoot } from "./scrollRoot";
import { useOpenNewTab } from "./useOpenNewTab";

export function StripNewTabButton({ onClick }: { onClick: () => void }) {
  return (
    <ShortcutTooltip id="tabs.new" label="New tab" note="Opens an empty note">
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label="New tab"
        className="shrink-0"
        onClick={onClick}
      >
        <PlusIcon />
      </Button>
    </ShortcutTooltip>
  );
}

export function NewTabButton() {
  const inStrip = useScrollRoot() !== null;
  const open = useOpenNewTab();
  return inStrip ? null : <StripNewTabButton onClick={open} />;
}
