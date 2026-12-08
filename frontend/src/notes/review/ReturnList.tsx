import { Link } from "@tanstack/react-router";
import { formatDistanceStrict } from "date-fns";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { noteTitleText } from "../NoteTitle";
import type { Rating } from "../new-note-form/types";
import { RATING_DOT_CLASSES, RATING_OPTIONS } from "../rating";
import { returnPosition, sortReturns, type NoteReturn } from "./returns";

const SHOWN = 7;

export function ReturnList({ returns }: { returns: NoteReturn<Rating>[] }) {
  const [now] = useState(() => new Date());
  const sorted = sortReturns(returns);
  const farthest = sorted[sorted.length - 1].at;
  const shown = sorted.slice(0, SHOWN);
  const hidden = sorted.length - shown.length;
  const wait = (date: Date) => `in ${formatDistanceStrict(date, now)}`;

  return (
    <section aria-labelledby="returns-heading" className="flex w-full flex-col gap-2 text-left">
      <h2 id="returns-heading" className="text-sm font-medium">
        When they come back
      </h2>
      <ol className="flex flex-col rounded-lg bg-card px-4 py-1 ring-1 ring-foreground/10">
        {shown.map((item, index) => (
          <li key={item.id} className="flex flex-col gap-1.5 py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <Link
                to="/notes/$noteId"
                params={{ noteId: String(item.id) }}
                className="min-w-0 truncate font-reading text-sm underline-offset-2 hover:underline"
              >
                {noteTitleText(item.name)}
              </Link>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {wait(item.at)}
              </span>
            </div>
            <div aria-hidden="true" className="relative mx-1 h-2">
              <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
              <span
                className="return-travel absolute inset-0"
                style={{
                  translate: `${returnPosition(item.at, farthest, now) * 100}% 0`,
                  animationDelay: `${index * 60}ms`,
                }}
              >
                <span
                  className={cn(
                    "absolute top-0 -left-1 size-2 rounded-full",
                    RATING_DOT_CLASSES[item.rating],
                  )}
                />
              </span>
            </div>
            <span className="sr-only">
              Rated {RATING_OPTIONS.find((option) => option.value === item.rating)?.label}
            </span>
          </li>
        ))}
      </ol>
      {hidden > 0 && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {hidden.toLocaleString()} more, the farthest {wait(farthest)}.
        </p>
      )}
    </section>
  );
}
