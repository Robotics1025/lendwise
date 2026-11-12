"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { BellRing, CalendarCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable } from "@/components/app/DataTable";
import { StatusBadge } from "@/components/app/StatusBadge";
import { BorrowerCell } from "@/components/BorrowerName";
import { LoadMore } from "@/components/lists/LoadMore";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
import { BUCKET_TONE, BUCKET_WORDS, lateLabel } from "@/lib/loans";
import { BUCKETS, shortId, type CollectionItem } from "@/lib/servicing";
import { listCollections } from "@/lib/servicing-api";

const PAGE = 50;
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: CollectionItem[]; next: number | null };

function columns(canOpenCustomers: boolean): ColumnDef<CollectionItem, unknown>[] {
  return [
    {
      id: "customer",
      header: "Customer",
      accessorFn: (c) => c.borrower_id,
      enableSorting: false,
      cell: ({ row }) => <BorrowerCell id={row.original.borrower_id} detail={row.original.pay_to ? `Mobile money ${row.original.pay_to}` : undefined} canOpen={canOpenCustomers} />,
    },
    {
      id: "late",
      header: "How late",
      accessorFn: (c) => c.days_overdue,
      // Filtered by bucket ("1-7", "8-30", "31+"), sorted by days.
      filterFn: (row, _id, value) => !value || row.original.bucket === value,
      cell: ({ row }) => <StatusBadge tone={BUCKET_TONE[row.original.bucket] ?? "warning"} label={lateLabel(row.original.days_overdue)} />,
    },
    {
      id: "loan",
      header: "Loan",
      accessorFn: (c) => c.loan_id,
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => (
        <Link href={`/loans/${encodeURIComponent(row.original.loan_id)}`} title={row.original.loan_id} className="font-medium text-foreground hover:underline">
          {shortId(row.original.loan_id)}
          <span className="sr-only"> (open loan {row.original.loan_id})</span>
        </Link>
      ),
    },
    {
      id: "amount",
      header: "Late amount",
      accessorFn: (c) => Number(c.amount_overdue),
      meta: { className: "text-right" },
      cell: ({ row }) => (
        <span className="grid justify-items-end tabular-nums">
          <span className="font-semibold text-status-danger" data-money>
            {money(row.original.amount_overdue)}
          </span>
          <span className="text-xs text-muted-foreground" data-money>
            {money(row.original.balance)} still owed
          </span>
        </span>
      ),
    },
    {
      id: "next",
      header: "Next payment",
      accessorFn: (c) => c.next_due_date ?? "",
      meta: { className: "hidden lg:table-cell" },
      cell: ({ row }) =>
        row.original.next_due_date ? (
          <span className="grid">
            <span>{formatDay(row.original.next_due_date)}</span>
            <span className="text-xs text-muted-foreground tabular-nums" data-money>
              {money(row.original.next_due_amount)}
            </span>
          </span>
        ) : (
          <span className="text-muted-foreground">Nothing due</span>
        ),
    },
  ];
}

/**
 * Late payers: active loans with money overdue, latest first (the API's order). "How late" filters
 * the loaded rows. There is no endpoint to send a reminder by hand: reminders go out from the
 * scheduled notifications job (ADR 0012), so the page says to call or message the customer.
 */
export function LatePayerTable({ canOpenCustomers }: { canOpenCustomers: boolean }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listCollections(0, PAGE);
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_offset } : { kind: "error", error: result });
  }, []);
  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || load.next === null) return;
    setMore({ busy: true, error: null });
    const result = await listCollections(load.next, PAGE);
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_offset });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  const cols = useMemo(() => columns(canOpenCustomers), [canOpenCustomers]);

  return (
    <div className="grid gap-3">
      <Alert variant="info" role="note">
        <BellRing aria-hidden="true" />
        <AlertDescription>Reminders go out by themselves before and after each due date. To reach someone now, call or message them on the number shown.</AlertDescription>
      </Alert>
      <DataTable
        caption="Late payers"
        columns={cols}
        data={load.kind === "loaded" ? load.items : []}
        getRowId={(c) => c.loan_id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchFirst()}
        filters={[{ id: "late", label: "How late", options: BUCKETS.map((b) => ({ value: b, label: BUCKET_WORDS[b] })) }]}
        paging={{ mode: "client", pageSize: 25 }}
        rowHref={(c) => `/loans/${encodeURIComponent(c.loan_id)}`}
        empty={{ icon: CalendarCheck, title: "Nobody is late", description: "Every loan being repaid is up to date." }}
      />
      {load.kind === "loaded" ? <LoadMore noun="late loans" loaded={load.items.length} hasMore={load.next !== null} busy={more.busy} error={more.error} onMore={() => void loadMore()} /> : null}
    </div>
  );
}
