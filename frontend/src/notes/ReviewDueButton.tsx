import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { RepeatIcon } from "@phosphor-icons/react";
import { useDueCount } from "./notes-list/useDueNotes";

export function ReviewDueButton({ projectId }: { projectId?: number }) {
  const { data: due = 0 } = useDueCount(projectId);
  if (due === 0) {
    return null;
  }
  return (
    <Button
      variant="outline"
      nativeButton={false}
      render={
        <Link to="/review" search={{ projectId }}>
          <RepeatIcon /> Review
          <span className="font-medium text-primary tabular-nums">{due.toLocaleString()} due</span>
        </Link>
      }
    />
  );
}
