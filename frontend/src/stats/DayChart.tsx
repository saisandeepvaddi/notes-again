import { useState } from "react";
import { dayLabel, dayPeak, type StatsDay } from "./core";

interface DayChartProps {
  title: string;
  summary: string;
  days: StatsDay[];
  startLabel: string;
  endLabel: string;
}

export function DayChart({ title, summary, days, startLabel, endLabel }: DayChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const peak = dayPeak(days);
  const day = active === null ? null : days[active];
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium">{title}</h2>
        <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {day ? `${dayLabel(day.date)} · ${day.count.toLocaleString()}` : summary}
        </p>
      </div>
      <div
        aria-hidden="true"
        className="flex h-32 items-end gap-0.5 border-b border-border"
        onPointerLeave={() => setActive(null)}
      >
        {days.map((entry, index) => (
          <div
            key={entry.date}
            data-bar={entry.count}
            className="group flex h-full min-w-0 flex-1 items-end justify-center"
            onPointerEnter={() => setActive(index)}
            onPointerDown={() => setActive(index)}
          >
            <div
              className="w-full max-w-4 rounded-t-[4px] bg-chart-3 transition-opacity group-hover:opacity-75"
              style={{ height: entry.count === 0 ? 0 : `max(3px, ${(entry.count / peak) * 100}%)` }}
            />
          </div>
        ))}
      </div>
      <div className="-mt-1.5 flex justify-between text-[11px] text-muted-foreground">
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </div>
      <details className="text-xs text-muted-foreground">
        <summary className="w-fit cursor-pointer select-none hover:text-foreground">
          Show numbers
        </summary>
        <table className="mt-2 w-full max-w-60 tabular-nums">
          <caption className="sr-only">{title}</caption>
          <tbody>
            {days.map((entry) => (
              <tr key={entry.date} className="border-b border-border/60">
                <th scope="row" className="py-1 text-left font-normal">
                  {dayLabel(entry.date)}
                </th>
                <td className="py-1 text-right text-foreground">{entry.count.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
