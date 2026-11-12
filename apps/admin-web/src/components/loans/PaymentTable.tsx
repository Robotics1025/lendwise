"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Banknote, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, statusOptions } from "@/components/app/DataTable";
import { StatusBadge } from "@/components/app/StatusBadge";
import { BorrowerCell } from "@/components/BorrowerName";
import { LoadMore } from "@/components/lists/LoadMore";
import { Button } from "@/components/ui/button";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, money } from "@/lib/format";
import { KIND_WORDS, METHOD_WORDS, paymentMethodLine } from "@/lib/loans";
import { isOpenPayment, methodOf, PAYMENT_KINDS, PAYMENT_METHODS, reasonText, shortId, type PaymentKind, type PaymentStatus, type StaffPaymentView } from "@/lib/servicing";
import { listPayments } from "@/lib/servicing-api";

import { OperationsDialog, type OpsCommand, type OpsOutcome } from "./OperationsDialog";

const PAGE = 50;
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: StaffPaymentView[]; next: number | null };

function columns(canOpenCustomers: boolean, mayReconcile: boolean, check: (p: StaffPaymentView) => void): ColumnDef<StaffPaymentView, unknown>[] {
  const cols: ColumnDef<StaffPaymentView, unknown>[] = [
    {
      id: "customer",
      header: "Customer",
      accessorFn: (p) => p.borrower_id,
      enableSorting: false,
      cell: ({ row }) => <BorrowerCell id={row.original.borrower_id} detail={KIND_WORDS[row.original.kind]} canOpen={canOpenCustomers} />,
    },
    {
      id: "loan",
      header: "Loan",
      accessorFn: (p) => p.loan_id,
      meta: { className: "hidden lg:table-cell" },
      cell: ({ row }) => (
        <Link href={`/loans/${encodeURIComponent(row.original.loan_id)}`} title={row.original.loan_id} className="font-medium text-foreground hover:underline">
          {shortId(row.original.loan_id)}
          <span className="sr-only"> (open loan {row.original.loan_id})</span>
        </Link>
      ),
    },
    {
      id: "amount",
      header: "Amount",
      accessorFn: (p) => Number(p.amount),
      meta: { className: "text-right" },
      cell: ({ row }) => (
        <span className="font-semibold text-foreground tabular-nums" data-money>
          {money(row.original.amount)}
        </span>
      ),
    },
    {
      id: "method",
      header: "Paid with",
      accessorFn: (p) => methodOf(p),
      filterFn: (row, id, value) => !value || row.getValue(id) === value,
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => <span className="text-sm">{paymentMethodLine(row.original)}</span>,
    },
    {
      id: "status",
      header: "Status",
      accessorFn: (p) => p.status,
      cell: ({ row }) => {
        const reason = reasonText(row.original.reason);
        return (
          <span className="grid justify-items-start gap-1">
            <StatusBadge kind="payment" status={row.original.status} />
            {reason ? <span className="max-w-64 whitespace-normal text-xs text-muted-foreground">{reason}</span> : null}
          </span>
        );
      },
    },
    {
      id: "when",
      header: "When",
      accessorFn: (p) => p.created_at,
      meta: { className: "hidden xl:table-cell" },
      cell: ({ row }) => (
        <time dateTime={row.original.created_at} className="whitespace-nowrap text-sm text-muted-foreground">
          {formatDateTime(row.original.created_at)}
        </time>
      ),
    },
  ];
  if (mayReconcile) {
    cols.push({
      id: "action",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      cell: ({ row }) =>
        isOpenPayment(row.original.status) ? (
          <Button variant="outline" size="sm" onClick={() => check(row.original)}>
            <RefreshCw aria-hidden="true" />
            Check now
            <span className="sr-only">
              {" "}
              ({row.original.kind} {row.original.id})
            </span>
          </Button>
        ) : null,
    });
  }
  return cols;
}

/**
 * Payments: every payout and repayment attempt, newest first, with the provider's latest answer.
 * Kind and status filter through the API; the method filters the loaded rows (the API has none).
 * Operations can ask the provider again about an open payment.
 */
export function PaymentTable({ kind, onKind, canOpenCustomers, mayReconcile }: { kind: PaymentKind | ""; onKind: (k: PaymentKind | "") => void; canOpenCustomers: boolean; mayReconcile: boolean }) {
  const [status, setStatus] = useState<PaymentStatus | "">("");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [command, setCommand] = useState<OpsCommand | null>(null);

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listPayments({ kind, status, limit: PAGE });
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_offset } : { kind: "error", error: result });
  }, [kind, status]);
  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || load.next === null) return;
    setMore({ busy: true, error: null });
    const result = await listPayments({ kind, status, limit: PAGE, offset: load.next });
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_offset });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  function onDone(outcome: OpsOutcome) {
    setCommand(null);
    const updated = outcome.detail?.payments ?? [];
    if (updated.length) {
      const byId = new Map(updated.map((p) => [p.id, p]));
      setLoad((l) => (l.kind === "loaded" ? { ...l, items: l.items.map((p) => ({ ...p, ...(byId.get(p.id) ?? {}) })) } : l));
    }
  }

  const cols = useMemo(
    () => columns(canOpenCustomers, mayReconcile, (p) => setCommand({ kind: "reconcile", loanId: p.loan_id, paymentId: p.id, paymentKind: p.kind, amount: p.amount })),
    [canOpenCustomers, mayReconcile],
  );

  return (
    <div className="grid gap-3">
      <DataTable
        caption="Payments"
        columns={cols}
        data={load.kind === "loaded" ? load.items : []}
        getRowId={(p) => p.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchFirst()}
        filters={[
          { id: "kind", label: "What", options: PAYMENT_KINDS.map((k) => ({ value: k, label: KIND_WORDS[k] })), value: kind, onChange: (v) => onKind(v as PaymentKind | "") },
          { id: "status", label: "Status", options: statusOptions("payment"), value: status, onChange: (v) => setStatus(v as PaymentStatus | "") },
          { id: "method", label: "Paid with", options: PAYMENT_METHODS.map((m) => ({ value: m, label: METHOD_WORDS[m] })) },
        ]}
        paging={{ mode: "client", pageSize: 25 }}
        empty={{ icon: Banknote, title: "No payments yet", description: "Money sent to customers and their repayments appear here as soon as they start." }}
      />
      {load.kind === "loaded" ? <LoadMore noun="payments" loaded={load.items.length} hasMore={load.next !== null} busy={more.busy} error={more.error} onMore={() => void loadMore()} /> : null}
      <OperationsDialog command={command} onClose={() => setCommand(null)} onDone={onDone} />
    </div>
  );
}
