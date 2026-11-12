import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

import type { StatusTone } from "./StatusBadge";

export interface ActivityItem {
  id: string;
  /** ISO time it happened. */
  at: string;
  title: string;
  detail?: string;
  href?: string;
  icon: LucideIcon;
  tone?: StatusTone;
}

const KAMPALA = "Africa/Kampala";
const timeIn = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, hour: "2-digit", minute: "2-digit" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: KAMPALA, year: "numeric", month: "2-digit", day: "2-digit" });
const dayName = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, weekday: "long", day: "numeric", month: "long" });

const TONE: Record<StatusTone, string> = {
  success: "bg-status-success-bg text-status-success",
  warning: "bg-status-warning-bg text-status-warning",
  danger: "bg-status-danger-bg text-status-danger",
  info: "bg-status-info-bg text-status-info",
  neutral: "bg-status-neutral-bg text-status-neutral",
};

/** "Today", "Yesterday" or the date, in Kampala time. */
export function dayLabel(iso: string, now: Date): string {
  const key = dayKey.format(new Date(iso));
  if (key === dayKey.format(now)) return "Today";
  if (key === dayKey.format(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return dayName.format(new Date(iso));
}

/**
 * A dated list of what happened, newest first, grouped by day: a time, a tinted icon, a line of
 * text and an optional link. Pass at most ten or so items.
 */
export function ActivityTimeline({ items, now, empty = "Nothing has happened yet today." }: { items: ActivityItem[]; now: Date; empty?: string }) {
  if (!items.length) return <p className="py-6 text-sm text-muted-foreground">{empty}</p>;
  const sorted = [...items].sort((a, b) => b.at.localeCompare(a.at));
  const days: { label: string; items: ActivityItem[] }[] = [];
  for (const item of sorted) {
    const label = dayLabel(item.at, now);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(item);
    else days.push({ label, items: [item] });
  }
  return (
    <div className="grid gap-5">
      {days.map((day) => (
        <section key={day.label} aria-label={day.label}>
          <h3 className="mb-3 text-xs font-medium text-muted-foreground">{day.label}</h3>
          <ol className="relative grid gap-4 before:absolute before:bottom-2 before:left-4 before:top-2 before:w-px before:bg-border">
            {day.items.map((item) => {
              const Icon = item.icon;
              const body = (
                <>
                  <span className="block text-sm font-medium text-foreground">{item.title}</span>
                  {item.detail ? <span className="block text-xs text-muted-foreground">{item.detail}</span> : null}
                </>
              );
              return (
                <li key={item.id} className="relative flex gap-3">
                  <span aria-hidden="true" className={cn("relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card", TONE[item.tone ?? "neutral"])}>
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <time dateTime={item.at} className="block text-xs text-muted-foreground tabular-nums">
                      {timeIn.format(new Date(item.at))}
                    </time>
                    {item.href ? (
                      <Link href={item.href} className="block rounded-md hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring">
                        {body}
                      </Link>
                    ) : (
                      body
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
