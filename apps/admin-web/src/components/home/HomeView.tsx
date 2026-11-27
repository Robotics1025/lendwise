"use client";

import type { ApplicationView, IdentityReview, OriginationMetrics, Portfolio, StaffSupportTicket } from "@lendwise/api-types";
import { ChartColumn, ChevronRight, CircleAlert, IdCard, Inbox, MessagesSquare, TriangleAlert, UserRoundSearch, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";

import type { ActivityItem } from "@/components/app/ActivityTimeline";
import { ErrorState } from "@/components/app/ErrorState";
import { PageHeader } from "@/components/app/PageHeader";
import type { StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getMetrics, listApplications, listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import { money } from "@/lib/format";
import { linksFor } from "@/lib/nav";
import { canReadPortfolio, getPortfolio, moneyIn, primaryFigures } from "@/lib/portfolio";
import { can } from "@/lib/roles";
import { canReadLoans, canReleasePayouts } from "@/lib/servicing";
import { ago, canAnswerSupport, canReadSupport, listTickets } from "@/lib/support";
import { cn } from "@/lib/utils";

import { useMe } from "../shell/MeContext";
import { badgeText } from "../shell/NavCounts";

type Load<T> = { kind: "loading" } | { kind: "error"; error?: ApiFailure } | { kind: "loaded"; data: T };
/** A first page of a list: its items and whether the backend has more. */
type Listed<T> = { items: T[]; more: boolean };

const KAMPALA = "Africa/Kampala";
const hourIn = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, hour: "numeric", hour12: false });
const dayMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function greeting(now: Date): string {
  const h = Number(hourIn.format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const percentOf = (part: string, whole: string) => {
  const w = Number(whole);
  return w > 0 ? Math.round((Number(part) / w) * 100) : null;
};

/** "UGX 125M": short enough for a stat card; the full figure is in the card's accessible name. */
const short = (amount: string, currency: string) => `${currency} ${compact.format(Number(amount))}`;

function useLoad<T>(enabled: boolean, fetcher: () => Promise<{ ok: true; data: T } | ApiFailure>): [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({ kind: "loading" });
  const run = useCallback(async () => {
    if (!enabled) return;
    setLoad({ kind: "loading" });
    const result = await fetcher();
    setLoad(result.ok ? { kind: "loaded", data: result.data } : { kind: "error", error: result });
    // The fetcher is a module-level call; `enabled` is the only input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  useEffect(() => {
    void run();
  }, [run]);
  return [load, () => void run()];
}

const listed = <T,>(page: { items: T[]; next_cursor: string | null }): Listed<T> => ({ items: Array.isArray(page?.items) ? page.items : [], more: page?.next_cursor != null });

const CARD = "rounded-2xl border border-border bg-card shadow-soft";

/**
 * Home, laid out like the reference admin dashboard (skill: admin-console-patterns, "Dashboard"):
 * "Overview" with a greeting, a row of up to five stat cards (only one, the work that needs
 * attention most, is outlined in the accent), then a wide chart of new requests next to a donut of
 * loans by state and a Quick actions card. The latest activity sits under the chart. Every block
 * shows only to roles that may see it, and only with figures the API returns.
 */
export function HomeView() {
  const me = useMe();
  const decidesLoans = can(me.roles, "decideApplications");
  const readsApps = can(me.roles, "applications");
  const checksIds = can(me.roles, "decideIdentity");
  const answersChats = canAnswerSupport(me.roles);
  const readsChats = canReadSupport(me.roles);
  const sendsMoney = canReleasePayouts(me.roles);
  const readsMoney = canReadPortfolio(me.roles);
  const readsLoans = canReadLoans(me.roles);

  const [now] = useState(() => new Date());
  const [metrics] = useLoad<OriginationMetrics>(readsApps, getMetrics);
  const [apps] = useLoad<Listed<ApplicationView>>(readsApps, async () => {
    const r = await listApplications({ status: "submitted,in_review", limit: 50 });
    return r.ok ? { ok: true, data: listed(r.data) } : r;
  });
  const [ids] = useLoad<Listed<IdentityReview>>(checksIds, async () => {
    const r = await listIdentityReviews("pending");
    return r.ok ? { ok: true, data: listed(r.data) } : r;
  });
  const [chats] = useLoad<Listed<StaffSupportTicket>>(readsChats, async () => {
    const r = await listTickets("open", null, 100);
    return r.ok ? { ok: true, data: listed(r.data) } : r;
  });
  const [book, reloadBook] = useLoad<Portfolio>(readsMoney || sendsMoney, getPortfolio);

  const first = (me.display_name ?? "").trim().split(/\s+/)[0];
  const stats = statCards({ decidesLoans, readsApps, checksIds, answersChats, sendsMoney, readsMoney, metrics, ids, chats, book });
  const actions = quickActions({ decidesLoans, checksIds, answersChats, sendsMoney, readsLoans, readsMoney, book });
  const activity = latest({ apps, ids, chats });
  const showLatest = readsApps || checksIds || readsChats;
  const perDay = metrics.kind === "loaded" ? metrics.data.submitted_per_day : [];
  const viewAll = readsApps ? { href: "/requests", what: "requests" } : checksIds ? { href: "/requests?tab=id-checks", what: "ID checks" } : { href: "/chats", what: "chats" };

  const left = perDay.length || showLatest;
  const right = readsMoney || actions.length > 0;

  return (
    <>
      <PageHeader title="Overview" description={`${greeting(now)}${first ? `, ${first}` : ""}. Here's what's happening today.`} />

      <div className="grid min-w-0 gap-6">
        {stats.length ? (
          <section aria-labelledby="stats-heading">
            <h2 id="stats-heading" className="sr-only">
              At a glance
            </h2>
            <ul className={cn("grid gap-4 sm:grid-cols-2", STAT_COLUMNS[stats.length])}>
              {stats.map((s, i) => (
                <StatCard key={s.key} stat={s} index={i} />
              ))}
            </ul>
          </section>
        ) : null}

        {left || right ? (
          <div className={cn("grid items-start gap-6", left && right && "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
            {left ? (
              <div className="grid min-w-0 gap-6">
                {perDay.length ? <RequestsChart perDay={perDay} /> : null}
                {showLatest ? (
                  <section aria-labelledby="latest-heading" className={cn(CARD, "overflow-hidden")}>
                    <div className="flex items-baseline justify-between gap-3 px-6 pt-5 pb-3">
                      <div>
                        <h2 id="latest-heading" className="text-lg font-bold tracking-tight text-foreground">
                          Latest
                        </h2>
                        <p className="text-sm text-muted-foreground">New requests, ID checks and chats</p>
                      </div>
                      <Link
                        href={viewAll.href}
                        className="shrink-0 rounded-md text-sm font-medium text-brand-deep underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring dark:text-primary"
                      >
                        View all <span className="sr-only">{viewAll.what}</span>
                      </Link>
                    </div>
                    {apps.kind === "loading" && readsApps ? (
                      <div className="grid gap-3 px-6 pb-5" role="status">
                        <span className="sr-only">Loading…</span>
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                      </div>
                    ) : (
                      <LatestList items={activity} now={now} />
                    )}
                  </section>
                ) : null}
              </div>
            ) : null}
            {right ? (
              <div className="grid min-w-0 content-start gap-6">
                {readsMoney ? (
                  book.kind === "error" && book.error ? (
                    <ErrorState error={book.error} onRetry={reloadBook} title="Couldn't load the money figures" />
                  ) : (
                    <LoanStates book={book.kind === "loaded" ? book.data : null} readsLoans={readsLoans} />
                  )
                ) : null}
                {actions.length ? <QuickActions actions={actions} /> : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {!stats.length && !readsMoney ? <NothingHere /> : null}
      </div>
    </>
  );
}

// --- Stat cards -------------------------------------------------------------------------------

type Chip = { text: string; tone: "success" | "danger" | "neutral" };
interface Stat {
  key: string;
  label: string;
  /** null while loading; "error" when the figure could not be loaded. */
  value: string | null | "error";
  /** Read out instead of `value` when the card shows a shortened figure. */
  spoken?: string;
  chip?: Chip;
  href?: string;
  /** Work waiting on this person: a candidate for the one accent-outlined card. */
  work?: boolean;
  urgent?: boolean;
}

const STAT_COLUMNS: Record<number, string> = { 1: "", 2: "", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-3 xl:grid-cols-5" };

const CHIP: Record<Chip["tone"], string> = {
  success: "bg-status-success-bg text-status-success",
  danger: "bg-status-danger-bg text-status-danger",
  neutral: "text-muted-foreground",
};

function StatCard({ stat, index }: { stat: Stat; index: number }) {
  const loud = stat.urgent ?? false;
  const value = stat.value;
  const body = (
    <>
      <h3 className={cn("max-w-[9rem] text-sm leading-snug", loud ? "font-semibold text-brand-deep dark:text-primary" : "text-muted-foreground")}>{stat.label}</h3>
      <div className="mt-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-3">
        {value === null ? (
          <Skeleton className="h-7 w-14" />
        ) : value === "error" ? (
          <span className="text-sm font-medium text-muted-foreground">Not available</span>
        ) : (
          <span className={cn("text-2xl font-bold tracking-tight tabular-nums", loud ? "text-brand-deep dark:text-primary" : "text-foreground")}>
            {stat.spoken ? (
              <>
                <span aria-hidden="true">{value}</span>
                <span className="sr-only">{stat.spoken}</span>
              </>
            ) : (
              value
            )}
          </span>
        )}
        {loud ? <CircleAlert aria-hidden="true" className="size-5 text-brand-deep dark:text-primary" /> : null}
        {stat.chip && value !== null && value !== "error" ? (
          <span className={cn("rounded-full text-[11px] font-bold", stat.chip.tone === "neutral" ? "" : "px-2 py-0.5", CHIP[stat.chip.tone])}>{stat.chip.text}</span>
        ) : null}
      </div>
    </>
  );
  const box = cn(
    CARD,
    "flex min-h-32 flex-col p-5 transition-colors",
    loud && "border-2 border-primary/70 bg-accent/40 dark:bg-accent/20",
    stat.href && "hover:border-primary/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
  );
  return (
    <li data-slot="stat-card" className="lw-rise grid" style={{ "--i": index } as CSSProperties}>
      {stat.href ? (
        <Link href={stat.href} className={box}>
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

const valueOf = <T,>(load: Load<T>, pick: (data: T) => string): string | null | "error" => (load.kind === "loaded" ? pick(load.data) : load.kind === "error" ? "error" : null);

/** Up to five stat cards: the work this person can do first, then the money. */
function statCards(o: {
  decidesLoans: boolean;
  readsApps: boolean;
  checksIds: boolean;
  answersChats: boolean;
  sendsMoney: boolean;
  readsMoney: boolean;
  metrics: Load<OriginationMetrics>;
  ids: Load<Listed<IdentityReview>>;
  chats: Load<Listed<StaffSupportTicket>>;
  book: Load<Portfolio>;
}): Stat[] {
  const out: Stat[] = [];
  const m = o.metrics.kind === "loaded" ? o.metrics.data : null;
  const b = o.book.kind === "loaded" ? o.book.data : null;
  const f = b ? primaryFigures(b) : null;

  if (o.decidesLoans || o.readsApps) {
    const late = m?.sla_breaches ?? 0;
    out.push({
      key: "loans",
      label: o.decidesLoans ? "Loans to approve" : "Open requests",
      value: valueOf(o.metrics, (d) => `${d.open_applications}`),
      chip: m ? (late > 0 ? { text: `${late} late`, tone: "danger" } : { text: "On time", tone: "neutral" }) : undefined,
      href: "/requests?view=open",
      work: o.decidesLoans && (m?.open_applications ?? 0) > 0,
    });
  }
  if (o.checksIds) {
    out.push({
      key: "ids",
      label: "IDs to check",
      value: valueOf(o.ids, (l) => badgeText(l.items.length, l.more)),
      href: "/requests?tab=id-checks&status=pending",
      work: o.ids.kind === "loaded" && o.ids.data.items.length > 0,
    });
  }
  if (o.answersChats) {
    const unread = o.chats.kind === "loaded" ? o.chats.data.items.filter((t) => t.staff_unread_count > 0).length : 0;
    out.push({
      key: "chats",
      label: "Chats to answer",
      value: valueOf(o.chats, (l) => badgeText(l.items.length, l.more)),
      chip: o.chats.kind === "loaded" ? (unread > 0 ? { text: `${unread} new`, tone: "success" } : { text: "Stable", tone: "neutral" }) : undefined,
      href: "/chats?status=open",
      work: o.chats.kind === "loaded" && o.chats.data.items.length > 0,
    });
  }
  if (o.sendsMoney) {
    const failed = b?.loans_by_status?.payout_failed ?? 0;
    out.push({
      key: "money-not-sent",
      label: "Money not sent",
      value: valueOf(o.book, (p) => `${p.loans_by_status?.payout_failed ?? 0}`),
      href: "/loans?status=payout_failed",
      work: failed > 0,
    });
  }
  if (o.readsMoney) {
    const back = f ? percentOf(f.repaid_total, f.disbursed_total) : null;
    out.push({
      key: "lent",
      label: "Lent out",
      value: f ? short(f.disbursed_total, f.currency) : o.book.kind === "loaded" ? "0" : valueOf(o.book, () => ""),
      spoken: f ? moneyIn(f.disbursed_total, f.currency) : undefined,
      chip: back !== null ? { text: `${back}% back`, tone: "success" } : undefined,
      href: "/loans",
    });
    out.push({
      key: "owed",
      label: "Still owed",
      value: f ? short(f.outstanding_balance, f.currency) : o.book.kind === "loaded" ? "0" : valueOf(o.book, () => ""),
      spoken: f ? moneyIn(f.outstanding_balance, f.currency) : undefined,
      chip: b ? { text: `${b.loans_by_status?.active ?? 0} loans`, tone: "neutral" } : undefined,
      href: "/loans",
    });
    out.push({
      key: "late",
      label: "Paid late",
      value: f ? short(f.overdue_amount, f.currency) : o.book.kind === "loaded" ? "0" : valueOf(o.book, () => ""),
      spoken: f ? moneyIn(f.overdue_amount, f.currency) : undefined,
      chip: f ? (f.overdue_count > 0 ? { text: f.overdue_count === 1 ? "1 person" : `${f.overdue_count} people`, tone: "danger" } : { text: "Nobody", tone: "success" }) : undefined,
      href: "/loans?status=overdue",
    });
  }

  const shown = out.slice(0, 5);
  // Only one card is loud: failed payouts first, then late requests, then the first queue with work.
  const failedPayouts = shown.find((s) => s.key === "money-not-sent" && s.work);
  const lateRequests = (m?.sla_breaches ?? 0) > 0 && o.decidesLoans ? shown.find((s) => s.key === "loans") : undefined;
  const loud = failedPayouts ?? lateRequests ?? shown.find((s) => s.work);
  return shown.map((s) => ({ ...s, urgent: s === loud }));
}

// --- Chart --------------------------------------------------------------------------------------

const W = 600;
const H = 220;

/** A smooth line through the points (Catmull-Rom turned into cubic Béziers). */
function smooth(points: [number, number][]): string {
  if (points.length === 1) return `M0,${points[0][1]} L${W},${points[0][1]}`;
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i - 1] ?? points[i];
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const [x3, y3] = points[i + 2] ?? points[i + 1];
    const c1 = [x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6];
    const c2 = [x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6];
    d += ` C${c1[0]},${Math.min(H, c1[1])} ${c2[0]},${Math.min(H, c2[1])} ${x2},${y2}`;
  }
  return d;
}

function RequestsChart({ perDay }: { perDay: OriginationMetrics["submitted_per_day"] }) {
  const total = perDay.reduce((sum, d) => sum + d.count, 0);
  const max = Math.max(1, ...perDay.map((d) => d.count));
  const step = perDay.length > 1 ? W / (perDay.length - 1) : 0;
  const points = perDay.map((d, i): [number, number] => [i * step, H - (d.count / max) * (H - 16) - 2]);
  const line = smooth(points);
  const area = `${line} L${W},${H} L0,${H} Z`;
  // Six labels at most along the bottom, evenly spread.
  const every = Math.max(1, Math.ceil(perDay.length / 6));
  const ticks = perDay.map((d, i) => ({ d, i })).filter(({ i }) => i % every === 0 || i === perDay.length - 1);
  return (
    <section aria-labelledby="per-day-heading" className={cn(CARD, "p-6")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="per-day-heading" className="text-lg font-bold tracking-tight text-foreground">
            New loan requests
          </h2>
          <p className="text-sm text-muted-foreground">
            {total} in the last {perDay.length} days
          </p>
        </div>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-chart-1" />
          Requests
        </span>
      </div>
      <figure className="mt-6">
        <svg
          role="img"
          aria-label={`New loan requests per day, ${perDay.map((d) => `${dayMonth.format(new Date(d.date))} ${d.count}`).join(", ")}.`}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-56 w-full overflow-visible text-chart-1"
        >
          <defs>
            <linearGradient id="requests-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={area} fill="url(#requests-fill)" />
          <path d={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <figcaption className="sr-only">New loan requests per day</figcaption>
        <div aria-hidden="true" className="relative mt-3 h-4 text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
          {ticks.map(({ d, i }) => (
            <span
              key={d.date}
              className="absolute top-0 whitespace-nowrap"
              style={{ left: `${perDay.length > 1 ? (i / (perDay.length - 1)) * 100 : 50}%`, transform: i === 0 ? "none" : i === perDay.length - 1 ? "translateX(-100%)" : "translateX(-50%)" }}
            >
              {dayMonth.format(new Date(d.date))}
            </span>
          ))}
        </div>
      </figure>
    </section>
  );
}

// --- Loans by state (donut) ---------------------------------------------------------------------

const PARTS: { key: "repaying" | "repaid" | "late" | "sending" | "failed"; label: string; dot: string; stroke: string }[] = [
  { key: "repaying", label: "Repaying", dot: "bg-chart-1", stroke: "stroke-chart-1" },
  { key: "repaid", label: "Paid off", dot: "bg-foreground", stroke: "stroke-foreground" },
  { key: "late", label: "Late", dot: "bg-status-danger", stroke: "stroke-status-danger" },
  { key: "sending", label: "Money being sent", dot: "bg-chart-4", stroke: "stroke-chart-4" },
  { key: "failed", label: "Money not sent", dot: "bg-status-warning", stroke: "stroke-status-warning" },
];

/** Loans by state. Late loans are counted apart from repaying ones. */
export function loanParts(book: Portfolio): { key: (typeof PARTS)[number]["key"]; label: string; dot: string; stroke: string; count: number }[] {
  const s: Partial<Portfolio["loans_by_status"]> = book.loans_by_status ?? {};
  const late = book.currencies.reduce((sum, c) => sum + c.overdue_count, 0);
  const counts = { repaying: Math.max(0, (s.active ?? 0) - late), repaid: s.repaid ?? 0, late, sending: s.awaiting_payout ?? 0, failed: s.payout_failed ?? 0 };
  // "Money being sent" only shows when there is some; the four main states always show.
  return PARTS.map((p) => ({ ...p, count: counts[p.key] })).filter((p) => p.key !== "sending" || p.count > 0);
}

function LoanStates({ book, readsLoans }: { book: Portfolio | null; readsLoans: boolean }) {
  const parts = book ? loanParts(book) : [];
  const total = parts.reduce((sum, p) => sum + p.count, 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  const GAP = total > 0 && parts.filter((p) => p.count > 0).length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <section aria-labelledby="states-heading" className={cn(CARD, "p-6")}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="states-heading" className="text-lg font-bold tracking-tight text-foreground">
          Loans by state
        </h2>
        {readsLoans ? (
          <Link
            href="/loans"
            className="shrink-0 rounded-md text-sm font-medium text-brand-deep underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring dark:text-primary"
          >
            View all loans
          </Link>
        ) : null}
      </div>
      {book ? (
        <div className="mt-5 flex flex-wrap items-center gap-6">
          <div className="relative size-32 shrink-0">
            <svg role="img" aria-label={`Loans by state: ${parts.map((p) => `${p.label} ${p.count}`).join(", ")}.`} viewBox="0 0 100 100" className="size-full -rotate-90">
              <circle cx="50" cy="50" r={R} fill="none" strokeWidth="9" className="stroke-muted" />
              {total > 0
                ? parts
                    .filter((p) => p.count > 0)
                    .map((p) => {
                      const len = (p.count / total) * C;
                      const el = (
                        <circle
                          key={p.key}
                          cx="50"
                          cy="50"
                          r={R}
                          fill="none"
                          strokeWidth="9"
                          strokeLinecap="round"
                          className={p.stroke}
                          strokeDasharray={`${Math.max(0.01, len - GAP)} ${C}`}
                          strokeDashoffset={-offset}
                        />
                      );
                      offset += len;
                      return el;
                    })
                : null}
            </svg>
            <div aria-hidden="true" className="absolute inset-0 grid place-content-center text-center">
              <span className="text-xl font-bold tabular-nums text-foreground">{total.toLocaleString("en")}</span>
              <span className="text-[9px] font-bold tracking-widest text-muted-foreground uppercase">Total</span>
            </div>
          </div>
          <ul className="grid min-w-0 flex-1 gap-2.5">
            {parts.map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2.5 text-muted-foreground">
                  <span aria-hidden="true" className={cn("size-2.5 rounded-full", p.dot)} />
                  {p.label}
                </span>
                <span className="font-bold tabular-nums text-foreground">{total > 0 ? `${Math.round((p.count / total) * 100)}%` : "0%"}</span>
                <span className="sr-only">, {p.count} loans</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-5 flex items-center gap-6" role="status">
          <span className="sr-only">Loading…</span>
          <Skeleton className="size-32 rounded-full" />
          <Skeleton className="h-24 flex-1" />
        </div>
      )}
    </section>
  );
}

// --- Quick actions ------------------------------------------------------------------------------

type Action = { href: string; label: string; icon: LucideIcon };

function quickActions(o: { decidesLoans: boolean; checksIds: boolean; answersChats: boolean; sendsMoney: boolean; readsLoans: boolean; readsMoney: boolean; book: Load<Portfolio> }): Action[] {
  const out: Action[] = [];
  if (o.decidesLoans) out.push({ href: "/requests?view=open", label: "Review loan requests", icon: Inbox });
  if (o.checksIds) out.push({ href: "/requests?tab=id-checks&status=pending", label: "Check new IDs", icon: IdCard });
  if (o.sendsMoney && o.book.kind === "loaded" && (o.book.data.loans_by_status?.payout_failed ?? 0) > 0)
    out.push({ href: "/loans?status=payout_failed", label: "Resend failed payouts", icon: TriangleAlert });
  if (o.answersChats) out.push({ href: "/chats?status=open", label: "Answer chats", icon: MessagesSquare });
  if (o.readsLoans) out.push({ href: "/loans?status=overdue", label: "Call late payers", icon: UserRoundSearch });
  if (o.readsMoney) out.push({ href: "/settings/reports", label: "Open reports", icon: ChartColumn });
  return out.slice(0, 4);
}

function QuickActions({ actions }: { actions: Action[] }) {
  return (
    <section aria-labelledby="actions-heading" className={cn(CARD, "p-6")}>
      <h2 id="actions-heading" className="text-lg font-bold tracking-tight text-foreground">
        Quick actions
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Shortcuts to your daily work</p>
      <ul className="mt-5 grid gap-3">
        {actions.map((a) => {
          const Icon = a.icon;
          return (
            <li key={a.href}>
              <Link
                href={a.href}
                className="group flex items-center gap-3 rounded-xl border border-border px-4 py-3.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/60 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                <Icon aria-hidden="true" className="size-5 shrink-0 text-brand-deep dark:text-primary" />
                <span className="flex-1">{a.label}</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// --- Latest -------------------------------------------------------------------------------------

const TONE: Record<StatusTone, string> = {
  success: "bg-status-success-bg text-status-success",
  warning: "bg-status-warning-bg text-status-warning",
  danger: "bg-status-danger-bg text-status-danger",
  info: "bg-status-info-bg text-status-info",
  neutral: "bg-status-neutral-bg text-status-neutral",
};

function LatestList({ items, now }: { items: ActivityItem[]; now: Date }) {
  if (!items.length) return <p className="px-6 pb-6 text-sm text-muted-foreground">Nothing new is waiting.</p>;
  return (
    <ul className="divide-y divide-border border-t border-border">
      {items.map((item) => {
        const Icon = item.icon;
        const body: ReactNode = (
          <>
            <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", TONE[item.tone ?? "neutral"])}>
              <Icon className="size-4" />
            </span>
            <span className="grid min-w-0 flex-1">
              <span className="truncate text-sm font-medium text-foreground">{item.title}</span>
              {item.detail ? <span className="truncate text-xs text-muted-foreground">{item.detail}</span> : null}
            </span>
            <time dateTime={item.at} className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {ago(item.at, now)}
            </time>
          </>
        );
        return (
          <li key={item.id}>
            {item.href ? (
              <Link
                href={item.href}
                className="flex items-center gap-3 px-6 py-3 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring"
              >
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-3 px-6 py-3">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The newest requests, ID checks and chats, as one list (at most six entries). */
function latest(o: { apps: Load<Listed<ApplicationView>>; ids: Load<Listed<IdentityReview>>; chats: Load<Listed<StaffSupportTicket>> }): ActivityItem[] {
  const items: ActivityItem[] = [];
  if (o.apps.kind === "loaded") {
    for (const a of o.apps.data.items) {
      items.push({
        id: `app-${a.id}`,
        at: a.submitted_at,
        title: "New loan request",
        detail: `${a.id}, ${money(a.amount)}`,
        href: `/requests/applications/${encodeURIComponent(a.id)}`,
        icon: Inbox,
        tone: "info",
      });
    }
  }
  if (o.ids.kind === "loaded") {
    for (const r of o.ids.data.items) {
      if (!r.submitted_at) continue;
      items.push({
        id: `id-${r.account_id}`,
        at: r.submitted_at,
        title: "ID sent for checking",
        detail: r.full_name ?? undefined,
        href: `/requests/id-checks/${encodeURIComponent(r.account_id)}`,
        icon: IdCard,
        tone: "warning",
      });
    }
  }
  if (o.chats.kind === "loaded") {
    for (const t of o.chats.data.items) {
      if (!t.updated_at) continue;
      items.push({
        id: `chat-${t.id}`,
        at: t.updated_at,
        title: t.staff_unread_count > 0 ? "New chat message" : "Chat waiting",
        detail: t.subject,
        href: `/chats/${encodeURIComponent(t.id)}`,
        icon: MessagesSquare,
        tone: t.staff_unread_count > 0 ? "success" : "neutral",
      });
    }
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
}

/** For roles with no queue and no money figures (levels managers and approvers): point at their pages. */
function NothingHere() {
  const me = useMe();
  const pages = linksFor(me.roles).filter((l) => l.href !== "/");
  return (
    <section aria-labelledby="start-heading" className={cn(CARD, "grid gap-4 p-6")}>
      <h2 id="start-heading" className="text-lg font-bold tracking-tight">
        Nothing needs you right now
      </h2>
      <p className="text-sm text-muted-foreground">Your work is in these pages:</p>
      <div className="flex flex-wrap gap-2">
        {pages.map((p) => (
          <Button key={p.href} asChild variant="outline">
            <Link href={p.href}>{p.label}</Link>
          </Button>
        ))}
      </div>
    </section>
  );
}
