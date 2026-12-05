"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ChipTabs } from "@/components/app/ChipTabs";
import { DataTable } from "@/components/app/DataTable";
import { DetailDrawer } from "@/components/app/DetailDrawer";
import { ErrorState } from "@/components/app/ErrorState";
import { BorrowerCell, rememberBorrowerName } from "@/components/BorrowerName";
import { StatusPill, plainMoney } from "@/components/lw/kit";
import type { ApiFailure } from "@/lib/client-api";
import { type DisplayStatus, loanDisplayStatus } from "@/lib/display-status";
import { LOAN_FILTER_WORDS } from "@/lib/loans";
import { loanStatusQuery, matchesLoanFilter, matchesReference, shortId, type LoanFilter, type LoanView } from "@/lib/servicing";
import { listCustomers, listLoans } from "@/lib/servicing-api";

import { LoanQuickView } from "./LoanQuickView";

export const FETCH_LIMIT = 200;
/** Customers matched by a name, phone or NIN search whose loans are fetched. */
const MAX_SEARCH_BORROWERS = 5;
const SEARCH_DELAY_MS = 350;

export type Load<T> = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: T };
type Search = { text: string; state: "idle" | "searching" | "done"; loans: LoanView[]; borrowers: number; error: ApiFailure | null };

const EMPTY: Record<LoanFilter, string> = {
  all: "A loan appears here when a customer accepts an offer.",
  awaiting_payout: "No loan is waiting for its money to be sent.",
  payout_failed: "Every loan's money was sent. Nothing to send again.",
  active: "No loan is being repaid right now.",
  overdue: "Nobody is late. Everyone is up to date.",
  repaid: "No loan has been paid off yet.",
};

/**
 * The loan's short reference for a row's grey line (plain text: a second link right under the
 * name would be too small a target; the row's Details link opens the loan).
 */
export function LoanRef({ id, extra }: { id: string; extra?: string }) {
  return (
    <>
      <span className="font-mono" title={id}>
        {shortId(id)}
      </span>
      {extra ? <span> · {extra}</span> : null}
    </>
  );
}

const dayYear = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const dateText = (iso: string) => dayYear.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));

/** Figma "Repaid" cell: the share paid, the amount paid and a thin bar. */
function Repaid({ loan }: { loan: LoanView }) {
  const total = Number(loan.total_repayable) || 0;
  const paid = Number(loan.paid) || 0;
  const share = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
  return (
    <span className="grid w-32 gap-2">
      <span className="flex items-center justify-between">
        <span className="text-xs font-medium text-foreground">{share}%</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">{plainMoney(paid)}</span>
      </span>
      <span role="img" aria-label={`${share}% repaid`} className="h-1.5 overflow-hidden rounded-full bg-accent">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
      </span>
    </span>
  );
}

/** Low (1–7 days), Medium (8–30) or High (31+). */
export function priorityOf(days: number): DisplayStatus {
  return days > 30 ? { label: "High", tone: "red" } : days > 7 ? { label: "Medium", tone: "amber" } : { label: "Low", tone: "amber" };
}

function firstOverdueDate(l: LoanView): string | null {
  const due = (Array.isArray(l.instalments) ? l.instalments : []).filter((i) => i.status === "overdue").map((i) => i.due_date);
  return due.sort()[0] ?? l.next_due_date ?? null;
}

function customerColumn(canOpenCustomers: boolean): ColumnDef<LoanView, unknown> {
  return {
    id: "customer",
    header: "Customer",
    accessorFn: (l) => l.id,
    cell: ({ row }) => <BorrowerCell id={row.original.borrower_id} detail={shortId(row.original.id)} canOpen={canOpenCustomers} link={false} />,
  };
}

function loanColumns(canOpenCustomers: boolean): ColumnDef<LoanView, unknown>[] {
  return [
    customerColumn(canOpenCustomers),
    {
      id: "amount",
      header: "Loan amount",
      accessorFn: (l) => Number(l.principal),
      cell: ({ row }) => (
        <span className="text-sm tabular-nums" data-money>
          {plainMoney(row.original.principal)}
        </span>
      ),
    },
    { id: "repaid", header: "Repaid", accessorFn: (l) => Number(l.paid), meta: { className: "hidden md:table-cell" }, cell: ({ row }) => <Repaid loan={row.original} /> },
    {
      id: "next",
      header: "Next payment",
      accessorFn: (l) => l.next_due_date ?? "",
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => <span className="whitespace-nowrap text-sm">{row.original.next_due_date ? dateText(row.original.next_due_date) : "—"}</span>,
    },
    { id: "status", header: "Status", accessorFn: (l) => loanDisplayStatus(l).label, cell: ({ row }) => <StatusPill status={loanDisplayStatus(row.original)} /> },
  ];
}

function overdueColumns(canOpenCustomers: boolean): ColumnDef<LoanView, unknown>[] {
  return [
    customerColumn(canOpenCustomers),
    {
      id: "overdue",
      header: "Overdue (UGX)",
      accessorFn: (l) => Number(l.amount_overdue),
      cell: ({ row }) => (
        <span className="text-sm tabular-nums" data-money>
          {plainMoney(row.original.amount_overdue)}
        </span>
      ),
    },
    {
      id: "days",
      header: "Days overdue",
      accessorFn: (l) => l.days_overdue,
      cell: ({ row }) => (
        <span className="text-sm">
          {row.original.days_overdue} {row.original.days_overdue === 1 ? "day" : "days"}
        </span>
      ),
    },
    {
      id: "due",
      header: "Due date",
      accessorFn: (l) => firstOverdueDate(l) ?? "",
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => {
        const d = firstOverdueDate(row.original);
        return <span className="whitespace-nowrap text-sm">{d ? dateText(d) : "—"}</span>;
      },
    },
    { id: "priority", header: "Priority", accessorFn: (l) => l.days_overdue, cell: ({ row }) => <StatusPill status={priorityOf(row.original.days_overdue)} /> },
  ];
}

type Bucket = "all" | "1-7" | "8-30" | "31+";
const inBucket = (l: LoanView, b: Bucket) => b === "all" || (b === "1-7" ? l.days_overdue <= 7 : b === "8-30" ? l.days_overdue > 7 && l.days_overdue <= 30 : l.days_overdue > 30);

/**
 * All loans: the newest 200 (the API has no paging, only `limit`), 25 a page. The status filter
 * asks the backend (`?status=`; "Late" is active with days overdue). The search matches loan
 * references here and customers' names, phones and NINs through the customer search.
 */
export function LoanTable({
  all,
  onRetryAll,
  status,
  onStatus,
  canOpenCustomers,
  tabs = true,
}: {
  tabs?: boolean;
  all: Load<LoanView[]>;
  onRetryAll: () => void;
  status: LoanFilter;
  onStatus: (s: LoanFilter) => void;
  canOpenCustomers: boolean;
}) {
  const [open, setOpen] = useState<LoanView | null>(null);
  const [bucket, setBucket] = useState<Bucket>("all");
  const [filtered, setFiltered] = useState<Load<LoanView[]>>({ kind: "loading" });
  const [search, setSearch] = useState<Search>({ text: "", state: "idle", loans: [], borrowers: 0, error: null });

  const query = loanStatusQuery(status);
  const fetchFiltered = useCallback(async () => {
    if (!query) return;
    setFiltered({ kind: "loading" });
    const result = await listLoans({ status: query, limit: FETCH_LIMIT });
    setFiltered(result.ok ? { kind: "loaded", items: result.data } : { kind: "error", error: result });
  }, [query]);
  useEffect(() => {
    void fetchFiltered();
  }, [fetchFiltered]);

  // Names, phones and NINs go through the customer search, a moment after typing stops.
  const text = search.text.trim();
  const runSearch = useCallback(async (q: string) => {
    const found = await listCustomers({ query: q, limit: MAX_SEARCH_BORROWERS });
    if (!found.ok) {
      setSearch((s) => (s.text.trim() === q ? { ...s, state: "done", loans: [], borrowers: 0, error: found } : s));
      return;
    }
    found.data.items.forEach((c) => rememberBorrowerName(c.id, c.full_name));
    const pages = await Promise.all(found.data.items.map((c) => listLoans({ borrowerId: c.id, limit: 50 })));
    const failed = pages.find((p) => !p.ok);
    const loans = pages.flatMap((p) => (p.ok ? p.data : []));
    setSearch((s) => (s.text.trim() === q ? { ...s, state: "done", loans, borrowers: found.data.items.length, error: failed && !failed.ok ? failed : null } : s));
  }, []);
  useEffect(() => {
    if (!canOpenCustomers || text.length < 2) return;
    const timer = setTimeout(() => void runSearch(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, canOpenCustomers, runSearch]);

  const load = query ? filtered : all;
  const rows = useMemo(() => {
    if (load.kind !== "loaded") return [];
    if (!text) return load.items.filter((l) => matchesLoanFilter(l, status));
    const byId = new Map<string, LoanView>();
    for (const l of load.items) if (matchesReference(l, text)) byId.set(l.id, l);
    if (search.state === "done") for (const l of search.loans) byId.set(l.id, l);
    return [...byId.values()].filter((l) => matchesLoanFilter(l, status)).sort((a, b) => (a.accepted_at < b.accepted_at ? 1 : -1));
  }, [load, text, search, status]);

  const overdue = status === "overdue";
  const cols = useMemo(() => (overdue ? overdueColumns(canOpenCustomers) : loanColumns(canOpenCustomers)), [overdue, canOpenCustomers]);
  const shown = useMemo(() => (overdue ? rows.filter((l) => inBucket(l, bucket)) : rows), [rows, overdue, bucket]);
  const searching = text.length >= 2 && canOpenCustomers && search.state !== "done";

  const capped = load.kind === "loaded" && load.items.length >= FETCH_LIMIT && !text;
  return (
    <div className="grid gap-3">
      <DataTable
        title={
          load.kind === "loaded" && !searching
            ? `${capped ? `${shown.length}+` : shown.length} ${overdue ? "overdue loans" : shown.length === 1 ? "loan" : "loans"}`
            : status === "overdue"
              ? "Overdue loans"
              : "Loans"
        }
        subheader={
          overdue ? (
            <ChipTabs
              label="Overdue lists"
              value={bucket}
              onChange={setBucket}
              tabs={[
                { value: "all", label: "All overdue" },
                { value: "1-7", label: "1–7 days" },
                { value: "8-30", label: "8–30 days" },
                { value: "31+", label: "31+ days" },
              ]}
            />
          ) : tabs ? (
            <ChipTabs
              label="Loan lists"
              value={status}
              onChange={onStatus}
              tabs={[
                { value: "all", label: "All loans" },
                { value: "active", label: "Active" },
                { value: "overdue", label: "Overdue" },
                { value: "repaid", label: "Repaid" },
                { value: "awaiting_payout", label: "Awaiting payout" },
              ]}
            />
          ) : undefined
        }
        caption={status === "all" ? "All loans" : `Loans: ${LOAN_FILTER_WORDS[status]}`}
        columns={cols}
        data={shown}
        getRowId={(l) => l.id}
        loading={load.kind === "loading" || (searching && rows.length === 0)}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => (query ? void fetchFiltered() : onRetryAll())}
        search={{
          placeholder: "Search name or loan ID...",
          label: "Find a loan",
          value: search.text,
          onChange: (value) => setSearch({ text: value, state: value.trim().length >= 2 && canOpenCustomers ? "searching" : "done", loans: [], borrowers: 0, error: null }),
        }}
        paging={{ mode: "client", pageSize: 10 }}
        dates={{ get: (l) => (overdue ? firstOverdueDate(l) : l.accepted_at) }}
        filters={overdue ? [] : [{ id: "status", label: "Status", options: ["Active", "Overdue", "Repaid", "Awaiting payout", "On hold", "Payout failed"].map((v) => ({ value: v, label: v })) }]}
        onOpen={(l) => setOpen(l)}
        details={false}
        rowLabel={(l) => `loan ${shortId(l.id)}`}
        empty={{ icon: Wallet, title: status === "all" ? "No loans yet" : `${LOAN_FILTER_WORDS[status]}: nobody`, description: EMPTY[status] }}
      />
      <p className="sr-only" role="status">
        {text ? (searching ? `Searching customers for ${text}` : `${rows.length} ${rows.length === 1 ? "loan matches" : "loans match"} ${text}`) : ""}
      </p>
      {search.error ? <ErrorState error={search.error} title="Couldn't search customers" onRetry={() => void runSearch(text)} /> : null}
      <DetailDrawer open={open !== null} title={open ? `Loan ${shortId(open.id)}` : "Loan"} onClose={() => setOpen(null)}>
        {open ? <LoanQuickView loanId={open.id} /> : null}
      </DetailDrawer>
    </div>
  );
}
