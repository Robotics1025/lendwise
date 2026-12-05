"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDownLeft, ArrowUpRight, Receipt } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ChipTabs } from "@/components/app/ChipTabs";
import { DataTable, PersonCell } from "@/components/app/DataTable";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { shortMoney } from "@/components/lw/kit";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
import { KIND_WORDS } from "@/lib/loans";
import { getPortfolio, primaryFigures } from "@/lib/portfolio";
import { canReadCustomers, type PaymentKind, type StaffPaymentView } from "@/lib/servicing";
import { listPayments } from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

import { useBorrowerNames } from "../BorrowerName";
import { useMe } from "../shell/MeContext";

type Row = StaffPaymentView & { borrowerName: string | null };
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: StaffPaymentView[]; next: number | null };

const PAGE = 100;

const COLUMNS: ColumnDef<Row, unknown>[] = [
  {
    id: "customer",
    header: "Customer",
    accessorFn: (p) => `${p.borrowerName ?? ""} ${p.loan_id}`,
    cell: ({ row: { original: p } }) => <PersonCell name={p.borrowerName || p.borrower_id} detail={`Loan ${p.loan_id}`} />,
  },
  {
    id: "amount",
    header: "Amount",
    accessorFn: (p) => Number(p.amount),
    cell: ({ row: { original: p } }) => (
      <span className={cn("font-semibold tabular-nums", p.kind === "repayment" ? "text-[#16834a]" : "text-foreground")} data-money>
        {p.kind === "repayment" ? "+" : "−"}
        {money(p.amount)}
      </span>
    ),
  },
  {
    id: "type",
    header: "Type",
    accessorFn: (p) => KIND_WORDS[p.kind],
    meta: { className: "hidden md:table-cell" },
    cell: ({ row: { original: p } }) => <span className="text-sm">{KIND_WORDS[p.kind]}</span>,
  },
  {
    id: "date",
    header: "Date",
    accessorFn: (p) => p.created_at,
    meta: { className: "hidden sm:table-cell" },
    cell: ({ row: { original: p } }) => <span className="whitespace-nowrap text-sm text-muted-foreground">{formatDay(p.created_at)}</span>,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (p) => p.status,
    cell: ({ row: { original: p } }) => <StatusBadge variant="dot" kind="payment" status={p.status} />,
  },
];

/** Figma "Payments": money received and money disbursed, then every payment in and out. */
export function PaymentsView({ initialKind }: { initialKind: PaymentKind | "" }) {
  const me = useMe();
  const [kind, setKind] = useState<PaymentKind | "">(initialKind);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [figures, setFigures] = useState<{ received: string; disbursed: string } | null | "error">(null);

  useEffect(() => {
    let live = true;
    void getPortfolio().then((r) => {
      if (!live) return;
      const f = r.ok ? primaryFigures(r.data) : null;
      setFigures(f ? { received: shortMoney(f.repaid_total, f.currency), disbursed: shortMoney(f.disbursed_total, f.currency) } : "error");
    });
    return () => {
      live = false;
    };
  }, []);

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const r = await listPayments({ kind, limit: PAGE });
    setLoad(r.ok ? { kind: "loaded", items: r.data.items, next: r.data.next_offset } : { kind: "error", error: r });
  }, [kind]);
  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  const items = useMemo(() => (load.kind === "loaded" ? load.items : []), [load]);
  const names = useBorrowerNames(
    items.map((p) => p.borrower_id),
    canReadCustomers(me.roles),
  );
  const rows = useMemo<Row[]>(() => items.map((p) => ({ ...p, borrowerName: names[p.borrower_id] ?? null })), [items, names]);

  const value = (pick: (f: { received: string; disbursed: string }) => string) => (figures === "error" ? "—" : figures ? pick(figures) : null);
  const received = value((f) => f.received);
  const disbursed = value((f) => f.disbursed);

  return (
    <>
      <PageHeader title="Payments" description="Track money coming in and going out." />
      <section aria-label="Money in and out" className="mb-8 grid gap-6 md:grid-cols-2">
        <MoneyCard tone="green" icon={ArrowDownLeft} label="Money received" value={received} note="Repayments from customers" />
        <MoneyCard tone="lavender" icon={ArrowUpRight} label="Money disbursed" value={disbursed} note="Loans paid out to customers" />
      </section>
      <DataTable
        title={load.kind === "loaded" ? `${load.next !== null ? `${rows.length}+` : rows.length} transactions` : "Transactions"}
        caption="Payments"
        subheader={
          <ChipTabs
            label="Payment lists"
            value={kind || "all"}
            onChange={(v) => setKind(v === "all" ? "" : (v as PaymentKind))}
            tabs={[
              { value: "all", label: "All transactions" },
              { value: "repayment", label: "Money in" },
              { value: "payout", label: "Money out" },
            ]}
          />
        }
        columns={COLUMNS}
        data={rows}
        getRowId={(p) => p.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchFirst()}
        search={{ placeholder: "Search name or loan ID...", label: "Search payments" }}
        paging={{ mode: "client", pageSize: 10 }}
        empty={{ icon: Receipt, title: "No transactions yet", description: "Payouts and repayments appear here as money moves." }}
      />
    </>
  );
}

function MoneyCard({ tone, icon: Icon, label, value, note }: { tone: "green" | "lavender"; icon: typeof Receipt; label: string; value: string | null; note: string }) {
  return (
    <div className={cn("lw-rise flex min-h-[145px] flex-col justify-between gap-4 rounded-2xl px-5 py-4", tone === "green" ? "bg-[#eaf7ef]" : "bg-[#efedff]")}>
      <span className={cn("flex size-9 items-center justify-center rounded-full bg-white", tone === "green" ? "text-[#16834a]" : "text-primary")}>
        <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </span>
      <div className="grid gap-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        {value === null ? <Skeleton className="h-7 w-28" /> : <p className={cn("text-2xl font-bold tabular-nums", tone === "green" ? "text-[#16834a]" : "text-primary")}>{value}</p>}
        <p className="text-xs text-muted-foreground">{note}</p>
      </div>
    </div>
  );
}
