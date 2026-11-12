"use client";

import type { OriginationMetrics, Portfolio, PortfolioFigures } from "@lendwise/api-types";
import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getMetrics, listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import { canReadPortfolio, moneyIn, payoutsToWatch, primaryFigures } from "@/lib/portfolio";
import { can } from "@/lib/roles";

import { Icon, type IconName } from "../Icon";
import { CountUp } from "../motion/CountUp";
import { useMe } from "../shell/MeContext";
import { badgeText } from "../shell/NavCounts";
import { ErrorState, LoadingState, PageHeader } from "../StateViews";
import { SectionCard, type Tone } from "../Stats";
import { BarList, overdueRows, PortfolioSection, usePortfolio } from "./Portfolio";
import { SubmittedChart } from "./SubmittedChart";

type Load<T> = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; data: T };
type IdCount = { count: number; more: boolean } | null;
type IdCounts = Record<"pending" | "verified" | "rejected", IdCount>;

/** Count from the first page of a list ("25+" when the backend has another page); null if unknown. */
async function countOf(status: "pending" | "verified" | "rejected"): Promise<IdCount> {
  const result = await listIdentityReviews(status);
  return result.ok ? { count: result.data.items.length, more: result.data.next_cursor !== null } : null;
}

const show = (c: IdCount) => (c ? badgeText(c.count, c.more) : null);

const hourInKampala = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "numeric", hour12: false });
function greeting(now: Date): string {
  const h = Number(hourInKampala.format(now));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const TONE_RING: Record<Tone, string> = {
  good: "bg-tone-good-wash text-tone-good",
  pending: "bg-tone-pending-wash text-tone-pending-icon",
  problem: "bg-tone-problem-wash text-tone-problem",
  info: "bg-tone-info-wash text-tone-info",
};

interface QueueItem {
  key: string;
  href: string;
  icon: IconName;
  tone: Tone;
  title: string;
  /** null while unknown. */
  count: number | null;
  countText?: string;
  detail: string;
  action: string;
}

function QueueCard({ item, index }: { item: QueueItem; index: number }) {
  const unknown = item.count === null;
  return (
    <motion.li initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + index * 0.06, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
      <Link href={item.href} className="lift group flex h-full flex-col gap-4 rounded-[16px] border border-line bg-surface p-4 text-text sm:p-5">
        <span className="flex items-start justify-between gap-3">
          <span aria-hidden="true" className={`flex size-11 items-center justify-center rounded-[12px] ${TONE_RING[item.tone]}`}>
            <Icon name={item.icon} size={22} />
          </span>
          {unknown ? (
            <span className="text-sm font-semibold text-text-muted">Not available</span>
          ) : (
            <CountUp value={item.count ?? 0} final={item.countText ?? String(item.count)} format={(n) => String(Math.round(n))} className="text-[2rem] font-bold leading-none tracking-tight" />
          )}
        </span>
        <span className="flex-1">
          <span className="block font-semibold">{item.title}</span>
          <span className="mt-0.5 block text-sm text-text-muted">{item.detail}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-brand-green-text">
          {item.action}
          <Icon name="arrow-right" size={16} className="transition-transform group-hover:translate-x-1" />
        </span>
      </Link>
    </motion.li>
  );
}

function queueItems(opts: { seesIds: boolean; seesApps: boolean; ids: IdCounts | null; metrics: OriginationMetrics | null; portfolio: Portfolio | null; seesPortfolio: boolean }): QueueItem[] {
  const items: QueueItem[] = [];
  const { ids, metrics, portfolio } = opts;
  if (opts.seesIds) {
    const pending = ids?.pending ?? null;
    items.push({
      key: "ids",
      href: "/id-checks?status=pending",
      icon: "id-card",
      tone: "pending",
      title: "ID checks to review",
      count: pending ? pending.count : null,
      countText: show(pending) ?? undefined,
      detail: "National IDs waiting for an officer, oldest first.",
      action: "Review ID checks",
    });
  }
  if (opts.seesApps) {
    const late = metrics?.sla_breaches ?? 0;
    items.push({
      key: "apps",
      href: "/applications?view=open",
      icon: "inbox",
      tone: late > 0 ? "problem" : "info",
      title: "Applications awaiting a decision",
      count: metrics ? metrics.open_applications : null,
      detail: late > 0 ? `${late} past the SLA. Start with those.` : "None past the SLA.",
      action: "Open the queue",
    });
  }
  if (opts.seesPortfolio) {
    const failed = portfolio?.loans_by_status?.payout_failed ?? 0;
    items.push({
      key: "payouts",
      href: "/payments?kind=payout",
      icon: "banknote",
      tone: failed > 0 ? "problem" : "pending",
      title: "Payouts to watch",
      count: portfolio ? payoutsToWatch(portfolio) : null,
      detail: failed > 0 ? `${failed} failed: reconcile before retrying.` : "Loans waiting for their money to go out.",
      action: "See payouts",
    });
    const figures = portfolio ? primaryFigures(portfolio) : null;
    items.push({
      key: "overdue",
      href: "/collections",
      icon: "calendar-check",
      tone: (figures?.overdue_count ?? 0) > 0 ? "problem" : "good",
      title: "Overdue loans",
      count: portfolio ? (figures?.overdue_count ?? 0) : null,
      detail: figures && figures.overdue_count > 0 ? `${moneyIn(figures.overdue_amount, figures.currency)} overdue in total.` : "Nobody is behind on repayments.",
      action: "Go to collections",
    });
  }
  return items;
}

/** Home: greeting, the loan book (count-up KPIs), today's queue, charts and origination figures. */
export function HomeView() {
  const me = useMe();
  const seesIds = can(me.roles, "identityReviews");
  const seesApps = can(me.roles, "applications");
  const seesPortfolio = canReadPortfolio(me.roles);
  const [metrics, setMetrics] = useState<Load<OriginationMetrics>>({ kind: "loading" });
  const [ids, setIds] = useState<IdCounts | null>(null);
  const [portfolio, reloadPortfolio] = usePortfolio(seesPortfolio);
  const [now] = useState(() => new Date());

  const fetchAll = useCallback(async () => {
    setMetrics({ kind: "loading" });
    const [m, pending, verified, rejected] = await Promise.all([
      getMetrics(),
      seesIds ? countOf("pending") : null,
      seesIds ? countOf("verified") : null,
      seesIds ? countOf("rejected") : null,
    ]);
    setMetrics(m.ok ? { kind: "loaded", data: m.data } : { kind: "error", error: m });
    if (seesIds) setIds({ pending, verified, rejected });
  }, [seesIds]);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const first = (me.display_name ?? "").trim().split(/\s+/)[0];
  const queue = queueItems({
    seesIds,
    seesApps,
    ids,
    metrics: metrics.kind === "loaded" ? metrics.data : null,
    portfolio: portfolio?.kind === "loaded" ? portfolio.data : null,
    seesPortfolio,
  });

  return (
    <>
      <PageHeader
        eyebrow={<span className="eyebrow">Dashboard</span>}
        title={first ? `${greeting(now)}, ${first}` : greeting(now)}
        lead="Here is what needs you today. Figures come from the lending service."
        actions={
          seesApps ? (
            <Link href="/applications?view=open" className="btn-primary btn-sm shadow-[var(--glow-mint)]">
              <Icon name="inbox" size={18} />
              Open the queue
            </Link>
          ) : null
        }
      />

      <div className="space-y-8">
        {portfolio ? (
          <section aria-labelledby="book-heading" className="space-y-4">
            <h2 id="book-heading" className="text-lg font-semibold">
              Loan book
            </h2>
            <PortfolioSection load={portfolio} onRetry={reloadPortfolio} charts={false} />
          </section>
        ) : null}

        {queue.length ? (
          <section aria-labelledby="queue-heading" className="space-y-4">
            <h2 id="queue-heading" className="text-lg font-semibold">
              Today&apos;s queue
            </h2>
            <ul className={`grid gap-4 sm:grid-cols-2 ${queue.length > 2 ? "xl:grid-cols-4" : ""}`}>
              {queue.map((item, i) => (
                <QueueCard key={item.key} item={item} index={i} />
              ))}
            </ul>
          </section>
        ) : null}

        {metrics.kind === "loading" ? <LoadingState label="Loading dashboard…" rows={3} /> : null}
        {metrics.kind === "error" ? <ErrorState error={metrics.error} onRetry={() => void fetchAll()} title="Couldn't load the dashboard" /> : null}

        {metrics.kind === "loaded" ? (
          <>
            <div className={`grid gap-6 ${portfolio?.kind === "loaded" ? "xl:grid-cols-[3fr_2fr]" : ""}`}>
              <section aria-labelledby="chart-heading" className="rounded-[16px] border border-line bg-surface p-4 shadow-[var(--card-glow)] sm:p-5">
                <h2 id="chart-heading" className="card-title">
                  Applications submitted per day
                </h2>
                {metrics.data.submitted_per_day.length === 0 ? <p className="text-text-muted">No submissions in this period yet.</p> : <SubmittedChart days={metrics.data.submitted_per_day} />}
              </section>
              {portfolio?.kind === "loaded" ? <PortfolioMiniCharts portfolio={portfolio.data} /> : null}
            </div>

            <section aria-labelledby="origination-heading" className="space-y-4">
              <h2 id="origination-heading" className="text-lg font-semibold">
                Origination
              </h2>
              <div className={`grid gap-6 ${seesIds ? "xl:grid-cols-2" : ""}`}>
                <SectionCard
                  title="Applications"
                  rows={[
                    { href: "/applications?view=open", label: "Open applications", value: metrics.data.open_applications, icon: "inbox", tone: "info" },
                    { href: "/applications?view=due", label: "Past the SLA", value: metrics.data.sla_breaches, icon: "triangle-alert", tone: metrics.data.sla_breaches > 0 ? "problem" : "good" },
                    { href: "/applications?view=decided", label: "Median hours to decision (30d)", value: metrics.data.median_hours_to_decision_30d, unit: "h", icon: "clock", tone: "pending" },
                    { href: "/applications?view=decided", label: "Approval rate (30d)", value: metrics.data.approval_rate_30d, unit: "%", icon: "circle-check", tone: "good" },
                  ]}
                />
                {seesIds ? (
                  <SectionCard
                    title="ID checks"
                    rows={[
                      { href: "/id-checks?status=pending", label: "Waiting for review", value: show(ids?.pending ?? null), icon: "hourglass", tone: "pending" },
                      { href: "/id-checks?status=verified", label: "Verified", value: show(ids?.verified ?? null), icon: "shield-check", tone: "good" },
                      { href: "/id-checks?status=rejected", label: "Rejected", value: show(ids?.rejected ?? null), icon: "circle-x", tone: "problem" },
                      { href: "/applications?view=decided", label: "90% decided within (30d)", value: metrics.data.p90_hours_to_decision_30d, unit: "h", icon: "clock", tone: "info" },
                    ]}
                  />
                ) : null}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </>
  );
}

/** Overdue money by days late, compact, beside the submissions chart. */
function PortfolioMiniCharts({ portfolio }: { portfolio: Portfolio }) {
  const figures = primaryFigures(portfolio);
  if (!figures) return null;
  return <OverdueChart figures={figures} />;
}

function OverdueChart({ figures }: { figures: PortfolioFigures }) {
  const rows = overdueRows(figures);
  return <BarList title="Overdue by days late" rows={rows} summary={`Overdue ${figures.currency} by days late: ${rows.map((r) => `${r.label} ${r.display}`).join("; ")}.`} />;
}
