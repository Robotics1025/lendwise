"use client";

import type { PortfolioFigures } from "@lendwise/api-types";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useBorrowerNames } from "@/components/useBorrowerNames";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Icon } from "@/components/ui/Icon";
import { Bar, PageHeading, Person, Skeleton, StatusPill, Tabs, type Pill } from "@/components/ui/kit";
import type { ApiFailure } from "@/lib/client-api";
import { dayText, fullMoney, plainMoney, shortMoney } from "@/lib/money";
import { getPortfolio, primaryFigures } from "@/lib/portfolio";
import { shortId, type LoanView } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";
import { loanPill, priorityPill } from "@/lib/status";
import { cn } from "@/lib/utils";

import { LoanDrawer } from "./LoanDrawer";

type Row = LoanView & { name: string; pill: Pill };
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: LoanView[] };

export const loanRef = (id: string) => `LN-${shortId(id).toUpperCase()}`;

function useLoans() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [figures, setFigures] = useState<PortfolioFigures | null | "error">(null);
  const [byStatus, setByStatus] = useState<Record<string, number> | null>(null);
  const fetchAll = useCallback(async () => {
    setLoad({ kind: "loading" });
    const r = await listLoans({ limit: 200 });
    setLoad(
      r.ok && Array.isArray(r.data) ? { kind: "loaded", items: r.data } : { kind: "error", error: r.ok ? { ok: false, status: 0, code: "bad", detail: null, message: "Unexpected answer." } : r },
    );
  }, []);
  useEffect(() => {
    void fetchAll();
    void getPortfolio().then((r) => {
      if (!r.ok) return setFigures("error");
      setFigures(primaryFigures(r.data));
      setByStatus(r.data.loans_by_status ?? {});
    });
  }, [fetchAll]);
  const items = useMemo(() => (load.kind === "loaded" ? load.items : []), [load]);
  const names = useBorrowerNames(items.map((l) => l.borrower_id));
  const rows = useMemo<Row[]>(() => items.map((l) => ({ ...l, name: names[l.borrower_id] ?? "Customer", pill: loanPill(l) })), [items, names]);
  const replace = (l: LoanView) => setLoad((s) => (s.kind === "loaded" ? { kind: "loaded", items: s.items.map((x) => (x.id === l.id ? l : x)) } : s));
  return { load, rows, figures, byStatus, fetchAll, replace };
}

/** Figma "Repaid" cell: share, amount paid and a thin bar. */
function Repaid({ l }: { l: LoanView }) {
  const total = Number(l.total_repayable) || 0;
  const share = total > 0 ? Math.min(100, Math.round((Number(l.paid) / total) * 100)) : 0;
  return (
    <span className="grid w-36 gap-2">
      <span className="flex justify-between">
        <span className="text-xs font-medium text-ink">{share}%</span>
        <span className="text-[11px] text-ink-2 tabular-nums">{plainMoney(l.paid)}</span>
      </span>
      <Bar value={share} label={`${share}% repaid`} />
    </span>
  );
}

type LoanTab = "all" | "active" | "overdue" | "repaid" | "awaiting_payout";
const inTab = (l: LoanView, t: LoanTab) =>
  t === "all"
    ? true
    : t === "overdue"
      ? l.status === "active" && l.days_overdue > 0
      : t === "active"
        ? l.status === "active" && l.days_overdue === 0
        : t === "awaiting_payout"
          ? l.status === "awaiting_payout" || l.status === "payout_failed"
          : l.status === t;

/** Figma "LendWise / All loans". */
export function AllLoans() {
  const { load, rows, figures, byStatus, fetchAll, replace } = useLoans();
  const [tab, setTab] = useState<LoanTab>("all");
  const [open, setOpen] = useState<string | null>(null);
  const f = figures && figures !== "error" ? figures : null;
  const total = f ? Number(f.disbursed_total) : 0;
  const repaidPct = f && total > 0 ? Math.min(100, Math.round((Number(f.repaid_total) / total) * 100)) : 0;
  const overdueCount = f?.overdue_count ?? 0;
  const portfolio = [
    { label: "Active loans", value: byStatus ? Math.max(0, (byStatus.active ?? 0) - overdueCount) : null, tone: "text-ink" },
    { label: "Overdue loans", value: f ? overdueCount : null, tone: "text-red" },
    { label: "Repaid loans", value: byStatus ? (byStatus.repaid ?? 0) : null, tone: "text-green" },
  ];
  const columns: Column<Row>[] = [
    { id: "customer", header: "Customer", sort: (l) => l.name.toLowerCase(), cell: (l) => <Person name={l.name} detail={loanRef(l.id)} /> },
    { id: "amount", header: "Loan amount", sort: (l) => Number(l.principal), cell: (l) => <span className="tabular-nums">{plainMoney(l.principal)}</span> },
    { id: "repaid", header: "Repaid", sort: (l) => Number(l.paid), cell: (l) => <Repaid l={l} /> },
    { id: "next", header: "Next payment", sort: (l) => l.next_due_date ?? "", className: "whitespace-nowrap", cell: (l) => dayText(l.next_due_date) },
    { id: "status", header: "Status", sort: (l) => l.pill.label, cell: (l) => <StatusPill status={l.pill} /> },
  ];
  const current = rows.find((r) => r.id === open);
  return (
    <>
      <PageHeading title="All loans" description="Monitor and manage customer loans throughout their lifecycle." />
      <section aria-label="Loan book" className="mb-8 grid gap-6 xl:grid-cols-[648fr_360fr]">
        <div className="lw-rise flex min-h-[236px] flex-col rounded-3xl bg-brand p-6 text-white">
          <div className="flex items-start justify-between">
            <p className="text-sm font-medium text-[#e0deff]">Outstanding balance</p>
            <Icon name="wallet-3" />
          </div>
          {f ? <p className="mt-4 break-words text-2xl font-bold leading-tight tabular-nums sm:text-[32px]">{fullMoney(f.outstanding_balance, f.currency)}</p> : <Skeleton className="mt-4 h-10 w-full max-w-64 bg-white/30" />}
          <div className="mt-5 flex justify-between text-xs">
            <span className="text-[#e0deff]">Portfolio repaid</span>
            <span className="font-medium">{f ? `${repaidPct}%` : "—"}</span>
          </div>
          <Bar value={repaidPct} label="Portfolio repaid" className="mt-3 h-2.5" fill="bg-white" track="bg-[#8d8aff]" />
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-[#e0deff]">Total disbursed</p>
              <p className="mt-1 text-lg font-bold">{f ? shortMoney(f.disbursed_total, f.currency) : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[#e0deff]">Total repaid</p>
              <p className="mt-1 text-lg font-bold">{f ? shortMoney(f.repaid_total, f.currency) : "—"}</p>
            </div>
          </div>
        </div>
        <div className="rounded-3xl bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Loan portfolio</h2>
          <ul className="mt-2 divide-y divide-[#e7e5ed]">
            {portfolio.map((p) => (
              <li key={p.label} className="flex items-center justify-between py-3.5">
                <span className="text-sm text-ink-2">{p.label}</span>
                <span className={cn("text-2xl font-bold tabular-nums", p.tone)}>{p.value ?? "…"}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <DataTable<Row>
        label="All loans"
        noun={["loan", "loans"]}
        columns={columns}
        rows={rows.filter((l) => inTab(l, tab))}
        rowKey={(l) => l.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchAll()}
        onRowClick={(l) => setOpen(l.id)}
        tabs={
          <Tabs
            label="Loan lists"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All loans" },
              { value: "active", label: "Active" },
              { value: "overdue", label: "Overdue" },
              { value: "repaid", label: "Repaid" },
              { value: "awaiting_payout", label: "Awaiting payout" },
            ]}
          />
        }
        search={{ placeholder: "Search name or loan ID...", text: (l) => `${l.name} ${l.id} ${loanRef(l.id)}` }}
        dates={{ title: "Loan date", get: (l) => l.accepted_at }}
        filter={{
          title: "Loan status",
          description: "Find the loans you're looking for.",
          get: (l) => l.pill.label,
          options: [
            { value: "Active", label: "Active", icon: "wallet-3" },
            { value: "Overdue", label: "Overdue", icon: "warning-2" },
            { value: "Repaid", label: "Repaid", icon: "tick-circle" },
            { value: "Awaiting payout", label: "Awaiting payout", icon: "money-time" },
            { value: "On hold", label: "On hold", icon: "clock" },
            { value: "Payout failed", label: "Payout failed", icon: "close-circle" },
          ],
        }}
        empty={{ icon: "wallet-3", title: "No loans yet", description: "Loans appear here once a customer accepts an offer." }}
      />
      {current ? <LoanDrawer loan={current} name={current.name} onClose={() => setOpen(null)} onChange={replace} /> : null}
    </>
  );
}

type Bucket = "all" | "1-7" | "8-30" | "31+";
const inBucket = (l: LoanView, b: Bucket) => b === "all" || (b === "1-7" ? l.days_overdue <= 7 : b === "8-30" ? l.days_overdue > 7 && l.days_overdue <= 30 : l.days_overdue > 30);
const firstOverdue = (l: LoanView) =>
  (l.instalments ?? [])
    .filter((i) => i.status === "overdue")
    .map((i) => i.due_date)
    .sort()[0] ??
  l.next_due_date ??
  null;

/** Figma "LendWise / Overdue loans". */
export function OverdueLoans() {
  const { load, rows, figures, fetchAll, replace } = useLoans();
  const [tab, setTab] = useState<Bucket>("all");
  const [open, setOpen] = useState<string | null>(null);
  const late = rows.filter((l) => l.status === "active" && l.days_overdue > 0);
  const f = figures && figures !== "error" ? figures : null;
  const count = (b: string) => f?.buckets?.find((x) => x.bucket === b)?.count ?? 0;
  const parts = [
    { key: "1-7", label: "1–7 days", color: "#e8b84a" },
    { key: "8-30", label: "8–30 days", color: "#e5883e" },
    { key: "31+", label: "31+ days", color: "#c8384a" },
  ];
  const sum = parts.reduce((s, p) => s + count(p.key), 0);
  const loans = (n: number) => `${n} ${n === 1 ? "loan" : "loans"}`;
  const columns: Column<Row>[] = [
    { id: "customer", header: "Customer", sort: (l) => l.name.toLowerCase(), cell: (l) => <Person name={l.name} detail={loanRef(l.id)} /> },
    { id: "overdue", header: "Overdue (UGX)", sort: (l) => Number(l.amount_overdue), cell: (l) => <span className="tabular-nums">{plainMoney(l.amount_overdue)}</span> },
    { id: "days", header: "Days overdue", sort: (l) => l.days_overdue, cell: (l) => `${l.days_overdue} ${l.days_overdue === 1 ? "day" : "days"}` },
    { id: "due", header: "Due date", sort: (l) => firstOverdue(l) ?? "", className: "whitespace-nowrap", cell: (l) => dayText(firstOverdue(l)) },
    { id: "priority", header: "Priority", sort: (l) => l.days_overdue, cell: (l) => <StatusPill status={priorityPill(l.days_overdue)} /> },
  ];
  const current = rows.find((r) => r.id === open);
  return (
    <>
      <PageHeading title="Overdue loans" description="Track missed repayments and prioritize outstanding balances." />
      <section aria-label="Overdue figures" className="mb-8 grid gap-6 xl:grid-cols-[360fr_648fr]">
        <div className="lw-rise flex min-h-[208px] flex-col rounded-3xl bg-red-bg p-6 text-[#b3261e]">
          <div className="flex items-start justify-between">
            <p className="text-sm font-medium">Total overdue amount</p>
            <Icon name="warning-2" className="text-ink" />
          </div>
          {f ? <p className="mt-4 break-words text-2xl font-bold leading-tight tabular-nums sm:text-[32px]">{fullMoney(f.overdue_amount, f.currency)}</p> : <Skeleton className="mt-4 h-10 w-full max-w-56" />}
          <p className="mt-3 text-sm">{f ? `${loans(f.overdue_count)} require attention` : ""}</p>
          <div className="mt-auto flex items-center justify-between border-t border-[#f2c4c4] pt-4">
            <span className="text-xs">Over 30 days</span>
            <span className="text-base font-bold">{f ? loans(count("31+")) : "—"}</span>
          </div>
        </div>
        <div className="rounded-3xl bg-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Overdue breakdown</h2>
            <span className="text-xs text-ink-2">By number of loans</span>
          </div>
          <div className="mt-4 flex h-4 overflow-hidden rounded-full bg-canvas" role="img" aria-label={parts.map((p) => `${p.label}: ${loans(count(p.key))}`).join(", ")}>
            {parts.map((p) => (sum > 0 ? <span key={p.key} className="h-full transition-[width] duration-700" style={{ width: `${(count(p.key) / sum) * 100}%`, background: p.color }} /> : null))}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {parts.map((p) => (
              <div key={p.key}>
                <p className="flex items-center gap-1.5 text-xs text-ink-2">
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.color }} />
                  {p.label}
                </p>
                <p className="mt-1.5 text-2xl font-bold text-ink">{f ? loans(count(p.key)) : "…"}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-xs text-ink-2">Prioritize accounts with the longest missed repayment periods.</p>
        </div>
      </section>
      <DataTable<Row>
        label="Overdue loans"
        noun={["overdue loan", "overdue loans"]}
        columns={columns}
        rows={late.filter((l) => inBucket(l, tab))}
        rowKey={(l) => l.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchAll()}
        onRowClick={(l) => setOpen(l.id)}
        tabs={
          <Tabs
            label="Overdue lists"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All overdue" },
              { value: "1-7", label: "1–7 days" },
              { value: "8-30", label: "8–30 days" },
              { value: "31+", label: "31+ days" },
            ]}
          />
        }
        search={{ placeholder: "Search name or loan ID...", text: (l) => `${l.name} ${l.id} ${loanRef(l.id)}` }}
        dates={{ title: "Due date", get: firstOverdue }}
        filter={{
          title: "Priority",
          description: "Find the overdue loans you're looking for.",
          get: (l) => priorityPill(l.days_overdue).label,
          options: [
            { value: "Low", label: "Low", icon: "clock" },
            { value: "Medium", label: "Medium", icon: "warning-2" },
            { value: "High", label: "High", icon: "close-circle" },
          ],
        }}
        empty={{ icon: "tick-circle", title: "No overdue loans", description: "Every customer is up to date with their payments." }}
      />
      {current ? <LoanDrawer loan={current} name={current.name} onClose={() => setOpen(null)} onChange={replace} /> : null}
    </>
  );
}
