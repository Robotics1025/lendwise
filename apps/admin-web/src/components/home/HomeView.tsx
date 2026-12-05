"use client";

import type { ApplicationView, OriginationMetrics, Portfolio } from "@lendwise/api-types";
import { ChevronRight, Clock, FileText, HandCoins, TriangleAlert, Wallet, WalletCards, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useBorrowerNames } from "@/components/BorrowerName";
import { ErrorState } from "@/components/app/ErrorState";
import { IconCircle, KpiCard, PageHeading, Panel, StatusPill, TABLE, plainMoney, shortMoney } from "@/components/lw/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { getMetrics, listApplications, type ApiFailure } from "@/lib/client-api";
import { applicationDisplayStatus } from "@/lib/display-status";
import { canReadPortfolio, getPortfolio, primaryFigures } from "@/lib/portfolio";
import { can } from "@/lib/roles";
import { canReadCustomers, canReadLoans, type LoanView } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

import { useMe } from "../shell/MeContext";

type Load<T> = { kind: "loading" } | { kind: "error"; error?: ApiFailure } | { kind: "loaded"; data: T };

const KAMPALA = "Africa/Kampala";
const hourIn = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, hour: "numeric", hour12: false });
const dayMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, day: "numeric", month: "short", year: "numeric" });

/** Kept for older callers: the time-of-day greeting. */
export function greeting(now: Date): string {
  const h = Number(hourIn.format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function useLoad<T>(enabled: boolean, fetcher: () => Promise<{ ok: true; data: T } | ApiFailure>): [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({ kind: "loading" });
  const run = useCallback(async () => {
    if (!enabled) return;
    setLoad({ kind: "loading" });
    const result = await fetcher();
    setLoad(result.ok ? { kind: "loaded", data: result.data } : { kind: "error", error: result });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  useEffect(() => {
    void run();
  }, [run]);
  return [load, () => void run()];
}

/**
 * Overview (Figma "LendWise / Overview"): four money cards, the last 7 days of applications
 * beside the loan breakdown, then what needs attention beside the most recent applications.
 */
export function HomeView() {
  const me = useMe();
  const readsApps = can(me.roles, "applications");
  const readsMoney = canReadPortfolio(me.roles);
  const readsLoans = canReadLoans(me.roles);
  const readsNames = canReadCustomers(me.roles);

  const [metrics] = useLoad<OriginationMetrics>(readsApps, getMetrics);
  const [book, reloadBook] = useLoad<Portfolio>(readsMoney, getPortfolio);
  const [recent] = useLoad<ApplicationView[]>(readsApps, async () => {
    const r = await listApplications({ limit: 3 });
    return r.ok ? { ok: true, data: Array.isArray(r.data?.items) ? r.data.items : [] } : r;
  });
  const [loans] = useLoad<LoanView[]>(readsLoans, () => listLoans({ limit: 100 }));

  const first = (me.display_name ?? "").trim().split(/\s+/)[0];
  const figures = book.kind === "loaded" ? primaryFigures(book.data) : null;
  const currency = figures?.currency ?? "UGX";
  const money = (pick: (f: NonNullable<typeof figures>) => string) => (book.kind === "loaded" ? shortMoney(figures ? pick(figures) : 0, currency) : book.kind === "error" ? "—" : null);

  return (
    <>
      <PageHeading title="Overview" description={`Welcome back${first ? `, ${first}` : ""}. Here's how your loans are performing.`} />
      <div className="grid gap-8">
        {readsMoney ? (
          book.kind === "error" && book.error ? (
            <ErrorState error={book.error} onRetry={reloadBook} title="Couldn't load the money figures" />
          ) : (
            <section aria-label="Financial summary" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard featured icon={Wallet} label="Total money lent" value={money((f) => f.disbursed_total)} />
              <KpiCard icon={WalletCards} label="Outstanding balance" value={money((f) => f.outstanding_balance)} />
              <KpiCard icon={HandCoins} label="Total repaid" value={money((f) => f.repaid_total)} />
              <KpiCard icon={Clock} label="Overdue amount" value={money((f) => f.overdue_amount)} />
            </section>
          )
        ) : null}

        {readsApps || readsMoney ? (
          <div className="grid gap-6 xl:grid-cols-[600fr_408fr]">
            {readsApps ? <ApplicationsChart metrics={metrics.kind === "loaded" ? metrics.data : null} /> : null}
            {readsMoney ? <LoanBreakdown book={book.kind === "loaded" ? book.data : null} /> : null}
          </div>
        ) : null}

        {readsApps ? (
          <div className="grid gap-6 xl:grid-cols-[328fr_680fr]">
            <NeedsAttention metrics={metrics.kind === "loaded" ? metrics.data : null} overdue={figures ? figures.overdue_count : book.kind === "loading" ? null : 0} />
            <RecentApplications apps={recent} loans={loans.kind === "loaded" ? loans.data : []} readsNames={readsNames} />
          </div>
        ) : null}
      </div>
    </>
  );
}

// --- Loan applications chart --------------------------------------------------------------------

function ApplicationsChart({ metrics }: { metrics: OriginationMetrics | null }) {
  const days = (metrics?.submitted_per_day ?? []).slice(-7);
  const top = Math.max(30, Math.ceil(Math.max(0, ...days.map((d) => d.count)) / 10) * 10);
  const ticks = [top, (top * 2) / 3, top / 3, 0].map((t) => Math.round(t));
  const W = 520;
  const H = 168;
  const x = (i: number) => (days.length > 1 ? (i / (days.length - 1)) * W : W / 2);
  const y = (n: number) => H - (n / top) * H;
  const line = days.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.count).toFixed(1)}`).join(" ");
  const area = days.length ? `${line} L${x(days.length - 1)},${H} L${x(0)},${H} Z` : "";
  return (
    <Panel title="Loan applications" labelledBy="apps-chart" action={<span className="text-xs text-muted-foreground">Last 7 days</span>} className="min-h-[360px]">
      {metrics === null ? (
        <Skeleton className="h-[248px] w-full" />
      ) : (
        <figure className="grid grid-cols-[24px_1fr] gap-x-2">
          <div aria-hidden="true" className="flex h-[200px] flex-col justify-between text-[11px] text-muted-foreground">
            {ticks.map((t) => (
              <span key={t} className="leading-none">
                {t}
              </span>
            ))}
          </div>
          <div className="relative h-[200px]">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
              {ticks.map((t) => (
                <span key={t} className="h-px bg-muted" />
              ))}
            </div>
            <svg
              role="img"
              aria-label={`Applications each day: ${days.map((d) => `${dayMonth.format(new Date(d.date))} ${d.count}`).join(", ")}.`}
              viewBox={`-4 -4 ${W + 8} ${H + 8}`}
              preserveAspectRatio="none"
              className="absolute inset-x-0 top-[16px] h-[168px] w-full overflow-visible"
            >
              <defs>
                <linearGradient id="apps-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#5954ff" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#5954ff" stopOpacity="0" />
                </linearGradient>
              </defs>
              {area ? <path d={area} fill="url(#apps-fill)" /> : null}
              {line ? <path d={line} fill="none" stroke="#5954ff" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" /> : null}
            </svg>
          </div>
          <span />
          <figcaption aria-hidden="true" className="mt-3 flex justify-between text-[11px] text-muted-foreground">
            {days.map((d) => (
              <span key={d.date}>{dayMonth.format(new Date(d.date))}</span>
            ))}
          </figcaption>
        </figure>
      )}
    </Panel>
  );
}

// --- Loan breakdown donut -----------------------------------------------------------------------

const BREAKDOWN = [
  { key: "active", label: "Active", color: "#5954ff" },
  { key: "repaid", label: "Repaid", color: "#16b364" },
  { key: "awaiting_payout", label: "Awaiting payout", color: "#bebbff" },
  { key: "payout_failed", label: "Payout failed", color: "#f97066" },
] as const;

function LoanBreakdown({ book }: { book: Portfolio | null }) {
  const counts = BREAKDOWN.map((b) => ({ ...b, n: book?.loans_by_status?.[b.key] ?? 0 }));
  const total = counts.reduce((s, c) => s + c.n, 0);
  const R = 70;
  const C = 2 * Math.PI * R;
  const arcs = counts.reduce<{ key: string; color: string; len: number; at: number }[]>((out, c) => {
    const at = out.length ? out[out.length - 1].at + out[out.length - 1].len : 0;
    return [...out, { key: c.key, color: c.color, len: total > 0 ? (c.n / total) * C : 0, at }];
  }, []);
  return (
    <Panel title="Loan breakdown" labelledBy="loan-breakdown" className="min-h-[360px]">
      {book === null ? (
        <Skeleton className="h-[220px] w-full" />
      ) : (
        <div className="flex flex-wrap items-center gap-5">
          <div className="relative size-[180px] shrink-0">
            <svg viewBox="0 0 180 180" className="size-full -rotate-90" aria-hidden="true">
              <circle cx="90" cy="90" r={R} fill="none" stroke="#f3f4f6" strokeWidth="22" />
              {arcs.map((a) =>
                a.len > 0 ? <circle key={a.key} cx="90" cy="90" r={R} fill="none" stroke={a.color} strokeWidth="22" strokeDasharray={`${a.len} ${C - a.len}`} strokeDashoffset={-a.at} /> : null,
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold text-foreground tabular-nums">{total}</span>
              <span className="text-[11px] text-muted-foreground">Total loans</span>
            </div>
          </div>
          <ul className={cn("grid min-w-[168px] flex-1 gap-2", total === 0 && "opacity-40")}>
            {counts.map((c) => (
              <li key={c.key} className="flex h-[23px] items-center gap-2 text-xs">
                <span aria-hidden="true" className="size-3.5 rounded-full" style={{ background: c.color }} />
                <span className="flex-1 text-muted-foreground">{c.label}</span>
                <span className="font-semibold text-foreground tabular-nums">{c.n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

// --- Needs attention ----------------------------------------------------------------------------

function AttentionItem({ icon, label, count, href }: { icon: LucideIcon; label: string; count: number | null; href: string }) {
  return (
    <li>
      <Link href={href} className="relative flex h-[72px] items-center gap-2 rounded-lg bg-background px-3 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
        <IconCircle icon={icon} size="lg" />
        <span className="flex-1 text-xs font-medium text-foreground">{label}</span>
        {count === null ? <Skeleton className="h-5 w-8" /> : <span className="text-base font-bold text-primary tabular-nums">{count}</span>}
        <ChevronRight aria-hidden="true" className="absolute right-3 top-2.5 size-3 text-foreground" />
      </Link>
    </li>
  );
}

function NeedsAttention({ metrics, overdue }: { metrics: OriginationMetrics | null; overdue: number | null }) {
  return (
    <Panel title="Needs attention" labelledBy="needs-attention">
      <ul className="grid gap-4">
        <AttentionItem icon={FileText} label="Open applications" count={metrics?.open_applications ?? null} href="/requests" />
        <AttentionItem icon={Clock} label="Delayed applications" count={metrics?.sla_breaches ?? null} href="/requests?view=late" />
        <AttentionItem icon={TriangleAlert} label="Overdue loans" count={overdue} href="/loans?status=overdue" />
      </ul>
    </Panel>
  );
}

// --- Recent applications ------------------------------------------------------------------------

function RecentApplications({ apps, loans, readsNames }: { apps: Load<ApplicationView[]>; loans: LoanView[]; readsNames: boolean }) {
  const items = apps.kind === "loaded" ? apps.data : [];
  const names = useBorrowerNames(
    items.map((a) => a.borrower_id),
    readsNames,
  );
  const byId = new Map(loans.map((l) => [l.id, l]));
  return (
    <Panel
      title="Recent applications"
      labelledBy="recent-apps"
      action={
        <Link href="/requests" className="text-xs font-medium text-primary hover:underline">
          View all <span className="sr-only">applications</span>
        </Link>
      }
    >
      <div className="overflow-x-auto">
        <table className={TABLE.table}>
          <thead>
            <tr>
              <th scope="col" className={TABLE.th}>
                Applicant
              </th>
              <th scope="col" className={TABLE.th}>
                Date
              </th>
              <th scope="col" className={TABLE.th}>
                Amount (UGX)
              </th>
              <th scope="col" className={TABLE.th}>
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {apps.kind === "loading" ? (
              [0, 1, 2].map((i) => (
                <tr key={i}>
                  <td colSpan={4} className={TABLE.td}>
                    <Skeleton className="h-5 w-full" />
                  </td>
                </tr>
              ))
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className={cn(TABLE.td, "text-center text-muted-foreground")}>
                  {apps.kind === "error" ? "Couldn't load applications." : "No applications yet."}
                </td>
              </tr>
            ) : (
              items.map((a) => (
                <tr key={a.id}>
                  <td className={cn(TABLE.td, "font-medium")}>
                    <Link href={`/requests/applications/${encodeURIComponent(a.id)}`} className="flex items-center gap-2 hover:underline">
                      <span aria-hidden="true" className="size-6 shrink-0 rounded-full bg-[#bebbff]" />
                      {names[a.borrower_id] ?? "Customer"}
                    </Link>
                  </td>
                  <td className={TABLE.td}>{dayMonthYear.format(new Date(a.submitted_at))}</td>
                  <td className={cn(TABLE.td, "tabular-nums")}>{plainMoney(a.amount)}</td>
                  <td className={TABLE.td}>
                    <StatusPill status={applicationDisplayStatus(a.status, byId.get(a.id))} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
