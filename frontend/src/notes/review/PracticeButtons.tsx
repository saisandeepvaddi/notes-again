import { Button } from "@/components/ui/button";
import { useShortcuts } from "@/shortcuts/useShortcuts";
import { RATING_BADGE_CLASSES } from "../rating";
import { cn } from "@/lib/utils";

export function PracticeButtons({ onAnswer }: { onAnswer: (remembered: boolean) => void }) {
  useShortcuts({
    "review.again": () => onAnswer(false),
    "review.good": () => onAnswer(true),
  });
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <Button
        variant="outline"
        onClick={() => onAnswer(false)}
        className={cn("h-auto flex-col gap-0 py-2", RATING_BADGE_CLASSES.again)}
      >
        <span className="font-medium">Not yet</span>
        <span className="text-[10px] font-normal">Show it again</span>
      </Button>
      <Button
        variant="outline"
        onClick={() => onAnswer(true)}
        className={cn("h-auto flex-col gap-0 py-2", RATING_BADGE_CLASSES.good)}
      >
        <span className="font-medium">Got it</span>
        <span className="text-[10px] font-normal">Done for today</span>
      </Button>
    </div>
  );
}
