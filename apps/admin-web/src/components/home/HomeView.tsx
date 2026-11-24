"use client";

import type { ApplicationView, IdentityReview, OriginationMetrics, Portfolio, StaffSupportTicket } from "@lendwise/api-types";
import { ArrowRight, BellRing, CircleCheck, Eye, Clock, IdCard, Inbox, MessagesSquare, TrendingDown, TrendingUp, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import type { ActivityItem } from "@/components/app/ActivityTimeline";
import { BarChart } from "@/components/app/BarChart";
import { ErrorState } from "@/components/app/ErrorState";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge, type StatusTone } from "@/components/app/StatusBadge";
import { WorkCard } from "@/components/app/WorkCard";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getMetrics, listApplications, listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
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
const dayIn = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, weekday: "long", day: "numeric", month: "long" });
const dayOfMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });

export function greeting(now: Date): string {
  const h = Number(hourIn.format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** "salary-advance" → "Salary advance". */
function productName(id: string): string {
  const words = id.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const percentOf = (part: string, whole: string) => {
  const w = Number(whole);
  return w > 0 ? Math.round((Number(part) / w) * 100) : null;
};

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

/**
 * Home as dashboard cards (docs: lendwise-console-design, "Dashboard cards"): a big-number card
 * for the money lent with three small tiles, a breakdown of loans by state, "Needs you now" as
 * compact cards (one per kind of work this person can do) with the requests waiting longest, new
 * requests per day as a wide chart card and the latest activity as a list card. Every block shows
 * only to roles that may see it, and only with figures the API returns.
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
  const figures = book.kind === "loaded" ? primaryFigures(book.data) : null;

  const tasks = needsYouNow({ decidesLoans, checksIds, answersChats, sendsMoney, metrics, ids, chats, book });
  const waiting = decidesLoans && apps.kind === "loaded" ? apps.data.items.toSorted((a, b) => a.sla_due_at.localeCompare(b.sla_due_at)).slice(0, 4) : [];
  const activity = latest({ apps, ids, chats });
  const showTimeline = readsApps || checksIds || readsChats;
  const perDay = metrics.kind === "loaded" ? metrics.data.submitted_per_day.slice(-14) : [];
  const viewAll = readsApps ? { href: "/requests", what: "requests" } : checksIds ? { href: "/requests?tab=id-checks", what: "ID checks" } : { href: "/chats", what: "chats" };

  const timeline = showTimeline ? (
    <Card className="h-fit gap-0 pb-0">
      <CardHeader className="border-b pb-4">
        <CardTitle>
          <h2 className="text-base font-semibold">Latest</h2>
        </CardTitle>
        <CardDescription>New requests, ID checks and chats</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        {apps.kind === "loading" && readsApps ? (
          <div className="grid gap-3 p-4" role="status">
            <span className="sr-only">Loading…</span>
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <LatestList items={activity} now={now} />
        )}
      </CardContent>
      <CardFooter className="justify-center bg-transparent py-3">
        <Link href={viewAll.href} className="rounded-md text-sm font-medium text-brand-deep underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring dark:text-primary">
          View all <span className="sr-only">{viewAll.what}</span>
        </Link>
      </CardFooter>
    </Card>
  ) : null;

  const chart = perDay.length ? <RequestsChart perDay={perDay} /> : null;

  return (
    <>
      <PageHeader title={first ? `Welcome, ${first}` : "Welcome"} description={`${greeting(now)}. ${dayIn.format(now)}: here is what needs you today.`} />

      <div className="grid min-w-0 gap-6">
        <AttentionBanner metrics={metrics} ids={ids} book={book} chats={chats} decidesLoans={decidesLoans} checksIds={checksIds} sendsMoney={sendsMoney} answersChats={answersChats} />
        {readsMoney ? (
          <section aria-labelledby="money-heading" className="grid gap-4">
            <h2 id="money-heading" className="sr-only">
              Money
            </h2>
            {book.kind === "error" && book.error ? (
              <ErrorState error={book.error} onRetry={reloadBook} title="Couldn't load the money figures" />
            ) : book.kind === "loaded" && !figures ? (
              <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">No loans have been paid out yet, so there is no money to show.</p>
            ) : (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                <LentOutCard book={book.kind === "loaded" ? book.data : null} readsLoans={readsLoans} />
                <BreakdownCard book={book.kind === "loaded" ? book.data : null} readsLoans={readsLoans} />
              </div>
            )}
            {figures && book.kind === "loaded" && book.data.currencies.length > 1 ? (
              <p className="text-sm text-muted-foreground">
                Figures in {figures.currency}.{" "}
                <Link href="/settings/reports" className="font-medium text-foreground underline underline-offset-4 hover:no-underline">
                  Other currencies are in Reports
                </Link>
                .
              </p>
            ) : null}
          </section>
        ) : null}

        {tasks.length ? (
          <section aria-labelledby="needs-heading" className="grid gap-4">
            <h2 id="needs-heading" className="text-lg font-semibold tracking-tight">
              Needs you now
            </h2>
            <div className={cn("grid gap-4", TASK_COLUMNS[tasks.length])}>
              {tasks.map((task, i) => (
                <TaskCard key={task.key} task={task} index={i} />
              ))}
            </div>
            {waiting.length ? (
              <div className="grid gap-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold text-foreground">Waiting the longest</h3>
                  <Link href="/requests?view=open" className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                    See all requests
                  </Link>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                  {waiting.map((a) => (
                    <WorkCard
                      key={a.id}
                      href={`/requests/applications/${encodeURIComponent(a.id)}`}
                      title={productName(a.product_id)}
                      reference={a.id}
                      date={formatDay(a.submitted_at)}
                      amount={money(a.amount)}
                      status={<StatusBadge kind="application" status={a.status} />}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {chart || timeline ? (
          <div className={cn("grid items-start gap-6", chart && timeline && "xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]")}>
            {chart}
            {timeline}
          </div>
        ) : null}

        {!tasks.length && !readsMoney ? <NothingHere /> : null}
      </div>
    </>
  );
}

// --- Money ----------------------------------------------------------------------------------

function Tile({ icon: Icon, label, value, sub, subTone }: { icon: LucideIcon; label: string; value: ReactNode; sub?: ReactNode; subTone?: "danger" | "success" }) {
  return (
    <div data-slot="money-tile" className="grid content-start gap-1 rounded-xl bg-muted/70 p-3.5 dark:bg-muted/50">
      <span aria-hidden="true" className={cn("mb-1 flex size-9 items-center justify-center rounded-lg", subTone === "danger" ? "bg-status-danger-bg text-status-danger" : subTone === "success" ? "bg-status-success-bg text-status-success" : "bg-accent text-primary")}>
        <Icon className="size-[18px]" />
      </span>
      <h3 className="text-[13px] text-muted-foreground">{label}</h3>
      <div className="text-sm font-semibold break-words text-foreground tabular-nums sm:text-base">{value ?? <Skeleton className="h-5 w-24" />}</div>
      {sub ? <p className={cn("text-xs font-medium", subTone === "danger" ? "text-status-danger" : subTone === "success" ? "text-status-success" : "text-muted-foreground")}>{sub}</p> : null}
    </div>
  );
}

/** The big-number card: money lent, then paid back, still owed and late as three grey tiles. */
function LentOutCard({ book, readsLoans }: { book: Portfolio | null; readsLoans: boolean }) {
  const f = book ? primaryFigures(book) : null;
  const back = f ? percentOf(f.repaid_total, f.disbursed_total) : null;
  const [currency, ...digits] = f ? moneyIn(f.disbursed_total, f.currency).split(" ") : [];
  return (
    <Card aria-labelledby="lent-heading" role="region" className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle>
          <h2 id="lent-heading" className="text-base font-semibold">
            Lent out
          </h2>
        </CardTitle>
        {book ? (
          <CardAction>
            <StatusBadge tone="neutral" label={`${book.loan_count} loan${book.loan_count === 1 ? "" : "s"}`} />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-2">
          {f ? (
            <p className="flex items-start gap-1.5 font-bold tracking-tight text-brand-deep tabular-nums dark:text-primary">
              <span className="mt-1.5 text-sm font-semibold text-muted-foreground sm:mt-2.5 sm:text-base">{`${currency} `}</span>
              <span className="text-3xl break-all sm:text-5xl">{digits.join(" ")}</span>
            </p>
          ) : (
            <Skeleton className="h-12 w-64" />
          )}
          <p className="text-sm text-muted-foreground">
            Sent to customers so far{back !== null ? `. ${back}% of it has been paid back.` : "."}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Tile icon={CircleCheck} label="Paid back" value={f ? moneyIn(f.repaid_total, f.currency) : null} sub={back !== null ? `${back}% of lent` : undefined} subTone="success" />
          <Tile icon={Clock} label="Still owed" value={f ? moneyIn(f.outstanding_balance, f.currency) : null} sub={book ? `${book.loans_by_status?.active ?? 0} loans repaying` : undefined} />
          <Tile
            icon={TriangleAlert}
            label="Late"
            value={f ? moneyIn(f.overdue_amount, f.currency) : null}
            // overdue_count counts late loans; origination refuses a new request while a borrower
            // has an open loan, so it is also the number of people.
            sub={f ? (f.overdue_count === 0 ? "Nobody is late" : f.overdue_count === 1 ? "1 person" : `${f.overdue_count} people`) : undefined}
            subTone={f && f.overdue_count > 0 ? "danger" : "success"}
          />
        </div>
        {readsLoans && f ? (
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
            <Link href="/loans" className="inline-flex items-center gap-1 text-brand-deep underline-offset-4 hover:underline dark:text-primary">
              See all loans
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            {f.overdue_count > 0 ? (
              <Link href="/loans?tab=late" className="inline-flex items-center gap-1 text-brand-deep underline-offset-4 hover:underline dark:text-primary">
                See late payers
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

const PARTS: { key: "repaying" | "repaid" | "late" | "sending" | "failed"; label: string; color: string }[] = [
  { key: "repaying", label: "Repaying", color: "bg-chart-1" },
  { key: "repaid", label: "Paid off", color: "bg-chart-2" },
  { key: "late", label: "Late", color: "bg-status-danger" },
  { key: "sending", label: "Money being sent", color: "bg-chart-4" },
  { key: "failed", label: "Money not sent", color: "bg-status-warning" },
];

/** Loans by state: one segmented bar, then a legend with counts. Late loans are counted apart from repaying ones. */
export function loanParts(book: Portfolio): { key: (typeof PARTS)[number]["key"]; label: string; color: string; count: number }[] {
  const s: Partial<Portfolio["loans_by_status"]> = book.loans_by_status ?? {};
  const late = book.currencies.reduce((sum, c) => sum + c.overdue_count, 0);
  const counts = { repaying: Math.max(0, (s.active ?? 0) - late), repaid: s.repaid ?? 0, late, sending: s.awaiting_payout ?? 0, failed: s.payout_failed ?? 0 };
  // "Money being sent" only shows when there is some; the four main states always show.
  return PARTS.map((p) => ({ ...p, count: counts[p.key] })).filter((p) => p.key !== "sending" || p.count > 0);
}

function BreakdownCard({ book, readsLoans }: { book: Portfolio | null; readsLoans: boolean }) {
  const parts = book ? loanParts(book) : [];
  const total = parts.reduce((sum, p) => sum + p.count, 0);
  return (
    <Card aria-labelledby="states-heading" role="region" className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle>
          <h2 id="states-heading" className="text-base font-semibold">
            Loans by state
          </h2>
        </CardTitle>
        <CardDescription>{book ? `${total} loan${total === 1 ? "" : "s"} in the book` : "Loading…"}</CardDescription>
      </CardHeader>
      <CardContent className="grid flex-1 content-start gap-4">
        {book ? (
          <>
            <div role="img" aria-label={`Loans by state: ${parts.map((p) => `${p.label} ${p.count}`).join(", ")}.`} className="flex h-2.5 gap-1 overflow-hidden rounded-full bg-muted">
              {total > 0
                ? parts
                    .filter((p) => p.count > 0)
                    .map((p) => <span key={p.key} className={cn("h-full rounded-full", p.color)} style={{ width: `${(p.count / total) * 100}%` }} />)
                : null}
            </div>
            <ul className="grid gap-0.5">
              {parts.map((p) => (
                <li key={p.key} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <span className="flex items-center gap-2.5 text-foreground">
                    <span aria-hidden="true" className={cn("size-2.5 rounded-sm", p.color)} />
                    {p.label}
                  </span>
                  <span className="font-semibold tabular-nums text-foreground">{p.count}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-24 w-full" />
          </>
        )}
      </CardContent>
      {readsLoans ? (
        <CardFooter className="mt-auto justify-center bg-transparent py-3">
          <Link href="/loans" className="rounded-md text-sm font-medium text-brand-deep underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring dark:text-primary">
            View all loans
          </Link>
        </CardFooter>
      ) : null}
    </Card>
  );
}

// --- Requests chart and latest activity -----------------------------------------------------

function RequestsChart({ perDay }: { perDay: OriginationMetrics["submitted_per_day"] }) {
  const total = perDay.reduce((sum, d) => sum + d.count, 0);
  // With two full weeks, compare the last seven days with the seven before.
  const week = perDay.length >= 14 ? perDay.slice(-7).reduce((s, d) => s + d.count, 0) : null;
  const before = perDay.length >= 14 ? perDay.slice(-14, -7).reduce((s, d) => s + d.count, 0) : null;
  const change = week !== null && before ? Math.round(((week - before) / before) * 100) : null;
  return (
    <Card aria-labelledby="per-day-heading" role="region" className="gap-4 [--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle>
          <h2 id="per-day-heading" className="text-base font-semibold">
            New requests per day
          </h2>
        </CardTitle>
        <CardAction className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-chart-muted" />
            Each day
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-chart-1" />
            Latest
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-1">
          <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">{total}</p>
          <p className="text-sm text-muted-foreground">
            {total} in the last {perDay.length} days
          </p>
          {change !== null ? (
            <p className={cn("flex items-center gap-1 text-sm font-medium", change >= 0 ? "text-status-success" : "text-status-danger")}>
              {change >= 0 ? <TrendingUp aria-hidden="true" className="size-4" /> : <TrendingDown aria-hidden="true" className="size-4" />}
              {change === 0 ? "The same as the 7 days before." : `${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} than the 7 days before.`}
            </p>
          ) : null}
        </div>
        <BarChart
          caption="New loan requests per day"
          summary={`New loan requests per day, ${perDay.map((d) => `${dayMonth.format(new Date(d.date))} ${d.count}`).join(", ")}.`}
          bars={perDay.map((d) => ({ label: dayOfMonth.format(new Date(d.date)), value: d.count, display: `${d.count}` }))}
        />
      </CardContent>
    </Card>
  );
}

const TONE: Record<StatusTone, string> = {
  success: "bg-status-success-bg text-status-success",
  warning: "bg-status-warning-bg text-status-warning",
  danger: "bg-status-danger-bg text-status-danger",
  info: "bg-status-info-bg text-status-info",
  neutral: "bg-status-neutral-bg text-status-neutral",
};

function LatestList({ items, now }: { items: ActivityItem[]; now: Date }) {
  if (!items.length) return <p className="px-5 py-6 text-sm text-muted-foreground">Nothing new is waiting.</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((item) => {
        const Icon = item.icon;
        const body = (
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
              <Link href={item.href} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring">
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-3 px-5 py-3">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// --- Needs you now --------------------------------------------------------------------------

/** Columns for the "Needs you now" cards, so three or four never leave a hole. */
const TASK_COLUMNS: Record<number, string> = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 2xl:grid-cols-4" };

type Count = Load<{ value: number; more?: boolean; extra?: number }>;

interface Task {
  key: string;
  title: string;
  icon: LucideIcon;
  count: Count;
  hint: (value: number, extra?: number) => string;
  action: { href: string; label: string };
}

/** A compact work card: tinted icon, title and count on one row, a hint, then one link. */
const TASK_TILE: Record<string, string> = { loans: "bg-tile-purple", ids: "bg-tile-sky", chats: "bg-tile-teal", "money-not-sent": "bg-tile-rose" };

function TaskCard({ task, index = 0 }: { task: Task; index?: number }) {
  const { count } = task;
  const busy = count.kind === "loaded" && count.data.value > 0;
  const Icon = task.icon;
  return (
    <div data-slot="task-card" style={{ ["--i" as string]: index }} className="lw-rise lw-card-hover flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <h3 className="min-w-0 flex-1 pt-0.5 text-sm font-medium text-foreground">{task.title}</h3>
        <span aria-hidden="true" className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl text-white", busy ? TASK_TILE[task.key] ?? "bg-tile-purple" : "bg-muted text-muted-foreground")}>
          <Icon className="size-5" />
        </span>
      </div>
      <div className="-mt-3 flex items-center gap-3">
        <div className="text-2xl font-bold tabular-nums text-foreground">
          {count.kind === "loading" ? (
            <Skeleton className="h-7 w-8" />
          ) : count.kind === "error" ? (
            <span className="text-sm font-medium text-muted-foreground">Not available</span>
          ) : (
            badgeText(count.data.value, count.data.more)
          )}
        </div>
        {busy ? <span className="rounded-full border border-current/15 bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning">Waiting</span> : null}
      </div>
      <p className="text-[13px] text-muted-foreground">
        {count.kind === "loaded" ? task.hint(count.data.value, count.data.extra) : count.kind === "error" ? "We couldn't load this number. The list still works." : " "}
      </p>
      <Button asChild variant="outline" size="sm" className="mt-auto justify-between bg-card">
        <Link href={task.action.href}>
          {task.action.label}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </div>
  );
}

function countFrom<T>(load: Load<T>, pick: (data: T) => { value: number; more?: boolean; extra?: number }): Count {
  return load.kind === "loaded" ? { kind: "loaded", data: pick(load.data) } : load.kind === "error" ? { kind: "error" } : { kind: "loading" };
}

/** One task per kind of work the person can act on (the backend still checks every action). */
function needsYouNow(o: {
  decidesLoans: boolean;
  checksIds: boolean;
  answersChats: boolean;
  sendsMoney: boolean;
  metrics: Load<OriginationMetrics>;
  ids: Load<Listed<IdentityReview>>;
  chats: Load<Listed<StaffSupportTicket>>;
  book: Load<Portfolio>;
}): Task[] {
  const tasks: Task[] = [];
  if (o.decidesLoans) {
    tasks.push({
      key: "loans",
      title: "Loans to approve",
      icon: Inbox,
      count: countFrom(o.metrics, (m) => ({ value: m.open_applications, extra: m.sla_breaches })),
      hint: (n, late = 0) => (n === 0 ? "No requests waiting." : late > 0 ? `${late} waiting too long. Start with those.` : "None waiting too long."),
      action: { href: "/requests?view=open", label: "Review requests" },
    });
  }
  if (o.checksIds) {
    tasks.push({
      key: "ids",
      title: "IDs to check",
      icon: IdCard,
      count: countFrom(o.ids, (l) => ({ value: l.items.length, more: l.more })),
      hint: (n) => (n === 0 ? "No ID checks waiting." : "National IDs waiting for a check."),
      action: { href: "/requests?tab=id-checks&status=pending", label: "Check IDs" },
    });
  }
  if (o.answersChats) {
    tasks.push({
      key: "chats",
      title: "Chats to answer",
      icon: MessagesSquare,
      count: countFrom(o.chats, (l) => ({ value: l.items.length, more: l.more })),
      hint: (n) => (n === 0 ? "No customer is waiting for a reply." : "Customers waiting for a reply."),
      action: { href: "/chats?status=open", label: "Answer chats" },
    });
  }
  if (o.sendsMoney) {
    tasks.push({
      key: "money-not-sent",
      title: "Money not sent",
      icon: TriangleAlert,
      count: countFrom(o.book, (p) => ({ value: p.loans_by_status?.payout_failed ?? 0 })),
      hint: (n) => (n === 0 ? "Every approved loan was paid out." : "Approved loans whose money did not reach the customer."),
      action: { href: "/loans?status=payout_failed", label: "See these loans" },
    });
  }
  return tasks;
}

/** The newest requests, ID checks and chats, as one list (at most six entries). */
function latest(o: { apps: Load<Listed<ApplicationView>>; ids: Load<Listed<IdentityReview>>; chats: Load<Listed<StaffSupportTicket>> }): ActivityItem[] {
  const items: ActivityItem[] = [];
  if (o.apps.kind === "loaded") {
    for (const a of o.apps.data.items) {
      items.push({ id: `app-${a.id}`, at: a.submitted_at, title: "New loan request", detail: `${a.id}, ${money(a.amount)}`, href: `/requests/applications/${encodeURIComponent(a.id)}`, icon: Inbox, tone: "info" });
    }
  }
  if (o.ids.kind === "loaded") {
    for (const r of o.ids.data.items) {
      if (!r.submitted_at) continue;
      items.push({ id: `id-${r.account_id}`, at: r.submitted_at, title: "ID sent for checking", detail: r.full_name ?? undefined, href: `/requests/id-checks/${encodeURIComponent(r.account_id)}`, icon: IdCard, tone: "warning" });
    }
  }
  if (o.chats.kind === "loaded") {
    for (const t of o.chats.data.items) {
      if (!t.updated_at) continue;
      items.push({ id: `chat-${t.id}`, at: t.updated_at, title: t.staff_unread_count > 0 ? "New chat message" : "Chat waiting", detail: t.subject, href: `/chats/${encodeURIComponent(t.id)}`, icon: MessagesSquare, tone: t.staff_unread_count > 0 ? "success" : "neutral" });
    }
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
}

/** For roles with no queue and no money figures (product people): point at their pages. */
function NothingHere() {
  const me = useMe();
  const pages = linksFor(me.roles).filter((l) => l.href !== "/");
  return (
    <section aria-labelledby="start-heading" className="grid gap-4">
      <h2 id="start-heading" className="text-lg font-semibold tracking-tight">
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

// --- Attention banner -------------------------------------------------------------------------

/**
 * One line across the top that says what needs attention right now, built only from figures the
 * console already loaded (requests past their deadline, failed payouts, ID checks, chats). Hidden
 * when nothing is waiting or while loading.
 */
function AttentionBanner(o: {
  metrics: Load<OriginationMetrics>;
  ids: Load<Listed<IdentityReview>>;
  book: Load<Portfolio>;
  chats: Load<Listed<StaffSupportTicket>>;
  decidesLoans: boolean;
  checksIds: boolean;
  sendsMoney: boolean;
  answersChats: boolean;
}) {
  const parts: { text: string; href: string }[] = [];
  const late = o.decidesLoans && o.metrics.kind === "loaded" ? o.metrics.data.sla_breaches : 0;
  if (late > 0) parts.push({ text: `${late} loan request${late === 1 ? " is" : "s are"} past the deadline`, href: "/requests?view=open" });
  const failed = o.sendsMoney && o.book.kind === "loaded" ? (o.book.data.loans_by_status?.payout_failed ?? 0) : 0;
  if (failed > 0) parts.push({ text: `${failed} payout${failed === 1 ? "" : "s"} did not reach the customer`, href: "/loans?status=payout_failed" });
  const idCount = o.checksIds && o.ids.kind === "loaded" ? o.ids.data.items.length : 0;
  if (idCount > 0) parts.push({ text: `${badgeText(idCount, o.ids.kind === "loaded" ? o.ids.data.more : false)} ID check${idCount === 1 ? "" : "s"} waiting`, href: "/requests?tab=id-checks&status=pending" });
  const chatCount = o.answersChats && o.chats.kind === "loaded" ? o.chats.data.items.length : 0;
  if (chatCount > 0) parts.push({ text: `${chatCount} chat${chatCount === 1 ? "" : "s"} to answer`, href: "/chats?status=open" });
  if (!parts.length) return null;
  const urgent = late > 0 || failed > 0;
  return (
    <section
      aria-labelledby="attention-heading"
      className="lw-rise flex flex-col gap-4 rounded-xl border border-primary/15 bg-gradient-to-r from-primary/10 via-fuchsia-500/10 to-status-danger/10 p-4 sm:flex-row sm:items-center md:p-5"
    >
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-primary-glow">
        <BellRing className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="attention-heading" className="text-lg font-semibold tracking-tight text-foreground">
            Needs attention
          </h2>
          <span className={cn("rounded-full border border-current/20 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide", urgent ? "bg-status-warning-bg text-status-warning" : "bg-status-info-bg text-status-info")}>
            {urgent ? "High priority" : "Today"}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{parts.map((p) => p.text).join(" · ")}.</p>
      </div>
      <Button asChild className="shrink-0">
        <Link href={parts[0].href}>
          <Eye aria-hidden="true" />
          View details
        </Link>
      </Button>
    </section>
  );
}
