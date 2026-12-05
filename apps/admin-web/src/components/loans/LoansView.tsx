"use client";

import type { PortfolioFigures } from "@lendwise/api-types";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { Icon } from "@/components/lw/Icon";
import { plainMoney, shortMoney } from "@/components/lw/kit";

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
          <PageHeader title="Overdue loans" description="Track missed repayments and prioritize outstanding balances." />
          <OverdueSummary figures={f} failed={failed} />
        </>
      ) : (
        <>
          <PageHeader title="All loans" description="Monitor and manage customer loans throughout their lifecycle." />
          <PortfolioSummary figures={f} failed={failed} byStatus={byStatus} />
        </>
      )}
      <LoanTable all={all} onRetryAll={() => void fetchAll()} status={status} onStatus={go} canOpenCustomers={canOpenCustomers} tabs={!overdue} />
    </div>
  );
}

const full = (amount: string | number, currency = "UGX") => `${currency} ${plainMoney(amount)}`;

/** Figma "All loans": the purple outstanding-balance card and the loan portfolio counts. */
function PortfolioSummary({ figures: f, failed, byStatus }: { figures: PortfolioFigures | null; failed: boolean; byStatus: Record<string, number> | null }) {
  const total = f ? Number(f.disbursed_total) : 0;
  const repaidPct = f && total > 0 ? Math.min(100, Math.round((Number(f.repaid_total) / total) * 100)) : 0;
  const overdueCount = f?.overdue_count ?? null;
  const count = (key: string) => (byStatus ? (byStatus[key] ?? 0) : null);
  const activeCount = count("active");
  const rows: { label: string; value: number | null; tone: string }[] = [
    { label: "Active loans", value: activeCount === null ? null : activeCount - (overdueCount ?? 0), tone: "text-foreground" },
    { label: "Overdue loans", value: overdueCount, tone: "text-[#c62828]" },
    { label: "Repaid loans", value: count("repaid"), tone: "text-[#16834a]" },
  ];
  return (
    <section aria-label="Loan book" className="grid gap-6 lg:grid-cols-[648fr_360fr]">
      <div className="lw-rise flex min-h-[236px] flex-col rounded-2xl bg-primary px-6 py-6 text-white">
        <div className="flex items-start justify-between">
          <p className="text-sm font-medium">Outstanding balance</p>
          <Icon name="wallet-3" className="text-white" />
        </div>
        {f ? (
          <p className="mt-4 text-[32px] font-bold leading-tight tabular-nums">{full(f.outstanding_balance, f.currency)}</p>
        ) : failed ? (
          <p className="mt-4 text-[32px] font-bold">—</p>
        ) : (
          <Skeleton className="mt-4 h-10 w-64 bg-white/30" />
        )}
        <div className="mt-5 flex justify-between text-xs">
          <span>Portfolio repaid</span>
          <span className="font-medium tabular-nums">{failed ? "—" : `${repaidPct}%`}</span>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#8d8aff]" role="progressbar" aria-label="Portfolio repaid" aria-valuenow={repaidPct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-white transition-[width] duration-700" style={{ width: `${repaidPct}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs">Total disbursed</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{f ? shortMoney(f.disbursed_total, f.currency) : "—"}</p>
          </div>
          <div>
            <p className="text-xs">Total repaid</p>
            <p className="mt-1 text-lg font-bold tabular-nums">{f ? shortMoney(f.repaid_total, f.currency) : "—"}</p>
          </div>
        </div>
      </div>
      <div className="rounded-2xl bg-card px-6 py-6">
        <h2 className="text-base font-semibold text-foreground">Loan portfolio</h2>
        <ul className="mt-2 divide-y divide-border">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between py-3.5">
              <span className="text-sm text-muted-foreground">{r.label}</span>
              <span className={cn("text-2xl font-bold tabular-nums", r.tone)}>{r.value === null ? (failed ? "—" : "…") : Math.max(0, r.value).toLocaleString("en-US")}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Figma "Overdue loans": the pink total-overdue card and the 1–7 / 8–30 / 31+ breakdown bar. */
function OverdueSummary({ figures: f, failed }: { figures: PortfolioFigures | null; failed: boolean }) {
  const bucket = (b: string) => f?.buckets?.find((x) => x.bucket === b);
  const over30 = bucket("31+");
  const parts: { key: string; label: string; color: string }[] = [
    { key: "1-7", label: "1–7 days", color: "#e8b84a" },
    { key: "8-30", label: "8–30 days", color: "#e5883e" },
    { key: "31+", label: "31+ days", color: "#c8384a" },
  ];
  const counts = parts.map((p) => bucket(p.key)?.count ?? 0);
  const sum = counts.reduce((a, b) => a + b, 0);
  const loans = (n: number) => `${n} ${n === 1 ? "loan" : "loans"}`;
  return (
    <section aria-label="Overdue figures" className="grid gap-6 lg:grid-cols-[360fr_648fr]">
      <div className="lw-rise flex min-h-[208px] flex-col rounded-2xl bg-[#fdecec] px-6 py-6 text-[#b3261e]">
        <div className="flex items-start justify-between">
          <p className="text-sm font-medium">Total overdue amount</p>
          <Icon name="warning-2" className="text-foreground" />
        </div>
        {f ? (
          <p className="mt-4 text-[32px] font-bold leading-tight tabular-nums">{full(f.overdue_amount, f.currency)}</p>
        ) : failed ? (
          <p className="mt-4 text-[32px] font-bold">—</p>
        ) : (
          <Skeleton className="mt-4 h-10 w-56" />
        )}
        <p className="mt-4 text-sm">{f ? `${loans(f.overdue_count)} require attention` : " "}</p>
        <div className="mt-auto flex items-center justify-between border-t border-[#f2c4c4] pt-4">
          <span className="text-xs">Over 30 days</span>
          <span className="text-base font-bold">{f ? loans(over30?.count ?? 0) : "—"}</span>
        </div>
      </div>
      <div className="rounded-2xl bg-card px-6 py-6">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">Overdue breakdown</h2>
          <span className="text-xs text-muted-foreground">By number of loans</span>
        </div>
        <div className="mt-4 flex h-4 overflow-hidden rounded-full bg-background" role="img" aria-label={parts.map((p, i) => `${p.label}: ${loans(counts[i]!)}`).join(", ")}>
          {parts.map((p, i) =>
            sum > 0 && counts[i]! > 0 ? <span key={p.key} className="h-full transition-[width] duration-700" style={{ width: `${(counts[i]! / sum) * 100}%`, background: p.color }} /> : null,
          )}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-4">
          {parts.map((p, i) => (
            <div key={p.key}>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.color }} />
                {p.label}
              </p>
              <p className="mt-1.5 text-2xl font-bold text-foreground tabular-nums">{failed ? "—" : f ? loans(counts[i]!) : "…"}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-xs text-muted-foreground">Prioritize accounts with the longest missed repayment periods.</p>
      </div>
    </section>
  );
}
