"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Download, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ChipTabs } from "@/components/app/ChipTabs";
import { DataTable, DateCell } from "@/components/app/DataTable";
import { RowActions } from "@/components/app/RowActions";
import { DetailDrawer } from "@/components/app/DetailDrawer";
import { ErrorState } from "@/components/app/ErrorState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { BorrowerCell, rememberBorrowerName } from "@/components/BorrowerName";
import { Button } from "@/components/ui/button";
import type { ApiFailure } from "@/lib/client-api";
import { downloadCsv, toCsv } from "@/lib/csv";
import { formatDay, money } from "@/lib/format";
import { LOAN_FILTER_WORDS, loanStatus } from "@/lib/loans";
import { loanStatusQuery, matchesLoanFilter, matchesReference, shortId, type LoanFilter, type LoanView } from "@/lib/servicing";
import { getFollowUpSummaries, listCustomers, listLoans, type FollowUpSummary } from "@/lib/servicing-api";

import { CHANNEL_WORDS, OUTCOME_WORDS, promiseBadge } from "./FollowUpPanel";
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

const DAY = 86_400_000;

/** "in 2 days", "today", "9 days late". */
function dueWords(l: LoanView, now: Date): { text: string; late: boolean } | null {
  if (l.days_overdue > 0) return { text: `${l.days_overdue} day${l.days_overdue === 1 ? "" : "s"} late`, late: true };
  if (!l.next_due_date) return null;
  const days = Math.round((Date.parse(`${l.next_due_date}T00:00:00Z`) - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / DAY);
  return { text: days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`, late: false };
}

function Progress({ loan }: { loan: LoanView }) {
  const plan = Array.isArray(loan.instalments) ? loan.instalments : [];
  if (!plan.length) return <span className="text-sm text-muted-foreground">—</span>;
  const paid = plan.filter((i) => i.status === "paid").length;
  const share = Math.round((paid / plan.length) * 100);
  const tone = loan.days_overdue > 0 ? "bg-status-danger" : loan.status === "repaid" ? "bg-status-success" : "bg-primary";
  return (
    <span className="grid w-32 gap-1.5">
      <span className="text-xs font-medium text-foreground">
        {paid} of {plan.length} week{plan.length === 1 ? "" : "s"}
      </span>
      <span role="img" aria-label={`${paid} of ${plan.length} weeks paid`} className="h-1.5 overflow-hidden rounded-full bg-accent">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${share}%` }} />
      </span>
    </span>
  );
}

/** Late loans: who is on it, the last contact and any promise to pay (ADR 0031). */
function followUpColumn(followUps: Map<string, FollowUpSummary>): ColumnDef<LoanView, unknown> {
  return {
    id: "follow-up",
    header: "Follow-up",
    enableSorting: false,
    cell: ({ row }) => {
      const f = followUps.get(row.original.id);
      if (!f || (!f.assignee && !f.last_at && !f.promise)) return <span className="text-sm text-muted-foreground">Not followed up</span>;
      return (
        <span className="grid gap-1 text-sm">
          {f.promise ? promiseBadge(f.promise) : null}
          <span className="text-foreground">{f.assignee ? (f.assignee.staff_name ?? f.assignee.staff_id) : "Nobody on it"}</span>
          {f.last_at && f.last_channel ? (
            <span className="text-xs text-muted-foreground">
              {CHANNEL_WORDS[f.last_channel]}
              {f.last_outcome ? ` · ${OUTCOME_WORDS[f.last_outcome]}` : ""} · {formatDay(f.last_at)}
            </span>
          ) : null}
        </span>
      );
    },
  };
}

function columns(canOpenCustomers: boolean, open: (l: LoanView) => void, now: Date, followUps: Map<string, FollowUpSummary> | null): ColumnDef<LoanView, unknown>[] {
  const cols: ColumnDef<LoanView, unknown>[] = [
    {
      id: "customer",
      header: "Borrower",
      accessorFn: (l) => l.id,
      enableSorting: false,
      cell: ({ row }) => <BorrowerCell id={row.original.borrower_id} detail={row.original.pay_to || undefined} canOpen={canOpenCustomers} link={false} />,
    },
    {
      id: "loan",
      header: "Loan",
      accessorFn: (l) => l.id,
      enableSorting: false,
      meta: { className: "hidden lg:table-cell" },
      cell: ({ row }) => (
        <span className="font-mono text-sm text-muted-foreground" title={row.original.id}>
          {shortId(row.original.id)}
        </span>
      ),
    },
    {
      id: "amount",
      header: "Amount",
      accessorFn: (l) => Number(l.principal),
      cell: ({ row }) => {
        const week = Array.isArray(row.original.instalments) ? row.original.instalments[0]?.amount : undefined;
        return (
          <span className="grid">
            <span className="text-sm font-semibold text-foreground tabular-nums" data-money>
              {money(row.original.principal)}
            </span>
            {week ? <span className="text-xs text-muted-foreground tabular-nums">{money(week)} / week</span> : null}
          </span>
        );
      },
    },
    {
      id: "progress",
      header: "Progress",
      accessorFn: (l) => Number(l.paid),
      enableSorting: false,
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => <Progress loan={row.original} />,
    },
    {
      id: "next",
      header: "Next payment",
      accessorFn: (l) => l.next_due_date ?? "",
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => {
        const l = row.original;
        const words = dueWords(l, now);
        if (!l.next_due_date) return <span className="text-sm text-muted-foreground">{l.status === "repaid" && l.closed_at ? `Paid ${formatDay(l.closed_at)}` : "—"}</span>;
        return (
          <DateCell
            iso={l.next_due_date}
            text={formatDay(l.next_due_date)}
            detail={words ? <span className={words.late ? "text-xs font-medium text-status-danger" : "text-xs text-muted-foreground"}>{words.text}</span> : undefined}
          />
        );
      },
    },
    {
      id: "status",
      header: "Status",
      accessorFn: (l) => loanStatus(l).label,
      cell: ({ row }) => <StatusBadge {...loanStatus(row.original)} />,
    },
    {
      id: "actions",
      header: "Actions",
      enableSorting: false,
      meta: { className: "w-px text-right" },
      cell: ({ row }) => <RowActions name={`loan ${shortId(row.original.id)}`} phone={row.original.pay_to} onView={() => open(row.original)} />,
    },
  ];
  if (!followUps) return cols;
  // On the Late tab the follow-up replaces the progress bar.
  return cols.map((c) => (c.id === "progress" ? followUpColumn(followUps) : c));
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
}: {
  all: Load<LoanView[]>;
  onRetryAll: () => void;
  status: LoanFilter;
  onStatus: (s: LoanFilter) => void;
  canOpenCustomers: boolean;
}) {
  const [open, setOpen] = useState<LoanView | null>(null);
  // Ticked rows: Export downloads only these when any are ticked.
  const [picked, setPicked] = useState<LoanView[]>([]);
  const [now] = useState(() => new Date());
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

  // Late tab: one follow-up line per loan shown (ADR 0031).
  const [followUps, setFollowUps] = useState<Map<string, FollowUpSummary> | null>(null);
  const lateIds =
    status === "overdue"
      ? rows
          .map((l) => l.id)
          .slice(0, 200)
          .join(",")
      : "";
  useEffect(() => {
    if (!lateIds) {
      setFollowUps(null);
      return;
    }
    let live = true;
    void getFollowUpSummaries(lateIds.split(",")).then((r) => {
      if (live) setFollowUps(new Map(r.ok ? r.data.map((f) => [f.loan_id, f]) : []));
    });
    return () => {
      live = false;
    };
  }, [lateIds]);

  const cols = useMemo(() => columns(canOpenCustomers, setOpen, now, followUps), [canOpenCustomers, now, followUps]);
  const book = all.kind === "loaded" ? all.items : null;
  const count = (f: LoanFilter) => (book ? book.filter((l) => matchesLoanFilter(l, f)).length : null);
  const searching = text.length >= 2 && canOpenCustomers && search.state !== "done";

  const capped = load.kind === "loaded" && load.items.length >= FETCH_LIMIT && !text;
  return (
    <div className="grid gap-3">
      <DataTable
        title="Loans"
        titleAs="h1"
        description="Every loan after the customer accepts the offer: the money sent, what comes back, and who is late."
        subheader={
          <ChipTabs
            label="Loan lists"
            value={status}
            onChange={onStatus}
            tabs={[
              { value: "all", label: "All", count: count("all") },
              { value: "active", label: "Ongoing", count: count("active") },
              { value: "new" as LoanFilter, label: "New requests", href: "/requests?view=open" },
              { value: "awaiting_payout", label: "Waiting payout", count: count("awaiting_payout") },
              { value: "payout_failed", label: "Money not sent", count: count("payout_failed") },
              { value: "overdue", label: "Late", count: count("overdue") },
              { value: "repaid", label: "Paid off", count: count("repaid") },
            ]}
          />
        }
        count={load.kind === "loaded" && !searching ? (capped ? `${rows.length}+` : rows.length) : undefined}
        caption={status === "all" ? "All loans" : `Loans: ${LOAN_FILTER_WORDS[status]}`}
        columns={cols}
        data={rows}
        getRowId={(l) => l.id}
        loading={load.kind === "loading" || (searching && rows.length === 0)}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => (query ? void fetchFiltered() : onRetryAll())}
        search={{
          placeholder: "Search borrower, loan ID or phone…",
          label: "Find a loan",
          value: search.text,
          onChange: (value) => setSearch({ text: value, state: value.trim().length >= 2 && canOpenCustomers ? "searching" : "done", loans: [], borrowers: 0, error: null }),
        }}
        paging={{ mode: "client", pageSize: 10 }}
        selectable
        onSelectionChange={setPicked}
        toolbar={
          <Button variant="outline" className="h-9 bg-card shadow-none" disabled={rows.length === 0} onClick={() => exportLoans(picked.length ? picked : rows)}>
            <Download aria-hidden="true" />
            {picked.length ? `Export ${picked.length}` : "Export"}
          </Button>
        }
        onOpen={(l) => setOpen(l)}
        details={false}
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
