"use client";

import type { ApplicationView, IdentityReview, OriginationMetrics, Portfolio, StaffSupportTicket } from "@lendwise/api-types";
import {
  ArrowRight,
  Calendar,
  ChartColumn,
  ChevronRight,
  CircleCheck,
  Clock,
  CreditCard,
  IdCard,
  Inbox,
  Info,
  MessageSquareText,
  MessagesSquare,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties } from "react";

import type { ActivityItem } from "@/components/app/ActivityTimeline";
import { ErrorState } from "@/components/app/ErrorState";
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

const CARD = "rounded-xl border border-border bg-card";
const PANEL = cn(CARD, "px-6 py-[22px]");
const PANEL_TITLE = "text-xl font-semibold tracking-[-0.02em] text-foreground";
const TEXT_LINK = "shrink-0 rounded-md text-[13px] font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring";
const DAY = 86_400_000;
const range = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, day: "numeric", month: "short" });
const rangeYear = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, day: "numeric", month: "short", year: "numeric" });
const longDay = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, day: "numeric", month: "long", year: "numeric" });

/** "5 Nov – 4 Dec 2026": the 30 days the request figures cover. */
export function lastThirtyDays(now: Date): { short: string; long: string } {
  const from = new Date(now.getTime() - 29 * DAY);
  return { short: `${range.format(from)} – ${rangeYear.format(now)}`, long: `${longDay.format(from).replace(/ \d{4}$/, "")} – ${longDay.format(now)}` };
}

const daysSince = (iso: string, now: Date) => Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY));
const daysText = (n: number) => (n === 1 ? "1 day" : `${n} days`);

/**
 * Home (Figma "LendWise · Updated dashboard"): Overview with the 30-day period, "Needs attention"
 * (the queues this person works, one highlighted), then the work queue beside the money, then
 * loan requests beside quick links. Every block shows only to roles that may see it, and only
 * with figures the API returns.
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
  const period = lastThirtyDays(now);
  const stats = statCards({ decidesLoans, readsApps, checksIds, answersChats, sendsMoney, metrics, ids, chats, book, now });
  const links = quickLinks({ decidesLoans, answersChats, sendsMoney, readsLoans, readsMoney, book });
  const activity = latest({ apps, ids, chats });
  const showQueue = readsApps || checksIds || readsChats;
  const viewAll = readsApps ? { href: "/requests", what: "requests" } : checksIds ? { href: "/requests?tab=id-checks", what: "ID checks" } : { href: "/chats", what: "chats" };
  const counts = {
    chats: chats.kind === "loaded" ? chats.data.items.length : null,
    approvals: metrics.kind === "loaded" ? metrics.data.open_applications : null,
    ids: ids.kind === "loaded" ? ids.data.items.length : null,
  };

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between lg:mb-7">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-[-0.035em] text-foreground lg:text-[38px] lg:leading-[46px]">Overview</h1>
          <p className="mt-1 text-[15px] text-[color:var(--text-body)]">
            {greeting(now)}
            {first ? `, ${first}` : ""}. Here&apos;s what needs your attention today.
          </p>
        </div>
        <p className="flex shrink-0 items-center gap-3 self-start rounded-lg border border-border bg-card px-3.5 py-2.5 text-[13px] font-medium text-foreground sm:self-auto">
          <Calendar aria-hidden="true" className="size-4 text-muted-foreground" />
          <span>
            <span className="sr-only">Figures for </span>
            {period.short}
          </span>
        </p>
      </div>

      <div className="grid min-w-0 gap-6">
        {stats.length ? (
          <section aria-labelledby="stats-heading" className="grid gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 id="stats-heading" className="text-lg font-semibold tracking-[-0.02em] text-foreground">
                Needs attention
              </h2>
              <p className="text-[13px] text-muted-foreground">Your daily checklist</p>
            </div>
            <ul className={cn("grid gap-4 sm:grid-cols-2", STAT_COLUMNS[stats.length])}>
              {stats.map((s, i) => (
                <StatCard key={s.key} stat={s} index={i} />
              ))}
            </ul>
          </section>
        ) : null}

        {showQueue || readsMoney ? (
          <div className={cn("grid items-start gap-6", showQueue && readsMoney && "xl:grid-cols-[minmax(0,704fr)_minmax(0,416fr)]")}>
            {showQueue ? (
              <WorkQueue
                items={activity}
                now={now}
                loading={(apps.kind === "loading" && readsApps) || (chats.kind === "loading" && readsChats)}
                viewAll={viewAll}
                chips={[
                  readsChats ? { label: "Needs a response", count: counts.chats, href: "/chats?status=open" } : null,
                  readsApps ? { label: "Approvals", count: counts.approvals, href: "/requests?view=open" } : null,
                  checksIds ? { label: "ID checks", count: counts.ids, href: "/requests?tab=id-checks&status=pending" } : null,
                ]}
              />
            ) : null}
            {readsMoney ? (
              book.kind === "error" && book.error ? (
                <ErrorState error={book.error} onRetry={reloadBook} title="Couldn't load the money figures" />
              ) : (
                <PortfolioCard book={book.kind === "loaded" ? book.data : null} readsLoans={readsLoans} />
              )
            ) : null}
          </div>
        ) : null}

        {(readsApps && metrics.kind === "loaded") || links.length ? (
          <div className={cn("grid items-start gap-6", readsApps && metrics.kind === "loaded" && links.length && "xl:grid-cols-[minmax(0,704fr)_minmax(0,416fr)]")}>
            {readsApps && metrics.kind === "loaded" ? <RequestsCard metrics={metrics.data} period={period.long} /> : null}
            {links.length ? <QuickLinks links={links} /> : null}
          </div>
        ) : null}

        {!stats.length && !readsMoney ? <NothingHere /> : null}
      </div>
    </>
  );
}

// --- Needs attention ----------------------------------------------------------------------------

type Chip = { text: string; tone: "success" | "danger" | "warning" | "neutral" };
interface Stat {
  key: string;
  label: string;
  icon: LucideIcon;
  /** null while loading; "error" when the figure could not be loaded. */
  value: string | null | "error";
  /** One line under the number. */
  note?: string;
  chip?: Chip;
  href?: string;
  /** Work waiting on this person: a candidate for the one highlighted card. */
  work?: boolean;
  urgent?: boolean;
}

const STAT_COLUMNS: Record<number, string> = { 1: "", 2: "", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

const CHIP: Record<Chip["tone"], string> = {
  success: "rounded-md bg-status-success-bg px-2 py-0.5 text-status-success",
  danger: "rounded-md bg-status-danger-bg px-2 py-0.5 text-status-danger",
  warning: "rounded-md border border-[#f2dda0] bg-status-warning-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.02em] text-status-warning dark:border-transparent",
  neutral: "text-status-success",
};

function StatCard({ stat, index }: { stat: Stat; index: number }) {
  const loud = stat.urgent ?? false;
  const value = stat.value;
  const Icon = stat.icon;
  const body = (
    <>
      <div className="flex items-center gap-3">
        <h3 className="flex-1 text-sm font-semibold leading-[21px] text-foreground">{stat.label}</h3>
        <Icon aria-hidden="true" className="size-5 shrink-0 text-primary" />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {value === null ? (
          <Skeleton className="my-2 h-8 w-14" />
        ) : value === "error" ? (
          <span className="py-3 text-sm font-medium text-muted-foreground">Not available</span>
        ) : (
          <span className={cn("flex-1 text-[38px] font-semibold leading-[48px] tracking-[-0.03em] tabular-nums", loud ? "text-primary" : "text-foreground")}>{value}</span>
        )}
        {stat.chip && value !== null && value !== "error" ? <span className={cn("text-xs font-medium", CHIP[stat.chip.tone])}>{stat.chip.text}</span> : null}
      </div>
      {stat.note && value !== null && value !== "error" ? <p className="text-[13px] text-[color:var(--text-body)]">{stat.note}</p> : null}
    </>
  );
  const box = cn(
    "flex min-h-[150px] flex-col gap-2 rounded-xl border px-[22px] py-5 transition-colors",
    loud ? "border-[#cbbdf7] bg-[#f4efff] dark:border-primary/40 dark:bg-accent" : "border-border bg-card",
    stat.href && "hover:border-primary/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
  );
  return (
    <li data-slot="stat-card" data-loud={loud || undefined} className="lw-rise grid" style={{ "--i": index } as CSSProperties}>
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

/** The queues this person works, up to four: chats, loans, IDs, failed payouts. One is highlighted. */
function statCards(o: {
  decidesLoans: boolean;
  readsApps: boolean;
  checksIds: boolean;
  answersChats: boolean;
  sendsMoney: boolean;
  metrics: Load<OriginationMetrics>;
  ids: Load<Listed<IdentityReview>>;
  chats: Load<Listed<StaffSupportTicket>>;
  book: Load<Portfolio>;
  now: Date;
}): Stat[] {
  const out: Stat[] = [];
  const m = o.metrics.kind === "loaded" ? o.metrics.data : null;
  const b = o.book.kind === "loaded" ? o.book.data : null;

  if (o.answersChats) {
    const items = o.chats.kind === "loaded" ? o.chats.data.items : [];
    const unread = items.filter((t) => t.staff_unread_count > 0).length;
    const oldest = items.reduce<string | null>((min, t) => (t.updated_at && (!min || t.updated_at < min) ? t.updated_at : min), null);
    const waited = oldest ? daysSince(oldest, o.now) : 0;
    out.push({
      key: "chats",
      label: "Chats to answer",
      icon: MessageSquareText,
      value: valueOf(o.chats, (l) => badgeText(l.items.length, l.more)),
      chip: items.length
        ? unread > 0
          ? { text: `${unread} new`, tone: "success" }
          : waited > 0
            ? { text: `Waiting ${daysText(waited)}`, tone: "warning" }
            : undefined
        : { text: "All clear", tone: "neutral" },
      note: items.length ? (waited > 0 ? `Oldest conversation waiting ${daysText(waited)}` : "Oldest conversation is from today") : "No conversations waiting",
      href: "/chats?status=open",
      work: items.length > 0,
    });
  }
  if (o.decidesLoans || o.readsApps) {
    const late = m?.sla_breaches ?? 0;
    const open = m?.open_applications ?? 0;
    out.push({
      key: "loans",
      label: o.decidesLoans ? "Loans to approve" : "Open requests",
      icon: CircleCheck,
      value: valueOf(o.metrics, (d) => `${d.open_applications}`),
      chip: m ? (late > 0 ? { text: `${late} late`, tone: "danger" } : open === 0 ? { text: "All clear", tone: "neutral" } : { text: "On time", tone: "neutral" }) : undefined,
      note: open === 0 ? "No requests awaiting approval" : open === 1 ? "1 request awaiting a decision" : `${open} requests awaiting a decision`,
      href: "/requests?view=open",
      work: o.decidesLoans && open > 0,
    });
  }
  if (o.checksIds) {
    const n = o.ids.kind === "loaded" ? o.ids.data.items.length : 0;
    out.push({
      key: "ids",
      label: "IDs to check",
      icon: IdCard,
      value: valueOf(o.ids, (l) => badgeText(l.items.length, l.more)),
      chip: o.ids.kind === "loaded" && n === 0 ? { text: "All clear", tone: "neutral" } : undefined,
      note: n === 0 ? "No identity checks pending" : "Borrowers waiting for their ID to be checked",
      href: "/requests?tab=id-checks&status=pending",
      work: n > 0,
    });
  }
  if (o.sendsMoney) {
    const failed = b?.loans_by_status?.payout_failed ?? 0;
    out.push({
      key: "money-not-sent",
      label: "Money not sent",
      icon: TriangleAlert,
      value: valueOf(o.book, (p) => `${p.loans_by_status?.payout_failed ?? 0}`),
      chip: b && failed === 0 ? { text: "All clear", tone: "neutral" } : undefined,
      note: failed === 0 ? "Every payout went through" : "Payouts that failed and need resending",
      href: "/loans?status=payout_failed",
      work: failed > 0,
    });
  }

  const shown = out.slice(0, 4);
  // Only one card is highlighted: failed payouts first, then late requests, then the first queue with work.
  const failedPayouts = shown.find((s) => s.key === "money-not-sent" && s.work);
  const lateRequests = (m?.sla_breaches ?? 0) > 0 && o.decidesLoans ? shown.find((s) => s.key === "loans") : undefined;
  const loud = failedPayouts ?? lateRequests ?? shown.find((s) => s.work);
  return shown.map((s) => ({ ...s, urgent: s === loud }));
}

// --- Work queue ---------------------------------------------------------------------------------

type QueueChip = { label: string; count: number | null; href: string };

function WorkQueue({ items, now, loading, viewAll, chips }: { items: ActivityItem[]; now: Date; loading: boolean; viewAll: { href: string; what: string }; chips: (QueueChip | null)[] }) {
  const shown = chips.filter((c): c is QueueChip => c !== null);
  const busy = shown.find((c) => (c.count ?? 0) > 0);
  const quiet = shown.filter((c) => c.count === 0).map((c) => c.label.toLowerCase());
  return (
    <section aria-labelledby="latest-heading" className={cn(PANEL, "grid gap-5")}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="latest-heading" className={PANEL_TITLE}>
          Your work queue
        </h2>
        <Link href={viewAll.href} className={TEXT_LINK}>
          View all <span className="sr-only">{viewAll.what}</span>
        </Link>
      </div>
      {shown.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Queues">
          {shown.map((c) => (
            <li key={c.label}>
              <Link
                href={c.href}
                className={cn(
                  "inline-flex items-center gap-2 rounded-[7px] px-3 py-[7px] text-xs leading-[18px] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
                  c === busy ? "bg-accent font-semibold text-accent-foreground" : "bg-secondary font-medium text-[color:var(--text-body)] hover:bg-muted",
                )}
              >
                {c.label}
                <span className="tabular-nums">{c.count ?? "…"}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {loading ? (
        <div className="grid gap-3" role="status">
          <span className="sr-only">Loading…</span>
          <Skeleton className="h-[73px] w-full rounded-[10px]" />
        </div>
      ) : (
        <QueueList items={items} now={now} />
      )}
      {quiet.length && !loading ? <p className="border-t border-border pt-3 text-[13px] text-muted-foreground">You&apos;re up to date on {quiet.join(" and ")}.</p> : null}
    </section>
  );
}

const TONE: Record<StatusTone, string> = {
  success: "text-status-success",
  warning: "text-status-warning",
  danger: "text-status-danger",
  info: "text-primary",
  neutral: "text-muted-foreground",
};

function QueueList({ items, now }: { items: ActivityItem[]; now: Date }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">Nothing new is waiting.</p>;
  return (
    <ul className="grid gap-2.5">
      {items.map((item, i) => {
        const Icon = item.icon;
        const first = i === 0;
        return (
          <li key={item.id}>
            <Link
              href={item.href ?? "#"}
              className={cn(
                "group flex items-center gap-3.5 rounded-[10px] border px-3 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
                first ? "border-[#e7dfff] bg-[#f9f7ff] dark:border-primary/30 dark:bg-accent/40" : "border-transparent hover:bg-muted/60",
              )}
            >
              <span aria-hidden="true" className="flex size-[42px] shrink-0 items-center justify-center rounded-[9px] bg-[#ece4ff] text-primary dark:bg-accent">
                <Icon className="size-5" />
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate text-[15px] font-semibold leading-[22px] text-foreground">{item.detail ?? item.title}</span>
                <span className={cn("flex items-center gap-1.5 text-xs font-medium", TONE[item.tone ?? "neutral"])}>
                  <Clock aria-hidden="true" className="size-[13px]" />
                  <span className="truncate">
                    {item.title} · <time dateTime={item.at}>{ago(item.at, now)}</time>
                  </span>
                </span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "hidden shrink-0 items-center gap-3 rounded-[7px] px-3.5 py-[9px] text-[13px] font-semibold sm:inline-flex",
                  first ? "bg-primary text-primary-foreground" : "border border-border bg-card text-primary",
                )}
              >
                Open
                <ArrowRight className="size-4" />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// --- Portfolio ----------------------------------------------------------------------------------

function PortfolioCard({ book, readsLoans }: { book: Portfolio | null; readsLoans: boolean }) {
  const f = book ? primaryFigures(book) : null;
  const back = f ? percentOf(f.repaid_total, f.disbursed_total) : null;
  const failed = book?.loans_by_status?.payout_failed ?? 0;
  const rows: { key: string; label: string; note: string; value: string | null; spoken?: string; chip?: string }[] = [
    {
      key: "lent",
      label: "Lent out",
      note: "Total disbursed",
      value: f ? short(f.disbursed_total, f.currency) : null,
      spoken: f ? moneyIn(f.disbursed_total, f.currency) : undefined,
      chip: back !== null ? `${back}% back` : undefined,
    },
    {
      key: "owed",
      label: "Still owed",
      note: `${book?.loans_by_status?.active ?? 0} loans repaying`,
      value: f ? short(f.outstanding_balance, f.currency) : null,
      spoken: f ? moneyIn(f.outstanding_balance, f.currency) : undefined,
    },
    {
      key: "late",
      label: "Paid late",
      note: f ? (f.overdue_count === 1 ? "1 person" : f.overdue_count > 0 ? `${f.overdue_count} people` : "Nobody") : "",
      value: f ? short(f.overdue_amount, f.currency) : null,
      spoken: f ? moneyIn(f.overdue_amount, f.currency) : undefined,
    },
  ];
  return (
    <section aria-labelledby="portfolio-heading" className={cn(PANEL, "grid gap-[18px]")}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="portfolio-heading" className={PANEL_TITLE}>
          Portfolio overview
        </h2>
        {readsLoans ? (
          <Link href="/loans" className={TEXT_LINK}>
            View all loans
          </Link>
        ) : (
          <CreditCard aria-hidden="true" className="size-5 text-primary" />
        )}
      </div>
      {book && f ? (
        <ul className="grid gap-[18px]">
          {rows.map((r) => (
            <li key={r.key} data-slot="stat-card" className="flex items-center gap-3">
              <span className="grid min-w-0 flex-1 gap-0.5">
                <h3 className="text-sm font-semibold text-foreground">{r.label}</h3>
                <span className="text-xs text-muted-foreground">
                  {r.note}
                  {r.chip ? <span className="ml-2 font-medium text-status-success">{r.chip}</span> : null}
                </span>
              </span>
              <span className="text-xl font-semibold tabular-nums text-foreground">
                <span aria-hidden="true">{r.value}</span>
                <span className="sr-only">{r.spoken}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : book ? (
        <p className="flex items-center gap-2 rounded-lg bg-muted p-2.5 text-xs font-medium text-[color:var(--text-body)]">
          <Info aria-hidden="true" className="size-3.5 shrink-0" />
          No money has been lent out yet.
        </p>
      ) : (
        <div className="grid gap-3" role="status">
          <span className="sr-only">Loading…</span>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}
      {failed > 0 ? (
        <p className="flex items-center gap-2 rounded-lg bg-status-warning-bg p-2.5 text-xs font-medium text-status-warning">
          <Info aria-hidden="true" className="size-3.5 shrink-0" />
          {failed === 1 ? "1 payout was not sent." : `${failed} payouts were not sent.`}
        </p>
      ) : null}
    </section>
  );
}

// --- Loan requests ------------------------------------------------------------------------------

function RequestsCard({ metrics, period }: { metrics: OriginationMetrics; period: string }) {
  const total = metrics.submitted_per_day.reduce((sum, d) => sum + d.count, 0);
  const open = metrics.open_applications;
  return (
    <section aria-labelledby="per-day-heading" className={cn(PANEL, "grid gap-[18px]")}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="per-day-heading" className={PANEL_TITLE}>
          Loan requests
        </h2>
        <p className="text-xs font-medium text-muted-foreground">Last {metrics.submitted_per_day.length || 30} days</p>
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <span className="text-[38px] font-semibold leading-[48px] tracking-[-0.03em] tabular-nums text-foreground">{total}</span>
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="text-[15px] font-semibold text-foreground">{total === 1 ? "New loan request" : "New loan requests"}</span>
          <span className="text-[13px] text-[color:var(--text-body)]">
            {open === 0 ? "No requests are awaiting approval." : open === 1 ? "1 request is awaiting approval." : `${open} requests are awaiting approval.`}
          </span>
        </span>
        <Link
          href="/requests"
          className="inline-flex shrink-0 items-center gap-3 rounded-[7px] border border-border bg-card px-3 py-[9px] text-xs font-semibold text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          View requests
          <ArrowRight aria-hidden="true" className="size-[15px]" />
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">Reporting period: {period}</p>
    </section>
  );
}

// --- Quick links --------------------------------------------------------------------------------

type QuickLink = { href: string; label: string; note: string; icon: LucideIcon };

function quickLinks(o: { decidesLoans: boolean; answersChats: boolean; sendsMoney: boolean; readsLoans: boolean; readsMoney: boolean; book: Load<Portfolio> }): QuickLink[] {
  const out: QuickLink[] = [];
  if (o.decidesLoans) out.push({ href: "/requests?view=open", label: "Review loan requests", note: "Approve or decline what is waiting", icon: Inbox });
  if (o.sendsMoney && o.book.kind === "loaded" && (o.book.data.loans_by_status?.payout_failed ?? 0) > 0)
    out.push({ href: "/loans?status=payout_failed", label: "Resend failed payouts", note: "Loans whose money did not go out", icon: TriangleAlert });
  if (o.answersChats) out.push({ href: "/chats?status=open", label: "Answer chats", note: "Reply to borrowers waiting on you", icon: MessagesSquare });
  if (o.readsLoans) out.push({ href: "/loans", label: "All loans", note: "Browse and manage your loan book", icon: CreditCard });
  if (o.readsLoans) out.push({ href: "/customers", label: "Customers", note: "Find customer records and details", icon: Users });
  if (o.readsMoney) out.push({ href: "/settings/reports", label: "Open reports", note: "Download the loan book and late loans", icon: ChartColumn });
  return out.slice(0, 4);
}

function QuickLinks({ links }: { links: QuickLink[] }) {
  return (
    <section aria-labelledby="actions-heading" className={cn(PANEL, "grid gap-[13px]")}>
      <h2 id="actions-heading" className={PANEL_TITLE}>
        Quick links
      </h2>
      <ul className="grid gap-[13px]">
        {links.map((a) => {
          const Icon = a.icon;
          return (
            <li key={a.href}>
              <Link
                href={a.href}
                className="group flex items-center gap-3 rounded-lg bg-[#f7f8fc] px-2.5 py-2 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring dark:bg-muted"
              >
                <Icon aria-hidden="true" className="size-[19px] shrink-0 text-primary" />
                <span className="grid min-w-0 flex-1">
                  <span className="text-sm font-semibold text-foreground">{a.label}</span>
                  <span className="truncate text-xs text-muted-foreground">{a.note}</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-[15px] shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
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
