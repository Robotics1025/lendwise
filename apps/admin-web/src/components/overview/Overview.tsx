"use client";

import type { ApplicationView, OriginationMetrics, PortfolioFigures } from "@lendwise/api-types";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { displayName, useMe } from "@/components/shell/MeContext";
import { useBorrowerNames } from "@/components/useBorrowerNames";
import { Icon, type IconName } from "@/components/ui/Icon";
import { KpiCard, PageHeading, Person, Skeleton, StatusPill } from "@/components/ui/kit";
import { getMetrics, listApplications } from "@/lib/client-api";
import { dayText, plainMoney, shortMoney } from "@/lib/money";
import { getPortfolio, primaryFigures } from "@/lib/portfolio";
import { applicationPill } from "@/lib/status";
import type { LoanView } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";

type Counts = Record<"active" | "repaid" | "awaiting_payout" | "payout_failed", number>;

/** Figma "LendWise / Overview". */
export function Overview() {
  const me = useMe();
  const first = displayName(me).split(" ")[0];
  const [figures, setFigures] = useState<PortfolioFigures | null | "error">(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [metrics, setMetrics] = useState<OriginationMetrics | null>(null);
  const [apps, setApps] = useState<ApplicationView[] | null>(null);
  const [loans, setLoans] = useState<Map<string, LoanView>>(new Map());

  useEffect(() => {
    let live = true;
    void getPortfolio().then((r) => {
      if (!live) return;
      if (!r.ok) return setFigures("error");
      setFigures(primaryFigures(r.data));
      const s = r.data.loans_by_status ?? {};
      setCounts({ active: s.active ?? 0, repaid: s.repaid ?? 0, awaiting_payout: s.awaiting_payout ?? 0, payout_failed: s.payout_failed ?? 0 });
    });
    void getMetrics().then((r) => live && r.ok && setMetrics(r.data));
    void listApplications({ limit: 50 }).then((r) => live && setApps(r.ok ? r.data.items : []));
    void listLoans({ limit: 200 }).then((r) => live && r.ok && Array.isArray(r.data) && setLoans(new Map(r.data.map((l) => [l.id, l]))));
    return () => {
      live = false;
    };
  }, []);

  const f = figures && figures !== "error" ? figures : null;
  const money = (v: string | undefined) => (figures === "error" ? "—" : f ? shortMoney(v, f.currency) : null);

  return (
    <>
      <PageHeading title="Overview" description={`Welcome back, ${first}. Here's how your loans are performing.`} />
      <section aria-label="Money" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard featured icon="wallet-3" label="Total money lent" value={money(f?.disbursed_total)} />
        <KpiCard icon="empty-wallet" label="Outstanding balance" value={money(f?.outstanding_balance)} />
        <KpiCard icon="money-recive" label="Total repaid" value={money(f?.repaid_total)} />
        <KpiCard icon="clock" label="Overdue amount" value={money(f?.overdue_amount)} />
      </section>
      <div className="mt-8 grid gap-6 xl:grid-cols-[600fr_408fr]">
        <ApplicationsChart metrics={metrics} apps={apps} />
        <LoanBreakdown counts={counts} />
      </div>
      <div className="mt-8 grid gap-6 xl:grid-cols-[328fr_680fr]">
        <NeedsAttention open={metrics?.open_applications ?? null} delayed={metrics?.sla_breaches ?? null} overdue={f ? f.overdue_count : figures === "error" ? 0 : null} />
        <RecentApplications apps={apps} loans={loans} />
      </div>
    </>
  );
}

const shortDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Kampala" });
const kampala = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(d);

/** "Loan applications · Last 7 days": a line over four grid rows. */
function ApplicationsChart({ metrics, apps }: { metrics: OriginationMetrics | null; apps: ApplicationView[] | null }) {
  const days = useMemo(() => {
    const out: { key: string; label: string; count: number }[] = [];
    const now = Date.now();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now - i * 86_400_000);
      out.push({ key: kampala(d), label: shortDay.format(d), count: 0 });
    }
    const byDay = new Map((metrics?.submitted_per_day ?? []).map((x) => [x.date, x.count]));
    for (const d of out) d.count = byDay.get(d.key) ?? 0;
    if (!metrics && apps)
      for (const a of apps) {
        const day = out.find((d) => d.key === kampala(new Date(a.submitted_at)));
        if (day) day.count++;
      }
    return out;
  }, [metrics, apps]);
  const top = Math.max(30, Math.ceil(Math.max(...days.map((d) => d.count)) / 10) * 10);
  const ticks = [top, (top * 2) / 3, top / 3, 0].map((v) => Math.round(v));
  const W = 520;
  const H = 168;
  const pts = days.map((d, i) => [(i * W) / 6, H - (d.count / top) * H] as const);
  const path = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const total = days.reduce((s, d) => s + d.count, 0);

  return (
    <section aria-label="Loan applications, last 7 days" className="lw-rise flex h-[360px] flex-col gap-6 rounded-2xl bg-surface px-5 py-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink">Loan applications</h2>
        <span className="text-xs text-ink-2">Last 7 days</span>
      </div>
      <div className="relative min-h-0 flex-1">
        {ticks.map((t, i) => (
          <div key={i} className="absolute inset-x-0 flex items-center gap-2" style={{ top: `${(i / 3) * 168}px` }}>
            <span className="w-6 text-[11px] text-ink-2">{t}</span>
            <span className="h-px flex-1 bg-line-soft" />
          </div>
        ))}
        <svg
          viewBox={`-4 -4 ${W + 8} ${H + 8}`}
          preserveAspectRatio="none"
          className="absolute left-8 right-2 top-0 h-[176px] w-[calc(100%-40px)]"
          role="img"
          aria-label={`${total} applications in the last 7 days`}
        >
          <path d={path} fill="none" stroke="#5954ff" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="lw-draw" />
        </svg>
        <div className="absolute inset-x-0 bottom-0 ml-8 flex justify-between">
          {days.map((d) => (
            <span key={d.key} className="whitespace-nowrap text-[10px] text-ink-2 sm:text-[11px]">
              {d.label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

const SLICES: { key: keyof Counts; label: string; color: string }[] = [
  { key: "active", label: "Active", color: "#5954ff" },
  { key: "repaid", label: "Repaid", color: "#16834a" },
  { key: "awaiting_payout", label: "Awaiting payout", color: "#bebbff" },
  { key: "payout_failed", label: "Payout failed", color: "#e5737f" },
];

/** "Loan breakdown": donut with the total in the middle and a legend. */
function LoanBreakdown({ counts }: { counts: Counts | null }) {
  const total = counts ? SLICES.reduce((s, x) => s + counts[x.key], 0) : 0;
  const R = 70;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <section aria-label="Loan breakdown" className="lw-rise flex h-auto min-h-[360px] flex-col gap-6 rounded-2xl bg-surface px-5 py-6 sm:h-[360px]">
      <h2 className="text-lg font-semibold text-ink">Loan breakdown</h2>
      <div className="flex flex-1 flex-col items-center gap-5 sm:flex-row">
        <div className="relative size-[180px] shrink-0">
          <svg viewBox="0 0 180 180" className="size-full -rotate-90" aria-hidden="true">
            <circle cx="90" cy="90" r={R} fill="none" stroke="#efedff" strokeWidth="22" />
            {counts && total > 0
              ? SLICES.map((s) => {
                  const len = (counts[s.key] / total) * C;
                  const el = <circle key={s.key} cx="90" cy="90" r={R} fill="none" stroke={s.color} strokeWidth="22" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />;
                  offset += len;
                  return el;
                })
              : null}
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            {counts ? <span className="text-2xl font-bold text-ink">{total.toLocaleString("en-US")}</span> : <Skeleton className="mx-auto h-7 w-10" />}
            <span className="text-[11px] text-ink-2">Total loans</span>
          </div>
        </div>
        <ul className="grid w-full flex-1 gap-2">
          {SLICES.map((s) => (
            <li key={s.key} className="flex min-h-[23px] items-center gap-2">
              <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="flex-1 text-xs text-ink-2">{s.label}</span>
              <span className="text-xs font-semibold text-ink">{counts ? counts[s.key] : "…"}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function NeedsAttention({ open, delayed, overdue }: { open: number | null; delayed: number | null; overdue: number | null }) {
  const items: { icon: IconName; label: string; value: number | null; href: string }[] = [
    { icon: "document-text", label: "Open applications", value: open, href: "/applications" },
    { icon: "clock", label: "Delayed applications", value: delayed, href: "/applications?delayed=1" },
    { icon: "warning-2", label: "Overdue loans", value: overdue, href: "/loans/overdue" },
  ];
  return (
    <section aria-label="Needs attention" className="lw-rise flex flex-col gap-4 rounded-2xl bg-surface px-5 py-6">
      <h2 className="text-base font-semibold text-ink">Needs attention</h2>
      {items.map((i) => (
        <Link key={i.label} href={i.href} className="group flex h-[72px] items-center gap-3 rounded-xl bg-canvas px-3 transition-colors hover:bg-lavender-100">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface">
            <Icon name={i.icon} className="text-ink" />
          </span>
          <span className="flex-1 text-sm font-medium text-ink">{i.label}</span>
          <span className="text-lg font-bold text-brand tabular-nums">{i.value ?? "…"}</span>
          <Icon name="arrow-down" className="size-4 shrink-0 -rotate-90 text-ink-2 transition-transform group-hover:translate-x-0.5" />
        </Link>
      ))}
    </section>
  );
}

function RecentApplications({ apps, loans }: { apps: ApplicationView[] | null; loans: Map<string, LoanView> }) {
  const recent = (apps ?? []).slice(0, 3);
  const names = useBorrowerNames(recent.map((a) => a.borrower_id));
  return (
    <section aria-label="Recent applications" className="lw-rise flex flex-col gap-3 overflow-hidden rounded-2xl bg-surface px-5 py-6">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-ink">Recent applications</h2>
        <Link href="/applications" className="text-xs font-medium text-brand">
          View all
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed text-left">
          <colgroup>
            <col className="w-[34%]" />
            <col className="w-[18%]" />
            <col className="w-[20%]" />
            <col className="w-[28%]" />
          </colgroup>
          <thead>
            <tr className="bg-canvas text-sm font-semibold text-ink-2">
              {["Applicant", "Date", "Amount (UGX)", "Status"].map((h) => (
                <th key={h} scope="col" className="h-[52px] px-4 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {apps === null
              ? [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={4} className="h-14 px-4">
                      <Skeleton className="h-4 w-full" />
                    </td>
                  </tr>
                ))
              : recent.map((a) => (
                  <tr key={a.id} className="h-16 border-b border-[#e7e5ed] last:border-b-0">
                    <td className="px-4">
                      <Link href={`/applications?open=${encodeURIComponent(a.id)}`} className="block rounded-lg hover:opacity-80">
                        <Person name={names[a.borrower_id] ?? "Customer"} />
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-4 text-sm text-ink">{dayText(a.submitted_at)}</td>
                    <td className="px-4 text-sm text-ink tabular-nums">{plainMoney(a.amount)}</td>
                    <td className="px-4">
                      <StatusPill status={applicationPill(a.status, loans.get(a.id))} />
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
        {apps?.length === 0 ? <p className="py-8 text-center text-xs text-ink-2">New applications will appear here.</p> : null}
      </div>
    </section>
  );
}
