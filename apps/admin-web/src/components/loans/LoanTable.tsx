"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Download, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AmountCell, DataTable, DateCell } from "@/components/app/DataTable";
import { DetailDrawer } from "@/components/app/DetailDrawer";
import { ErrorState } from "@/components/app/ErrorState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { BorrowerCell, rememberBorrowerName } from "@/components/BorrowerName";
import { Button } from "@/components/ui/button";
import type { ApiFailure } from "@/lib/client-api";
import { downloadCsv, toCsv } from "@/lib/csv";
import { formatDay, money } from "@/lib/format";
import { LOAN_FILTER_OPTIONS, LOAN_FILTER_WORDS, loanStatus, productName } from "@/lib/loans";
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

function columns(canOpenCustomers: boolean): ColumnDef<LoanView, unknown>[] {
  return [
    {
      id: "customer",
      header: "Customer",
      accessorFn: (l) => l.id,
      enableSorting: false,
      cell: ({ row }) => <BorrowerCell id={row.original.borrower_id} detail={<LoanRef id={row.original.id} extra={productName(row.original.product_id)} />} canOpen={canOpenCustomers} link={false} />,
    },
    {
      id: "status",
      header: "Status",
      accessorFn: (l) => loanStatus(l).label,
      cell: ({ row }) => <StatusBadge variant="dot" {...loanStatus(row.original)} sub={row.original.pay_to ? `Pays from ${row.original.pay_to}` : undefined} />,
    },
    {
      id: "amount",
      header: "Amount",
      accessorFn: (l) => Number(l.principal),
      meta: { className: "text-right" },
      cell: ({ row }) => <AmountCell amount={money(row.original.principal)} detail={`${money(row.original.balance)} left`} />,
    },
    {
      id: "next",
      header: "Next payment",
      accessorFn: (l) => l.next_due_date ?? "",
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) =>
        row.original.next_due_date ? (
          <DateCell
            iso={row.original.next_due_date}
            text={formatDay(row.original.next_due_date)}
            detail={
              <span className="text-xs text-foreground tabular-nums" data-money>
                {money(row.original.next_due_amount)}
              </span>
            }
          />
        ) : (
          <span className="text-sm text-muted-foreground">Nothing due</span>
        ),
    },
  ];
}

function exportLoans(rows: LoanView[]) {
  const csv = toCsv(
    ["Loan ID", "Customer ID", "Status", "Amount", "Left to pay", "Next payment", "Next amount", "Accepted"],
    rows.map((l) => [l.id, l.borrower_id, loanStatus(l).label, l.principal, l.balance, l.next_due_date ?? "", l.next_due_amount ?? "", l.accepted_at.slice(0, 10)]),
  );
  downloadCsv(`lendwise-loans-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}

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
  subheader,
}: {
  all: Load<LoanView[]>;
  onRetryAll: () => void;
  status: LoanFilter;
  onStatus: (s: LoanFilter) => void;
  canOpenCustomers: boolean;
  /** Between the page title and the search card: the loan book counts. */
  subheader?: React.ReactNode;
}) {
  const [open, setOpen] = useState<LoanView | null>(null);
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

  const cols = useMemo(() => columns(canOpenCustomers), [canOpenCustomers]);
  const searching = text.length >= 2 && canOpenCustomers && search.state !== "done";

  const capped = load.kind === "loaded" && load.items.length >= FETCH_LIMIT && !text;
  return (
    <div className="grid gap-3">
      <DataTable
        split
        title="Loans"
        titleAs="h1"
        description="Every loan after the customer accepts the offer: the money sent, what comes back, and who is late."
        subheader={subheader}
        count={load.kind === "loaded" && !searching ? (capped ? `${rows.length}+` : rows.length) : undefined}
        caption={status === "all" ? "All loans" : `Loans: ${LOAN_FILTER_WORDS[status]}`}
        columns={cols}
        data={rows}
        getRowId={(l) => l.id}
        loading={load.kind === "loading" || (searching && rows.length === 0)}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => (query ? void fetchFiltered() : onRetryAll())}
        search={{
          placeholder: "Loan reference, customer name, phone or NIN",
          label: "Find a loan",
          value: search.text,
          onChange: (value) => setSearch({ text: value, state: value.trim().length >= 2 && canOpenCustomers ? "searching" : "done", loans: [], borrowers: 0, error: null }),
        }}
        filters={[{ id: "status", label: "Status", allLabel: "All loans", options: LOAN_FILTER_OPTIONS, value: status === "all" ? "" : status, onChange: (v) => onStatus((v || "all") as LoanFilter) }]}
        paging={{ mode: "client", pageSize: 10 }}
        toolbar={
          <Button variant="outline" className="h-10 rounded-xl bg-card shadow-none" disabled={rows.length === 0} onClick={() => exportLoans(rows)}>
            <Download aria-hidden="true" />
            Export CSV
          </Button>
        }
        onOpen={(l) => setOpen(l)}
        rowLabel={(l) => `loan ${shortId(l.id)}`}
        footer={capped ? <p className="text-sm text-muted-foreground">These are the newest {FETCH_LIMIT} loans. Search to find older ones.</p> : undefined}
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
