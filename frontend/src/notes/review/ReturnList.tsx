import { Link } from "@tanstack/react-router";
import { formatDistanceStrict } from "date-fns";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { noteTitleText } from "../NoteTitle";
import type { Rating } from "../new-note-form/types";
import { RATING_DOT_CLASSES, RATING_OPTIONS } from "../rating";
import { returnPosition, sortReturns, type NoteReturn } from "./returns";

export function ReturnList({ returns }: { returns: NoteReturn<Rating>[] }) {
  const [now] = useState(() => new Date());
  const sorted = sortReturns(returns);
  const farthest = sorted[sorted.length - 1].at;
  const wait = (date: Date) => `in ${formatDistanceStrict(date, now)}`;

  return (
    <section aria-labelledby="returns-heading" className="flex w-full flex-col gap-2 text-left">
      <h2 id="returns-heading" className="text-sm font-medium">
        When they come back
      </h2>
      <ol
        tabIndex={0}
        aria-labelledby="returns-heading"
        className="flex max-h-[min(24rem,50dvh)] flex-col overflow-y-auto rounded-lg bg-card px-4 py-1 ring-1 ring-foreground/10 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {sorted.map((item, index) => (
          <li key={item.id} className="flex shrink-0 flex-col gap-1.5 py-2.5">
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
            <div aria-hidden="true" className="overflow-x-clip">
              <div className="relative mx-1 h-2">
                <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
                <span
                  className="return-travel absolute inset-0"
                  style={{
                    translate: `${returnPosition(item.at, farthest, now) * 100}% 0`,
                    animationDelay: `${Math.min(index, 6) * 60}ms`,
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
            </div>
            <span className="sr-only">
              Rated {RATING_OPTIONS.find((option) => option.value === item.rating)?.label}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
