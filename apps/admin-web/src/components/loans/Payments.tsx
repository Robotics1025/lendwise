"use client";

import type { PortfolioFigures } from "@lendwise/api-types";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useBorrowerNames } from "@/components/useBorrowerNames";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Icon, type IconName } from "@/components/ui/Icon";
import { PageHeading, Person, Skeleton, StatusPill, Tabs } from "@/components/ui/kit";
import type { ApiFailure } from "@/lib/client-api";
import { dayText, fullMoney, plainMoney } from "@/lib/money";
import { getPortfolio, primaryFigures } from "@/lib/portfolio";
import { shortId, type StaffPaymentView } from "@/lib/servicing";
import { listPayments } from "@/lib/servicing-api";
import { paymentPill } from "@/lib/status";
import { cn } from "@/lib/utils";

type Row = StaffPaymentView & { name: string };
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: StaffPaymentView[]; next: number | null };
type Tab = "all" | "in" | "out";

const payRef = (id: string) => `PAY-${shortId(id).toUpperCase()}`;

function MoneyCard({ green, icon, label, tag, value, note }: { green: boolean; icon: IconName; label: string; tag: string; value: string | null; note: string }) {
  return (
    <div className={cn("lw-rise flex min-h-[188px] flex-col rounded-3xl p-6", green ? "bg-green-bg text-green" : "bg-lavender-100 text-brand")}>
      <div className="flex items-center gap-3">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", green ? "bg-[#d5efdf]" : "bg-lavender-200")}>
          <Icon name={icon} className="text-ink" />
        </span>
        <p className="text-base font-medium">{label}</p>
        <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide">{tag}</span>
      </div>
      {value === null ? <Skeleton className="mt-6 h-10 w-full max-w-56" /> : <p className="mt-6 break-words text-2xl font-bold leading-tight tabular-nums xl:text-[32px]">{value}</p>}
      <p className="mt-auto pt-4 text-sm">{note}</p>
    </div>
  );
}

/** Figma "LendWise / Payments". */
export function Payments() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [figures, setFigures] = useState<PortfolioFigures | null | "error">(null);
  const [tab, setTab] = useState<Tab>("all");
  const [busy, setBusy] = useState(false);

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const r = await listPayments({ limit: 100 });
    setLoad(r.ok ? { kind: "loaded", items: r.data.items, next: r.data.next_offset } : { kind: "error", error: r });
  }, []);
  useEffect(() => {
    void fetchFirst();
    void getPortfolio().then((r) => setFigures(r.ok ? primaryFigures(r.data) : "error"));
  }, [fetchFirst]);

  async function more() {
    if (load.kind !== "loaded" || load.next === null) return;
    setBusy(true);
    const r = await listPayments({ limit: 100, offset: load.next });
    setBusy(false);
    if (r.ok) setLoad({ kind: "loaded", items: [...load.items, ...r.data.items], next: r.data.next_offset });
  }

  const items = useMemo(() => (load.kind === "loaded" ? load.items : []), [load]);
  const names = useBorrowerNames(items.map((p) => p.borrower_id));
  const rows = useMemo<Row[]>(() => items.map((p) => ({ ...p, name: names[p.borrower_id] ?? "Customer" })), [items, names]);
  const f = figures && figures !== "error" ? figures : null;
  const money = (v: string | undefined) => (figures === "error" ? "—" : f ? fullMoney(v, f.currency) : null);

  const columns: Column<Row>[] = [
    { id: "customer", header: "Customer", sort: (p) => p.name.toLowerCase(), cell: (p) => <Person name={p.name} detail={payRef(p.id)} /> },
    {
      id: "amount",
      header: "Amount (UGX)",
      sort: (p) => Number(p.amount),
      cell: (p) => (
        <span className={cn("tabular-nums", p.kind === "repayment" ? "text-green" : "text-ink")}>
          {p.kind === "repayment" ? "+" : "-"}
          {plainMoney(p.amount)}
        </span>
      ),
    },
    { id: "type", header: "Type", sort: (p) => p.kind, cell: (p) => (p.kind === "payout" ? "Disbursement" : "Repayment") },
    { id: "date", header: "Date", sort: (p) => p.created_at, className: "whitespace-nowrap", cell: (p) => dayText(p.created_at) },
    { id: "status", header: "Status", sort: (p) => p.status, cell: (p) => <StatusPill status={paymentPill(p.status)} /> },
  ];

  return (
    <>
      <PageHeading title="Payments" description="Monitor automatic loan disbursements and customer repayments." />
      <section aria-label="Money in and out" className="mb-8 grid gap-6 md:grid-cols-2">
        <MoneyCard green icon="money-recive" label="Money received" tag="Incoming" value={money(f?.repaid_total)} note="Successful customer repayments" />
        <MoneyCard green={false} icon="money-send" label="Money disbursed" tag="Outgoing" value={money(f?.disbursed_total)} note="Successful automatic loan payouts" />
      </section>
      <DataTable<Row>
        label="Payments"
        noun={["payment", "payments"]}
        columns={columns}
        rows={rows.filter((p) => tab === "all" || (tab === "in" ? p.kind === "repayment" : p.kind === "payout"))}
        rowKey={(p) => p.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchFirst()}
        more={load.kind === "loaded" && load.next !== null}
        tabs={
          <Tabs
            label="Payment lists"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All transactions" },
              { value: "in", label: "Money in" },
              { value: "out", label: "Money out" },
            ]}
          />
        }
        search={{ placeholder: "Search name or reference...", text: (p) => `${p.name} ${p.id} ${payRef(p.id)} ${p.loan_id}` }}
        dates={{ title: "Payment date", get: (p) => p.created_at }}
        filter={{
          title: "Payment status",
          description: "Find the payments you're looking for.",
          get: (p) => paymentPill(p.status).label,
          options: [
            { value: "Succeeded", label: "Succeeded", icon: "tick-circle" },
            { value: "Pending", label: "Pending", icon: "clock" },
            { value: "On hold", label: "On hold", icon: "money-time" },
            { value: "Failed", label: "Failed", icon: "close-circle" },
          ],
        }}
        empty={{ icon: "card", title: "No payments yet", description: "Disbursements and repayments will appear here." }}
        footer={
          load.kind === "loaded" && load.next !== null ? (
            <button type="button" disabled={busy} onClick={() => void more()} className="self-center text-sm font-medium text-brand disabled:opacity-50">
              {busy ? "Loading…" : "Load older payments"}
            </button>
          ) : null
        }
      />
    </>
  );
}
