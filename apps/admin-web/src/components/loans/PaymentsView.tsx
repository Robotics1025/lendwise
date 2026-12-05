"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Receipt } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ChipTabs } from "@/components/app/ChipTabs";
import { DataTable, PersonCell } from "@/components/app/DataTable";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge, statusStyle } from "@/components/app/StatusBadge";
import { Icon, type IconName } from "@/components/lw/Icon";
import { plainMoney } from "@/components/lw/kit";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiFailure } from "@/lib/client-api";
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
const dayYear = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "short", year: "numeric" });

const COLUMNS: ColumnDef<Row, unknown>[] = [
  {
    id: "customer",
    header: "Customer",
    accessorFn: (p) => `${p.borrowerName ?? ""} ${p.loan_id}`,
    cell: ({ row: { original: p } }) => <PersonCell name={p.borrowerName || p.borrower_id} detail={p.id} />,
  },
  {
    id: "amount",
    header: "Amount (UGX)",
    accessorFn: (p) => Number(p.amount),
    cell: ({ row: { original: p } }) => (
      <span className={cn("text-sm tabular-nums", p.kind === "repayment" ? "text-[#16834a]" : "text-foreground")} data-money>
        {p.kind === "repayment" ? "+" : "-"}
        {plainMoney(p.amount)}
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
    cell: ({ row: { original: p } }) => <span className="whitespace-nowrap text-sm text-foreground">{dayYear.format(new Date(p.created_at))}</span>,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (p) => p.status,
    filterFn: (row, id, value) => !value || row.getValue(id) === value,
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
      setFigures(f ? { received: `${f.currency} ${plainMoney(f.repaid_total)}`, disbursed: `${f.currency} ${plainMoney(f.disbursed_total)}` } : "error");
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
      <PageHeader title="Payments" description="Monitor automatic loan disbursements and customer repayments." />
      <section aria-label="Money in and out" className="mb-8 grid gap-6 md:grid-cols-2">
        <MoneyCard tone="green" icon="money-recive" label="Money received" tag="Incoming" value={received} note="Successful customer repayments" />
        <MoneyCard tone="lavender" icon="money-send" label="Money disbursed" tag="Outgoing" value={disbursed} note="Successful automatic loan payouts" />
      </section>
      <DataTable
        title={load.kind === "loaded" ? `${load.next !== null ? `${rows.length}+` : rows.length} ${rows.length === 1 ? "payment" : "payments"}` : "Payments"}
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
        search={{ placeholder: "Search name or reference...", label: "Search payments" }}
        dates={{ get: (p) => p.created_at }}
        filters={[{ id: "status", label: "Status", options: ["held", "pending", "succeeded", "failed", "unknown"].map((v) => ({ value: v, label: statusStyle("payment", v).label })) }]}
        paging={{ mode: "client", pageSize: 10 }}
        empty={{ icon: Receipt, title: "No transactions yet", description: "Payouts and repayments appear here as money moves." }}
      />
    </>
  );
}

function MoneyCard({ tone, icon, label, tag, value, note }: { tone: "green" | "lavender"; icon: IconName; label: string; tag: string; value: string | null; note: string }) {
  const green = tone === "green";
  return (
    <div className={cn("lw-rise flex min-h-[188px] flex-col rounded-2xl px-6 py-6", green ? "bg-[#eaf7ef] text-[#16834a]" : "bg-[#efedff] text-primary")}>
      <div className="flex items-center gap-3">
        <span className={cn("flex size-11 items-center justify-center rounded-xl", green ? "bg-[#d5efdf]" : "bg-[#dedbff]")}>
          <Icon name={icon} className="text-foreground" />
        </span>
        <p className="text-base font-medium">{label}</p>
        <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide">{tag}</span>
      </div>
      {value === null ? <Skeleton className="mt-6 h-10 w-56" /> : <p className="mt-6 text-[32px] font-bold leading-tight tabular-nums">{value}</p>}
      <p className="mt-auto pt-4 text-sm">{note}</p>
    </div>
  );
}
