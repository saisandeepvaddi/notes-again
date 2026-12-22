import { Skeleton } from "@/components/ui/skeleton";
import { getFetcher } from "@/utils/fetchers";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { dayLabel, dayTotal, recallLabel, reviewCount, statsPath, StatsSchema } from "./core";
import { DayChart } from "./DayChart";

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-heading text-2xl font-semibold tracking-tight">{value}</dd>
      {hint ? <dd className="text-xs text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

export function StatsView() {
  const { data, error } = useQuery({
    queryKey: ["notes", "stats"],
    queryFn: () => getFetcher(statsPath())().then((stats) => StatsSchema.parse(stats)),
    staleTime: 0,
  });

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error.message}
      </p>
    );
  }
  if (!data) return <Skeleton className="h-64 max-w-2xl" />;

  const { library } = data;
  return (
    <div className="flex max-w-2xl flex-col gap-10">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <Figure
          label="Due now"
          value={data.due_now.toLocaleString()}
          hint={data.due_now === 0 ? "All caught up" : undefined}
        />
        <Figure label="Reviewed today" value={data.reviewed_today.toLocaleString()} />
        <Figure
          label="Streak"
          value={`${data.streak.toLocaleString()} ${data.streak === 1 ? "day" : "days"}`}
        />
        <Figure
          label="Recall, 30 days"
          value={recallLabel(data.recall)}
          hint={data.recall.reviews === 0 ? "No reviews yet" : "Not rated Again"}
        />
      </dl>

      {data.due_now > 0 ? (
        <Link
          to="/review"
          className="-mt-6 w-fit text-sm text-primary underline underline-offset-4"
        >
          Start reviewing
        </Link>
      ) : null}

      {data.total_reviews === 0 ? (
        <p className="text-sm text-muted-foreground">
          Rate your first note and your daily reviews show up here.
        </p>
      ) : (
        <DayChart
          title="Reviews in the last 30 days"
          summary={reviewCount(dayTotal(data.history))}
          days={data.history}
          startLabel={dayLabel(data.history[0].date)}
          endLabel="Today"
        />
      )}
      <DayChart
        title="Due in the next 14 days"
        summary={`${dayTotal(data.forecast).toLocaleString()} scheduled`}
        days={data.forecast}
        startLabel="Today, with overdue"
        endLabel={dayLabel(data.forecast[data.forecast.length - 1].date)}
      />

      <p className="text-xs text-muted-foreground">
        {reviewCount(data.total_reviews)} in all. {library.in_review.toLocaleString()} notes in
        review, {library.paused.toLocaleString()} paused, {library.note_only.toLocaleString()} note
        only.
      </p>
    </div>
  );
}
