"use client";

import type { Portfolio } from "@lendwise/api-types";
import { Banknote, CircleCheck, Clock, IdCard, Inbox, MessagesSquare, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ErrorState } from "@/components/app/ErrorState";
import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { Button } from "@/components/ui/button";
import { getMetrics, listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import { linksFor } from "@/lib/nav";
import { canReadPortfolio, getPortfolio, moneyIn, primaryFigures } from "@/lib/portfolio";
import { can } from "@/lib/roles";
import { canReleasePayouts } from "@/lib/servicing";
import { canAnswerSupport, listTickets } from "@/lib/support";

import { useMe } from "../shell/MeContext";
import { badgeText } from "../shell/NavCounts";

/** A count we may not know yet (null while loading) or could not load ("error"). */
type Count = { kind: "loading" } | { kind: "error" } | { kind: "loaded"; value: number; more?: boolean; extra?: number };
type Money = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: Portfolio };

const KAMPALA = "Africa/Kampala";
const hourIn = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, hour: "numeric", hour12: false });
const dayIn = new Intl.DateTimeFormat("en-GB", { timeZone: KAMPALA, weekday: "long", day: "numeric", month: "long" });

export function greeting(now: Date): string {
  const h = Number(hourIn.format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

interface Task {
  key: string;
  title: string;
  icon: LucideIcon;
  count: Count;
  /** What the number means, in a few words, once it is known. */
  hint: (value: number, extra?: number) => string;
  action: { href: string; label: string };
}

function countText(c: Count): string | null {
  if (c.kind === "loading") return null;
  if (c.kind === "error") return "Not available";
  return badgeText(c.value, c.more);
}

/**
 * Home: a greeting, "Needs you now" (one card per kind of work this person can do, each with its
 * number and one button to the filtered list), then "Money" in four plain figures for roles that
 * may read the loan book. No charts: Reports has those.
 */
export function HomeView() {
  const me = useMe();
  const decidesLoans = can(me.roles, "decideApplications");
  const checksIds = can(me.roles, "decideIdentity");
  const answersChats = canAnswerSupport(me.roles);
  const sendsMoney = canReleasePayouts(me.roles);
  const readsMoney = canReadPortfolio(me.roles);
  const needsPortfolio = readsMoney || sendsMoney;

  const [now] = useState(() => new Date());
  const [loans, setLoans] = useState<Count>({ kind: "loading" });
  const [ids, setIds] = useState<Count>({ kind: "loading" });
  const [chats, setChats] = useState<Count>({ kind: "loading" });
  const [money, setMoney] = useState<Money>({ kind: "loading" });

  const loadPortfolio = useCallback(async () => {
    setMoney({ kind: "loading" });
    const result = await getPortfolio();
    setMoney(result.ok ? { kind: "loaded", data: result.data } : { kind: "error", error: result });
  }, []);

  useEffect(() => {
    let alive = true;
    if (decidesLoans) {
      void getMetrics().then((r) => alive && setLoans(r.ok ? { kind: "loaded", value: r.data.open_applications, extra: r.data.sla_breaches } : { kind: "error" }));
    }
    if (checksIds) {
      void listIdentityReviews("pending").then((r) => alive && setIds(r.ok ? { kind: "loaded", value: r.data.items.length, more: r.data.next_cursor !== null } : { kind: "error" }));
    }
    if (answersChats) {
      void listTickets("open", null, 100).then((r) =>
        alive && setChats(r.ok && Array.isArray(r.data?.items) ? { kind: "loaded", value: r.data.items.length, more: r.data.next_cursor !== null } : { kind: "error" }),
      );
    }
    if (needsPortfolio) void loadPortfolio();
    return () => {
      alive = false;
    };
  }, [decidesLoans, checksIds, answersChats, needsPortfolio, loadPortfolio]);

  const notSent: Count =
    money.kind === "loaded" ? { kind: "loaded", value: money.data.loans_by_status?.payout_failed ?? 0 } : money.kind === "error" ? { kind: "error" } : { kind: "loading" };

  const tasks: Task[] = [
    decidesLoans
      ? {
          key: "loans",
          title: "Loans to approve",
          icon: Inbox,
          count: loans,
          hint: (n: number, late = 0) => (n === 0 ? "No requests waiting." : late > 0 ? `${late} waiting too long. Start with those.` : "None waiting too long."),
          action: { href: "/applications?view=open", label: "Review requests" },
        }
      : null,
    checksIds
      ? {
          key: "ids",
          title: "IDs to check",
          icon: IdCard,
          count: ids,
          hint: (n: number) => (n === 0 ? "No ID checks waiting." : "National IDs waiting for a check, oldest first."),
          action: { href: "/id-checks?status=pending", label: "Check IDs" },
        }
      : null,
    answersChats
      ? {
          key: "chats",
          title: "Chats to answer",
          icon: MessagesSquare,
          count: chats,
          hint: (n: number) => (n === 0 ? "No customer is waiting for a reply." : "Customers waiting for a reply."),
          action: { href: "/support?status=open", label: "Answer chats" },
        }
      : null,
    sendsMoney
      ? {
          key: "money-not-sent",
          title: "Money not sent",
          icon: TriangleAlert,
          count: notSent,
          hint: (n: number) => (n === 0 ? "Every approved loan was paid out." : "Approved loans whose money did not reach the customer."),
          action: { href: "/loans?status=payout_failed", label: "See these loans" },
        }
      : null,
  ].filter((t) => t !== null);

  const first = (me.display_name ?? "").trim().split(/\s+/)[0];
  const figures = money.kind === "loaded" ? primaryFigures(money.data) : null;

  return (
    <>
      <PageHeader title={first ? `${greeting(now)}, ${first}` : greeting(now)} description={dayIn.format(now)} />

      <div className="grid gap-10">
        {tasks.length ? (
          <section aria-labelledby="needs-heading" className="grid gap-4">
            <h2 id="needs-heading" className="text-lg font-semibold tracking-tight">
              Needs you now
            </h2>
            <div className={`grid gap-4 sm:grid-cols-2 ${tasks.length > 2 ? "xl:grid-cols-4" : ""}`}>
              {tasks.map((task) => {
                const text = countText(task.count);
                const waiting = task.count.kind === "loaded" && task.count.value > 0;
                return (
                  <StatCard
                    key={task.key}
                    label={task.title}
                    icon={task.icon}
                    size="lg"
                    tone={waiting ? "attention" : task.count.kind === "loaded" ? "calm" : "default"}
                    value={text === null ? null : task.count.kind === "error" ? <span className="text-base font-medium text-muted-foreground">{text}</span> : text}
                    hint={task.count.kind === "loaded" ? task.hint(task.count.value, task.count.extra) : task.count.kind === "error" ? "We couldn't load this number. The list still works." : undefined}
                    action={task.action}
                  />
                );
              })}
            </div>
          </section>
        ) : null}

        {readsMoney ? (
          <section aria-labelledby="money-heading" className="grid gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="money-heading" className="text-lg font-semibold tracking-tight">
                Money
              </h2>
              {figures && money.kind === "loaded" && money.data.currencies.length > 1 ? (
                <p className="text-sm text-muted-foreground">
                  In {figures.currency}.{" "}
                  <Link href="/portfolio" className="font-medium text-foreground underline underline-offset-4 hover:no-underline">
                    Other currencies are in Reports
                  </Link>
                  .
                </p>
              ) : null}
            </div>
            {money.kind === "error" ? (
              <ErrorState error={money.error} onRetry={() => void loadPortfolio()} title="Couldn't load the money figures" />
            ) : money.kind === "loaded" && !figures ? (
              <p className="rounded-xl border border-dashed border-border bg-card/50 p-6 text-sm text-muted-foreground">No loans have been paid out yet, so there is no money to show.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Lent out" icon={Banknote} value={figures ? moneyIn(figures.disbursed_total, figures.currency) : null} hint="Sent to customers so far" />
                <StatCard label="Paid back" icon={CircleCheck} value={figures ? moneyIn(figures.repaid_total, figures.currency) : null} hint="Repaid by customers so far" />
                <StatCard label="Still owed" icon={Clock} value={figures ? moneyIn(figures.outstanding_balance, figures.currency) : null} hint="On loans being repaid" />
                <StatCard
                  label="Late"
                  icon={TriangleAlert}
                  value={figures ? moneyIn(figures.overdue_amount, figures.currency) : null}
                  // overdue_count counts late loans; a borrower has one active loan at a time, so it is
                  // also the number of people.
                  hint={figures ? (figures.overdue_count === 0 ? "Nobody is late" : `${figures.overdue_count} ${figures.overdue_count === 1 ? "person is" : "people are"} late`) : undefined}
                  tone={figures && figures.overdue_count > 0 ? "attention" : "default"}
                  action={figures && figures.overdue_count > 0 ? { href: "/collections", label: "See late payers" } : undefined}
                />
              </div>
            )}
          </section>
        ) : null}

        {!tasks.length && !readsMoney ? <NothingHere /> : null}
      </div>
    </>
  );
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
