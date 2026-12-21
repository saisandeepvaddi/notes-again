import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { useNewNoteSearch } from "./useNewNoteSearch";
import { PlusIcon } from "@phosphor-icons/react";
import { ShortcutTooltip } from "@/shortcuts/Keys";

export function NewNoteButton() {
  const search = useNewNoteSearch();
  return (
    <ShortcutTooltip id="app.new-note" label="New note">
      <Button
        nativeButton={false}
        render={
          <Link to="/notes/new" search={search}>
            <PlusIcon /> New Note
          </Link>
        }
      />
    </ShortcutTooltip>
  );
}
