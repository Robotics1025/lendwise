"use client";

import type { LoanStatus, Portfolio, PortfolioFigures } from "@lendwise/api-types";
import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { displayNumber, getPortfolio, moneyIn, primaryFigures } from "@/lib/portfolio";

import { CountUp } from "../motion/CountUp";
import { Icon, type IconName } from "../Icon";
import { ErrorState, LoadingState, PageHeader } from "../StateViews";
import type { Tone } from "../Stats";

export type PortfolioLoad = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: Portfolio };

/** Loads GET /v1/portfolio once; `reload` retries. */
export function usePortfolio(enabled: boolean): [PortfolioLoad | null, () => void] {
  const [load, setLoad] = useState<PortfolioLoad | null>(enabled ? { kind: "loading" } : null);
  const reload = useCallback(async () => {
    if (!enabled) return;
    setLoad({ kind: "loading" });
    const result = await getPortfolio();
    setLoad(result.ok ? { kind: "loaded", data: result.data } : { kind: "error", error: result });
  }, [enabled]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return [load, () => void reload()];
}

const TILE: Record<Tone, string> = {
  good: "bg-tone-good-wash text-tone-good",
  pending: "bg-tone-pending-wash text-tone-pending-icon",
  problem: "bg-tone-problem-wash text-tone-problem",
  info: "bg-tone-info-wash text-tone-info",
};

const moneyFrame = (currency: string) => (n: number) => moneyIn(String(Math.round(n)), currency);
const countFrame = (n: number) => String(Math.round(n));

/**
 * KPI card with a count-up figure. The whole card is one link; `hero` is the navy feature card.
 * Its accessible name is the label then the exact figure.
 */
export function KpiCard({
  href,
  label,
  icon,
  tone,
  value,
  final,
  kind,
  hint,
  hero = false,
  index = 0,
}: {
  href: string;
  label: string;
  icon: IconName;
  tone: Tone;
  value: number;
  final: string;
  /** A currency code for money, or "count". */
  kind: string;
  hint?: ReactNode;
  hero?: boolean;
  index?: number;
}) {
  return (
    <motion.li initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05, duration: 0.4, ease: [0.16, 1, 0.3, 1] }} className="min-w-0">
      <Link
        href={href}
        className={`lift group relative flex h-full min-h-32 flex-col justify-between gap-3 overflow-hidden rounded-[16px] border p-4 sm:p-5 ${
          hero ? "border-transparent bg-[image:var(--shell-gradient)] text-white" : "border-line bg-surface text-text"
        }`}
      >
        {hero ? <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-brand-mint/25 blur-2xl" /> : null}
        <span className="relative flex items-center justify-between gap-3">
          <span className={`text-sm font-semibold ${hero ? "text-white/90" : "text-text-muted"}`}>{label}</span>
          <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-[12px] ${hero ? "bg-white/12 text-brand-mint" : TILE[tone]}`}>
            <Icon name={icon} size={20} />
          </span>
        </span>
        <span className="relative">
          <CountUp value={value} final={final} format={kind === "count" ? countFrame : moneyFrame(kind)} className="block break-words text-[1.5rem] font-bold leading-tight tracking-tight" />
          {hint ? <span className={`mt-1 block text-xs ${hero ? "text-white/85" : "text-text-muted"}`}>{hint}</span> : null}
        </span>
      </Link>
    </motion.li>
  );
}

/** The five headline figures of the loan book for one currency. */
export function PortfolioKpis({ portfolio, figures }: { portfolio: Portfolio; figures: PortfolioFigures }) {
  const active = portfolio.loans_by_status?.active ?? 0;
  const cur = figures.currency;
  const fmt = (amount: string) => moneyIn(amount, cur);
  return (
    <ul aria-label="Loan book" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
      <KpiCard index={0} hero href="/loans" label="Money lent" icon="banknote" tone="info" kind={cur} value={displayNumber(figures.disbursed_total)} final={fmt(figures.disbursed_total)} hint="Sent on loans that were paid out" />
      <KpiCard index={1} href="/loans" label="Outstanding" icon="wallet" tone="info" kind={cur} value={displayNumber(figures.outstanding_balance)} final={fmt(figures.outstanding_balance)} hint="Still owed on active loans" />
      <KpiCard index={2} href="/payments?kind=repayment" label="Repaid" icon="circle-check" tone="good" kind={cur} value={displayNumber(figures.repaid_total)} final={fmt(figures.repaid_total)} hint="Collected from borrowers" />
      <KpiCard
        index={3}
        href="/collections"
        label="Overdue"
        icon="triangle-alert"
        tone={figures.overdue_count > 0 ? "problem" : "good"}
        kind={cur}
        value={displayNumber(figures.overdue_amount)}
        final={fmt(figures.overdue_amount)}
        hint={`${figures.overdue_count} loan${figures.overdue_count === 1 ? "" : "s"} behind`}
      />
      <KpiCard index={4} href="/loans" label="Active loans" icon="trending-up" tone="info" kind="count" value={active} final={String(active)} hint={`${portfolio.loan_count} loans in total`} />
    </ul>
  );
}

export interface BarRow {
  key: string;
  label: string;
  /** Bar length (display only). */
  value: number;
  /** Exact text printed beside the bar. */
  display: string;
}

/**
 * Horizontal bar list for one series (no legend needed: the title names it). Bars grow in on
 * first paint; each bar's value is printed beside it, and a toggle shows the same rows as a table.
 */
export function BarList({ title, rows, summary }: { title: string; rows: BarRow[]; summary: string }) {
  const id = useId();
  const [table, setTable] = useState(false);
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-[16px] border border-line bg-surface p-4 shadow-[var(--card-glow)] sm:p-5">
      <h2 id={`${id}-title`} className="card-title">
        {title}
      </h2>
      <div role="img" aria-label={summary} className="space-y-3">
        {rows.map((r, i) => (
          <div key={r.key} className="grid grid-cols-[minmax(5.5rem,auto)_1fr] items-center gap-x-3 gap-y-1 sm:grid-cols-[8rem_1fr_auto]">
            <span className="text-sm font-medium">{r.label}</span>
            <span className="relative h-3 overflow-hidden rounded-full bg-surface-raised ring-1 ring-line">
              <motion.span
                className="absolute inset-y-0 left-0 rounded-full bg-[var(--chart-bar)]"
                initial={{ width: 0 }}
                animate={{ width: max > 0 ? `${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%` : "0%" }}
                transition={{ delay: 0.15 + i * 0.06, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              />
            </span>
            <span className="col-span-2 text-right text-sm font-semibold tabular-nums sm:col-span-1">{r.display}</span>
          </div>
        ))}
      </div>
      <button type="button" className="btn-ghost btn-sm mt-3" aria-expanded={table} aria-controls={`${id}-table`} onClick={() => setTable((t) => !t)}>
        <Icon name={table ? "chart-column" : "table"} size={16} />
        {table ? "Hide data table" : "Show data table"}
      </button>
      <div id={`${id}-table`} hidden={!table} className="mt-2">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{title}</caption>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row" className="td text-left font-normal">
                  {r.label}
                </th>
                <td className="td text-right tabular-nums">{r.display}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const STATUS_LABELS: Record<LoanStatus, string> = { awaiting_payout: "Awaiting payout", payout_failed: "Payout failed", active: "Active", repaid: "Repaid" };
const STATUS_ORDER: LoanStatus[] = ["awaiting_payout", "payout_failed", "active", "repaid"];

export function overdueRows(figures: PortfolioFigures): BarRow[] {
  return (["1-7", "8-30", "31+"] as const).map((bucket) => {
    const b = figures.buckets.find((x) => x.bucket === bucket);
    const count = b?.count ?? 0;
    return { key: bucket, label: `${bucket} days`, value: displayNumber(b?.amount ?? 0), display: `${moneyIn(b?.amount ?? "0", figures.currency)} · ${count} loan${count === 1 ? "" : "s"}` };
  });
}

export function statusRows(portfolio: Portfolio): BarRow[] {
  return STATUS_ORDER.map((s) => {
    const n = portfolio.loans_by_status?.[s] ?? 0;
    return { key: s, label: STATUS_LABELS[s], value: n, display: String(n) };
  });
}

/** Overdue money by days late, and loans by status. */
export function PortfolioCharts({ portfolio, figures }: { portfolio: Portfolio; figures: PortfolioFigures }) {
  const overdue = overdueRows(figures);
  const status = statusRows(portfolio);
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <BarList title="Overdue by days late" rows={overdue} summary={`Overdue ${figures.currency} by days late: ${overdue.map((r) => `${r.label} ${r.display}`).join("; ")}.`} />
      <BarList title="Loans by status" rows={status} summary={`Loans by status: ${status.map((r) => `${r.label} ${r.display}`).join("; ")}.`} />
    </div>
  );
}

/** Buttons to pick the currency when the book holds more than one. */
function CurrencyPicker({ currencies, value, onChange }: { currencies: string[]; value: string; onChange: (c: string) => void }) {
  if (currencies.length < 2) return null;
  return (
    <div role="group" aria-label="Currency" className="inline-flex gap-1 rounded-full bg-surface p-1 ring-1 ring-line">
      {currencies.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={c === value}
          onClick={() => onChange(c)}
          className={`min-h-9 rounded-full px-3 text-sm font-semibold ${c === value ? "bg-brand-navy text-white dark:bg-brand-mint dark:text-brand-navy" : "text-text-muted hover:text-text"}`}
        >
          {c}
        </button>
      ))}
    </div>
  );
}

/** Portfolio block shared by Home and /portfolio: KPIs then charts, with its own loading and error. */
export function PortfolioSection({ load, onRetry, charts = true }: { load: PortfolioLoad; onRetry: () => void; charts?: boolean }) {
  const [currency, setCurrency] = useState<string | null>(null);
  if (load.kind === "loading") return <LoadingState label="Loading the portfolio…" rows={2} />;
  if (load.kind === "error") return <ErrorState error={load.error} onRetry={onRetry} title="Couldn't load the portfolio" />;
  const p = load.data;
  const figures = p.currencies.find((c) => c.currency === currency) ?? primaryFigures(p);
  if (!figures) {
    return <p className="rounded-[16px] border border-dashed border-line bg-surface p-6 text-center text-text-muted">No loans have been paid out yet. Figures appear after the first payout.</p>;
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-muted">
          As of <time dateTime={p.as_of}>{formatDateTime(p.as_of)}</time>
          {p.currencies.length < 2 ? ` · ${figures.currency}` : ""}
        </p>
        <CurrencyPicker currencies={p.currencies.map((c) => c.currency)} value={figures.currency} onChange={setCurrency} />
      </div>
      <PortfolioKpis portfolio={p} figures={figures} />
      {charts ? <PortfolioCharts portfolio={p} figures={figures} /> : null}
    </div>
  );
}

/** /portfolio: the loan book on its own page. */
export function PortfolioView() {
  const [load, reload] = usePortfolio(true);
  return (
    <>
      <PageHeader title="Portfolio" lead="The loan book: money lent, what is still owed, what came back and what is late." />
      {load ? <PortfolioSection load={load} onRetry={reload} /> : null}
    </>
  );
}
