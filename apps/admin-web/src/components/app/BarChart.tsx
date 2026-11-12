import { cn } from "@/lib/utils";

export interface Bar {
  label: string;
  value: number;
  /** What a screen reader and the tooltip say for this bar, e.g. "5 requests". */
  display?: string;
}

/**
 * A soft bar chart: pale bars, one highlighted in brand green (the latest by default), the
 * highlighted value printed above it. Drawn with plain elements so it needs no chart library.
 * Screen readers get `summary` and a table of every bar.
 */
export function BarChart({ bars, highlight = bars.length - 1, summary, caption, className }: { bars: Bar[]; highlight?: number; summary: string; caption: string; className?: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <figure className={cn("grid gap-3", className)}>
      <div role="img" aria-label={summary} className="flex h-44 items-end gap-1.5 sm:gap-2.5">
        {bars.map((bar, i) => {
          const on = i === highlight;
          return (
            <div key={`${bar.label}-${i}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={`${bar.label}: ${bar.display ?? bar.value}`}>
              {on ? <span className="rounded-md bg-foreground px-1.5 py-0.5 text-[0.7rem] font-semibold text-background tabular-nums">{bar.display ?? bar.value}</span> : null}
              <div className={cn("w-full max-w-10 rounded-t-lg rounded-b-sm", on ? "bg-chart-1" : "bg-chart-muted")} style={{ height: `${Math.max(4, (bar.value / max) * 100)}%` }} />
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="flex gap-1.5 text-[0.7rem] text-muted-foreground sm:gap-2.5">
        {bars.map((bar, i) => (
          <span key={`${bar.label}-${i}`} className={cn("min-w-0 flex-1 truncate text-center", i === highlight && "font-semibold text-foreground")}>
            {bar.label}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {bars.map((bar, i) => (
            <tr key={`${bar.label}-${i}`}>
              <th scope="row">{bar.label}</th>
              <td>{bar.display ?? bar.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
