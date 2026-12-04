"use client";

import { TrendingDown, TrendingUp } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { moneyIn } from "@/lib/portfolio";
import type { LoanView } from "@/lib/servicing";
import { cn } from "@/lib/utils";

const KAMPALA = "Africa/Kampala";
const DAY = 86_400_000;
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: KAMPALA, year: "numeric", month: "2-digit", day: "2-digit" });
const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, weekday: "short" });
const longDay = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, weekday: "long", day: "numeric", month: "short" });
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export interface WeekFigures {
  currency: string;
  /** Seven days, oldest first, ending today (Kampala). */
  days: { key: string; label: string; spoken: string; amount: number }[];
  total: number;
  /** The seven days before, for the trend. */
  before: number;
}

/**
 * Money that moved in the last seven days, from the loans' own payments: succeeded payouts
 * ("Lent out") or succeeded repayments ("Repaid"), by the day the payment was made (Kampala).
 */
export function weekOf(loans: readonly LoanView[], kind: "payout" | "repayment", now: Date): WeekFigures {
  const days = Array.from({ length: 7 }, (_, i) => {
    const at = new Date(now.getTime() - (6 - i) * DAY);
    return { key: dayKey.format(at), label: weekday.format(at), spoken: longDay.format(at), amount: 0 };
  });
  const index = new Map(days.map((d, i) => [d.key, i]));
  const firstBefore = dayKey.format(new Date(now.getTime() - 13 * DAY));
  let before = 0;
  const currencies = new Map<string, number>();
  for (const loan of loans) {
    for (const p of loan.payments ?? []) {
      if (p.kind !== kind || p.status !== "succeeded") continue;
      const key = dayKey.format(new Date(p.created_at));
      const amount = Number(p.amount) || 0;
      const i = index.get(key);
      if (i !== undefined) {
        days[i].amount += amount;
        currencies.set(loan.currency, (currencies.get(loan.currency) ?? 0) + 1);
      } else if (key >= firstBefore && key < days[0].key) before += amount;
    }
  }
  const currency = [...currencies.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? loans[0]?.currency ?? "UGX";
  return { currency, days, total: days.reduce((s, d) => s + d.amount, 0), before };
}

const short = (amount: number, currency: string) => `${currency} ${compact.format(amount)}`;

/** Change against the week before, in whole percent; null when there is nothing to compare. */
export function trend(total: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((total - before) / before) * 100);
}

/**
 * One money card in the style of the reference dashboard: the title, the week's total as the one
 * big number, the change against last week, and a bar for each day.
 */
export function MoneyWeekCard({ title, week, tone, note }: { title: string; week: WeekFigures | null; tone: "primary" | "success"; note?: string }) {
  const max = week ? Math.max(1, ...week.days.map((d) => d.amount)) : 1;
  const change = week ? trend(week.total, week.before) : null;
  const up = change !== null && change >= 0;
  const id = `money-${title.toLowerCase().replace(/\s+/g, "-")}`;
  const bar = tone === "primary" ? "bg-primary" : "bg-status-success";
  const soft = tone === "primary" ? "bg-accent" : "bg-status-success-bg";
  return (
    <section aria-labelledby={id} className="lw-rise grid gap-5 rounded-xl border border-border bg-card px-6 py-[22px]">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="grid gap-1">
          <h2 id={id} className="text-xl font-semibold tracking-[-0.02em] text-foreground">
            {title}
          </h2>
          {week ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {change !== null ? (
                <span className={cn("inline-flex items-center gap-1 font-semibold", up ? "text-status-success" : "text-status-danger")}>
                  {up ? <TrendingUp aria-hidden="true" className="size-3.5" /> : <TrendingDown aria-hidden="true" className="size-3.5" />}
                  {up ? "+" : ""}
                  {change}%
                </span>
              ) : null}
              <span>{change !== null ? (up ? "more than last week" : "less than last week") : (note ?? "Last 7 days")}</span>
            </p>
          ) : null}
        </div>
        {week ? (
          <p className="text-2xl font-semibold tabular-nums tracking-[-0.02em] text-foreground">
            <span aria-hidden="true">{short(week.total, week.currency)}</span>
            <span className="sr-only">{moneyIn(String(week.total), week.currency)} in the last 7 days</span>
          </p>
        ) : (
          <Skeleton className="h-8 w-28" />
        )}
      </div>
      {week ? (
        <figure className="grid gap-2">
          <div
            role="img"
            aria-label={`${title} each day: ${week.days.map((d) => `${d.spoken} ${moneyIn(String(d.amount), week.currency)}`).join(", ")}.`}
            className="flex h-32 items-end gap-3 border-b border-border"
          >
            {week.days.map((d, i) => (
              <div key={d.key} className={cn("relative flex h-full flex-1 items-end justify-center rounded-t-md", i === week.days.length - 1 ? soft : "")}>
                <span
                  aria-hidden="true"
                  className={cn("w-full max-w-4 rounded-t-full transition-[height] duration-500", d.amount > 0 ? bar : "bg-muted")}
                  style={{ height: `${d.amount > 0 ? Math.max(6, (d.amount / max) * 100) : 4}%` }}
                />
              </div>
            ))}
          </div>
          <figcaption aria-hidden="true" className="flex gap-3 text-[11px] text-muted-foreground">
            {week.days.map((d, i) => (
              <span key={d.key} className={cn("flex-1 text-center", i === week.days.length - 1 && "font-semibold text-foreground")}>
                {i === week.days.length - 1 ? "Today" : d.label}
              </span>
            ))}
          </figcaption>
        </figure>
      ) : (
        <Skeleton className="h-36 w-full" />
      )}
    </section>
  );
}
