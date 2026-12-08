import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "@phosphor-icons/react";
import { ShortcutHint } from "@/shortcuts/Keys";

export function NewNoteButton() {
  return (
    <Button
      nativeButton={false}
      render={
        <Link to="/notes/new">
          <PlusIcon /> New Note
          <ShortcutHint id="app.new-note" className="text-primary-foreground/80" />
        </Link>
      }
    />
  );
}
