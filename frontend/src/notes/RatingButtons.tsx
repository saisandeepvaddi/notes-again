import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDistanceToNowStrict } from "date-fns";
import { useRef } from "react";
import { Kbd } from "@/shortcuts/Keys";
import { bindingsFor, formatBinding } from "@/shortcuts/registry";
import { overridesStore } from "@/shortcuts/store";
import { IS_MAC, useShortcuts } from "@/shortcuts/useShortcuts";
import { useRateReminder } from "./hooks/useRateReminder";
import type { Rating } from "./new-note-form/types";
import { RATING_BADGE_CLASSES, RATING_OPTIONS } from "./rating";

interface RatingButtonsProps {
  reminderId: number;
  intervals?: Partial<Record<Rating, Date>>;
  onRated?: (rating: Rating, nextAt: Date | undefined) => void;
  onUndone?: (rating: Rating | undefined) => void;
  shortcuts?: boolean;
  className?: string;
}

export function RatingButtons({
  reminderId,
  intervals,
  onRated,
  onUndone,
  shortcuts = false,
  className,
}: RatingButtonsProps) {
  const lastRated = useRef<Rating | undefined>(undefined);
  const { rate, isPending } = useRateReminder({
    reminderId,
    onUndone: () => {
      onUndone?.(lastRated.current);
      lastRated.current = undefined;
    },
  });
  const submitting = useRef(false);

  const submit = async (rating: Rating) => {
    if (submitting.current) return;
    submitting.current = true;
    const rated = await rate(rating);
    if (rated) {
      lastRated.current = rating;
      onRated?.(rating, rated.nextAt);
    } else {
      submitting.current = false;
    }
  };

  useShortcuts(
    shortcuts
      ? Object.fromEntries(
          RATING_OPTIONS.map((option) => [
            `review.${option.value}`,
            () => void submit(option.value),
          ]),
        )
      : {},
  );
  const overrides = overridesStore.useValue();

  return (
    <div className={cn("grid grid-cols-4 gap-1.5", className)}>
      {RATING_OPTIONS.map((option) => {
        const binding = shortcuts ? bindingsFor(`review.${option.value}`, overrides)[0] : undefined;
        return (
          <Button
            key={option.value}
            size="sm"
            variant="outline"
            disabled={isPending}
            onClick={() => submit(option.value)}
            aria-keyshortcuts={binding}
            className={cn(
              "relative h-auto flex-col gap-0 px-1 py-2",
              RATING_BADGE_CLASSES[option.value],
            )}
          >
            {binding && (
              <Kbd className="absolute top-1 right-1 h-4 min-w-4 border-current/30 bg-transparent text-current opacity-60 [@media(pointer:coarse)]:hidden">
                {formatBinding(binding, IS_MAC)}
              </Kbd>
            )}
            <span className="font-medium">{option.label}</span>
            <span className="text-[10px] font-normal">
              {intervals?.[option.value]
                ? formatDistanceToNowStrict(intervals[option.value] as Date)
                : option.caption}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
