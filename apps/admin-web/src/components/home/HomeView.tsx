"use client";

import type { ApplicationView, IdentityReview, OriginationMetrics, Portfolio, StaffSupportTicket } from "@lendwise/api-types";
import { CircleCheck, Clock, IdCard, Inbox, MessagesSquare, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ActivityTimeline, type ActivityItem } from "@/components/app/ActivityTimeline";
import { BarChart } from "@/components/app/BarChart";
import { ErrorState } from "@/components/app/ErrorState";
import { HeroCard } from "@/components/app/HeroCard";
import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { StatusBadge } from "@/components/app/StatusBadge";
import { WorkCard } from "@/components/app/WorkCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getMetrics, listApplications, listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
import { linksFor } from "@/lib/nav";
import { canReadPortfolio, getPortfolio, moneyIn, primaryFigures } from "@/lib/portfolio";
import { can } from "@/lib/roles";
import { canReadLoans, canReleasePayouts } from "@/lib/servicing";
import { canAnswerSupport, canReadSupport, listTickets } from "@/lib/support";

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
 * Home, in the layout of the fintech dashboards the product owner picked: a welcome line; the
 * money (one dark hero card for "Lent out", three figures beside it); "Needs you now" (a count and
 * one button per kind of work this person can do, then the four requests waiting longest); new requests
 * per day; and a "Latest" timeline on the right. Every block shows only to roles that may see it.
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
  const waiting = decidesLoans && apps.kind === "loaded" ? [...apps.data.items].sort((a, b) => a.sla_due_at.localeCompare(b.sla_due_at)).slice(0, 4) : [];
  const activity = latest({ apps, ids, chats });
  const showTimeline = readsApps || checksIds || readsChats;
  const perDay = metrics.kind === "loaded" ? metrics.data.submitted_per_day.slice(-14) : [];

  return (
    <>
      <PageHeader title={first ? `Welcome, ${first}` : "Welcome"} description={`${greeting(now)}. ${dayIn.format(now)}: here is what needs you today.`} />

      <div className={showTimeline ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]" : "grid gap-6"}>
        <div className="grid min-w-0 content-start gap-8">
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
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                  <HeroCard
                    label="Lent out"
                    value={figures ? moneyIn(figures.disbursed_total, figures.currency) : null}
                    caption="Sent to customers so far"
                    footer={
                      book.kind === "loaded"
                        ? [
                            { label: "Loans repaying", value: String(book.data.loans_by_status?.active ?? 0) },
                            { label: "Paid off", value: String(book.data.loans_by_status?.repaid ?? 0) },
                          ]
                        : undefined
                    }
                    action={readsLoans ? { href: "/loans", label: "See all loans" } : undefined}
                  />
                  <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
                    <StatCard
                      label="Paid back"
                      icon={CircleCheck}
                      value={figures ? moneyIn(figures.repaid_total, figures.currency) : null}
                      badge={figures && percentOf(figures.repaid_total, figures.disbursed_total) !== null ? { text: `${percentOf(figures.repaid_total, figures.disbursed_total)}% of lent`, tone: "success" } : undefined}
                    />
                    <StatCard label="Still owed" icon={Clock} value={figures ? moneyIn(figures.outstanding_balance, figures.currency) : null} badge={book.kind === "loaded" ? { text: `${book.data.loans_by_status?.active ?? 0} loans`, tone: "neutral" } : undefined} />
                    <StatCard
                      label="Late"
                      icon={TriangleAlert}
                      value={figures ? moneyIn(figures.overdue_amount, figures.currency) : null}
                      // overdue_count counts late loans; origination refuses a new request while a
                      // borrower has an open loan, so it is also the number of people.
                      badge={figures ? { text: figures.overdue_count === 1 ? "1 person" : `${figures.overdue_count} people`, tone: figures.overdue_count > 0 ? "danger" : "success" } : undefined}
                      hint={figures && figures.overdue_count > 0 ? (
                        <Link href="/loans?tab=late" className="font-medium text-foreground underline underline-offset-4 hover:no-underline">
                          See late payers
                        </Link>
                      ) : figures ? "Nobody is late" : undefined}
                    />
                  </div>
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
              <div className={`grid gap-4 ${TASK_COLUMNS[tasks.length] ?? ""}`}>
                {tasks.map((task) => (
                  <StatCard
                    key={task.key}
                    label={task.title}
                    icon={task.icon}
                    size="lg"
                    tone={task.count.kind === "loaded" && task.count.data.value > 0 ? "attention" : "default"}
                    value={task.count.kind === "loading" ? null : task.count.kind === "error" ? <span className="text-base font-medium text-muted-foreground">Not available</span> : badgeText(task.count.data.value, task.count.data.more)}
                    hint={task.count.kind === "loaded" ? task.hint(task.count.data.value, task.count.data.extra) : task.count.kind === "error" ? "We couldn't load this number. The list still works." : undefined}
                    action={task.action}
                  />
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

          {perDay.length ? (
            <Card className="gap-4">
              <CardHeader>
                <CardTitle>
                  <h2 className="text-base font-semibold">New requests per day</h2>
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {perDay.reduce((sum, d) => sum + d.count, 0)} in the last {perDay.length} days
                </p>
              </CardHeader>
              <CardContent>
                <BarChart
                  caption="New loan requests per day"
                  summary={`New loan requests per day, ${perDay.map((d) => `${dayMonth.format(new Date(d.date))} ${d.count}`).join(", ")}.`}
                  bars={perDay.map((d) => ({ label: dayOfMonth.format(new Date(d.date)), value: d.count, display: `${d.count}` }))}
                />
              </CardContent>
            </Card>
          ) : null}

          {!tasks.length && !readsMoney ? <NothingHere /> : null}
        </div>

        {showTimeline ? (
          <Card className="h-fit gap-4 xl:sticky xl:top-20">
            <CardHeader>
              <CardTitle>
                <h2 className="text-base font-semibold">Latest</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {apps.kind === "loading" && readsApps ? <p className="text-sm text-muted-foreground">Loading…</p> : <ActivityTimeline items={activity} now={now} empty="Nothing new is waiting." />}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}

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

/** The newest requests, ID checks and chats, as one timeline (at most eight entries). */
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
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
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
