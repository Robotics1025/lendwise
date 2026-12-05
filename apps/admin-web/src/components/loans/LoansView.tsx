"use client";

import type { PortfolioFigures } from "@lendwise/api-types";
import { CalendarX, TriangleAlert, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { KpiCard, shortMoney } from "@/components/lw/kit";

import { Skeleton } from "@/components/ui/skeleton";
import { loansHref, type LoansTab } from "@/lib/loans";
import { getPortfolio, primaryFigures } from "@/lib/portfolio";
import { canReadCustomers, type LoanFilter, type LoanView, type PaymentKind } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

import { useMe } from "../shell/MeContext";
import { FETCH_LIMIT, LoanTable, type Load } from "./LoanTable";
import { PaymentsView } from "./PaymentsView";

export interface LoansViewState {
  tab: LoansTab;
  status: LoanFilter;
  kind: PaymentKind | "";
}

/** Old links still work: ?tab=late opens the list filtered to late loans; ?tab=payments the whole list. */
function statusFrom(view: LoansViewState): LoanFilter {
  return view.tab === "late" ? "overdue" : view.tab === "payments" ? "all" : view.status;
}

/**
 * /loans: one list. Four counts from the loan book on top, then every loan with a Status
 * dropdown (Late is one of its choices). A loan opens in a side drawer with its payments and
 * actions; the status lives in the address (`?status=overdue`).
 */
export function LoansView({ initial }: { initial: LoansViewState }) {
  const me = useMe();
  const router = useRouter();
  const canOpenCustomers = canReadCustomers(me.roles);

  // The address can change under us (a link to /loans?status=overdue from Home): follow it.
  const [status, setStatus] = useState(() => statusFrom(initial));
  const [seen, setSeen] = useState(initial);
  if (seen.tab !== initial.tab || seen.status !== initial.status || seen.kind !== initial.kind) {
    setSeen(initial);
    setStatus(statusFrom(initial));
  }
  function go(next: LoanFilter) {
    setStatus(next);
    router.replace(loansHref({ tab: "all", status: next }), { scroll: false });
  }

  const [all, setAll] = useState<Load<LoanView[]>>({ kind: "loading" });
  const fetchAll = useCallback(async () => {
    setAll({ kind: "loading" });
    const result = await listLoans({ limit: FETCH_LIMIT });
    setAll(result.ok ? { kind: "loaded", items: result.data } : { kind: "error", error: result });
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const [portfolio, setPortfolio] = useState<PortfolioFigures | null | "error">(null);
  const [byStatus, setByStatus] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    let live = true;
    void getPortfolio().then((r) => {
      if (!live) return;
      setPortfolio(r.ok ? (primaryFigures(r.data) ?? "error") : "error");
      if (r.ok) setByStatus(r.data.loans_by_status);
    });
    return () => {
      live = false;
    };
  }, []);

  if (initial.tab === "payments") return <PaymentsView initialKind={initial.kind} />;
  const overdue = status === "overdue";
  const f = portfolio === "error" ? null : portfolio;
  const failed = portfolio === "error";

  return (
    <div className="grid gap-8">
      {overdue ? (
        <>
          <PageHeader title="Overdue loans" description="Customers who have missed a payment." />
          <OverdueSummary figures={f} failed={failed} />
        </>
      ) : (
        <>
          <PageHeader title="All loans" description="Every loan after the customer accepts the offer." />
          <PortfolioSummary figures={f} failed={failed} byStatus={byStatus} />
        </>
      )}
      <LoanTable all={all} onRetryAll={() => void fetchAll()} status={status} onStatus={go} canOpenCustomers={canOpenCustomers} tabs={!overdue} />
    </div>
  );
}

const pct = (part: string, whole: string) => {
  const w = Number(whole);
  return w > 0 ? Math.min(100, Math.round((Number(part) / w) * 100)) : 0;
};

/** Figma "All loans": the purple outstanding-balance card and the loan portfolio counts. */
function PortfolioSummary({ figures: f, failed, byStatus }: { figures: PortfolioFigures | null; failed: boolean; byStatus: Record<string, number> | null }) {
  const show = (v: (x: PortfolioFigures) => string) => (failed ? "—" : f ? v(f) : null);
  const repaidPct = f ? pct(f.repaid_total, f.disbursed_total) : 0;
  const counts: { label: string; key: string; dot: string }[] = [
    { label: "Active", key: "active", dot: "bg-[#16834a]" },
    { label: "Repaid", key: "repaid", dot: "bg-[#9a9aa6]" },
    { label: "Awaiting payout", key: "awaiting_payout", dot: "bg-[#e0a100]" },
    { label: "Payout failed", key: "payout_failed", dot: "bg-[#c62828]" },
  ];
  return (
    <section aria-label="Loan book" className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="lw-rise grid gap-6 rounded-2xl bg-primary p-6 text-white">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-full bg-[#4944df]">
            <Wallet aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </span>
          <p className="text-sm">Outstanding balance</p>
        </div>
        {show((x) => shortMoney(x.outstanding_balance, x.currency)) === null ? (
          <Skeleton className="h-9 w-40 bg-white/30" />
        ) : (
          <p className="text-3xl font-bold tabular-nums">{show((x) => shortMoney(x.outstanding_balance, x.currency))}</p>
        )}
        <div className="grid gap-2">
          <div className="flex justify-between text-xs">
            <span>Portfolio repaid</span>
            <span className="font-semibold tabular-nums">{failed ? "—" : `${repaidPct}%`}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/25" role="progressbar" aria-label="Portfolio repaid" aria-valuenow={repaidPct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-white transition-[width] duration-700" style={{ width: `${repaidPct}%` }} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 border-t border-white/20 pt-4">
          <div>
            <p className="text-xs text-white/80">Total disbursed</p>
            <p className="text-lg font-semibold tabular-nums">{show((x) => shortMoney(x.disbursed_total, x.currency)) ?? "…"}</p>
          </div>
          <div>
            <p className="text-xs text-white/80">Total repaid</p>
            <p className="text-lg font-semibold tabular-nums">{show((x) => shortMoney(x.repaid_total, x.currency)) ?? "…"}</p>
          </div>
        </div>
      </div>
      <div className="rounded-2xl bg-card p-6">
        <h2 className="mb-4 text-base font-semibold text-foreground">Loan portfolio</h2>
        <ul className="grid gap-4">
          {counts.map((c) => (
            <li key={c.key} className="flex items-center gap-3 text-sm">
              <span aria-hidden="true" className={cn("size-2.5 rounded-full", c.dot)} />
              <span className="text-muted-foreground">{c.label}</span>
              <span className="ml-auto font-semibold tabular-nums text-foreground">{byStatus ? (byStatus[c.key] ?? 0).toLocaleString("en-US") : failed ? "—" : "…"}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Figma "Overdue loans": total overdue, over 30 days, and the 1–7 / 8–30 / 31+ day breakdown. */
function OverdueSummary({ figures: f, failed }: { figures: PortfolioFigures | null; failed: boolean }) {
  const bucket = (b: string) => f?.buckets?.find((x) => x.bucket === b);
  const over30 = bucket("31+");
  const total = f ? Number(f.overdue_amount) : 0;
  const rows: { key: string; label: string; risk: string; bar: string }[] = [
    { key: "1-7", label: "1–7 days", risk: "Low risk", bar: "bg-[#e0a100]" },
    { key: "8-30", label: "8–30 days", risk: "Medium risk", bar: "bg-[#f97316]" },
    { key: "31+", label: "31+ days", risk: "High risk", bar: "bg-[#c62828]" },
  ];
  const v = (x: string | null) => (failed ? "—" : x);
  return (
    <section aria-label="Overdue figures" className="grid gap-6 lg:grid-cols-[1fr_1fr_1.4fr]">
      <KpiCard
        featured
        icon={TriangleAlert}
        label="Total overdue amount"
        value={v(f ? shortMoney(f.overdue_amount, f.currency) : null)}
        note={f ? `${f.overdue_count} ${f.overdue_count === 1 ? "loan" : "loans"}` : undefined}
      />
      <KpiCard
        icon={CalendarX}
        label="Over 30 days"
        value={v(f ? shortMoney(over30?.amount ?? 0, f.currency) : null)}
        note={f ? `${over30?.count ?? 0} ${over30?.count === 1 ? "loan" : "loans"}` : undefined}
      />
      <div className="rounded-2xl bg-card p-6">
        <h2 className="mb-4 text-base font-semibold text-foreground">Overdue breakdown</h2>
        <ul className="grid gap-4">
          {rows.map((r) => {
            const b = bucket(r.key);
            const share = total > 0 && b ? Math.round((Number(b.amount) / total) * 100) : 0;
            return (
              <li key={r.key} className="grid gap-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-foreground">
                    {r.label} <span className="text-xs text-muted-foreground">· {r.risk}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{failed ? "—" : f ? `${b?.count ?? 0} · ${shortMoney(b?.amount ?? 0, f.currency)}` : "…"}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-background">
                  <div className={cn("h-full rounded-full transition-[width] duration-700", r.bar)} style={{ width: `${share}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
