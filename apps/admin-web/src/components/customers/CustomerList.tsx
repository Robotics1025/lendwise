"use client";

import type { CustomerSummary, Portfolio } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, DateCell, PersonCell } from "@/components/app/DataTable";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { useMe } from "@/components/shell/MeContext";
import type { ApiFailure } from "@/lib/client-api";
import { formatDay } from "@/lib/format";
import { canReadPortfolio, getPortfolio } from "@/lib/portfolio";
import { listCustomers } from "@/lib/servicing-api";

import { ContactActions } from "./ContactActions";
import { CustomerQuickView } from "./CustomerQuickView";
import { countCustomers, IdentitySummary, isPortfolio, LoanStateSummary, type IdentityCounts } from "./CustomerSummary";

const PAGE = 10;
const QUERY_MAX = 100;
const DEBOUNCE_MS = 350;

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: CustomerSummary[]; next: string | null };

export const customerHref = (id: string) => `/customers/${encodeURIComponent(id)}`;

const ID_SUB: Partial<Record<CustomerSummary["identity_status"], string>> = {
  pending: "Waiting for staff",
  in_progress: "Not sent in yet",
  rejected: "Can send it again",
};

function columns(peek: (c: CustomerSummary) => void): ColumnDef<CustomerSummary, unknown>[] {
  return [
  {
    id: "customer",
    header: "Customer",
    accessorFn: (c) => c.full_name ?? "",
    cell: ({ row: { original: c } }) => <PersonCell name={c.full_name ?? "Name not given yet"} detail={c.phone ?? "No phone yet"} href={customerHref(c.id)} />,
  },
  {
    id: "identity",
    header: "ID check",
    accessorFn: (c) => c.identity_status,
    cell: ({ row: { original: c } }) => <StatusBadge variant="dot" kind="identity" status={c.identity_status} sub={ID_SUB[c.identity_status]} />,
  },
  {
    id: "joined",
    header: "Joined",
    accessorFn: (c) => c.created_at,
    meta: { className: "hidden sm:table-cell" },
    cell: ({ row: { original: c } }) => <DateCell iso={c.created_at} text={formatDay(c.created_at)} />,
  },
  {
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    enableSorting: false,
    meta: { className: "text-right" },
    cell: ({ row: { original: c } }) => {
      const name = c.full_name ?? "this customer";
      return (
        <span className="flex justify-end gap-1.5">
          <ContactActions name={name} phone={c.phone} />
          <Button variant="outline" size="icon" className="size-9 rounded-lg text-muted-foreground hover:text-primary" title="Quick view" aria-label={`Quick view of ${name}`} onClick={() => peek(c)}>
            <Eye aria-hidden="true" />
          </Button>
        </span>
      );
    },
  },
  ];
}

/**
 * Borrower accounts, newest first. The backend searches (name, email, phone, or the last
 * characters of the NIN) and pages by cursor; the table shows one page at a time.
 */
export function CustomerList({ initialQuery = "" }: { initialQuery?: string }) {
  const me = useMe();
  const showLoans = canReadPortfolio(me.roles);
  // The header search opens /customers?query=…; the page keys this list by that query.
  const [typed, setTyped] = useState(initialQuery.slice(0, QUERY_MAX));
  const [query, setQuery] = useState(() => initialQuery.slice(0, QUERY_MAX).trim());
  // cursors[i] opens page i; page 0 has none.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [peeking, setPeeking] = useState<CustomerSummary | null>(null);
  const cols = useMemo(() => columns(setPeeking), []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = typed.trim();
      if (next === query) return;
      setQuery(next);
      setCursors([null]);
      setPageIndex(0);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed, query]);

  const cursor = cursors[pageIndex] ?? null;
  const fetchPage = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listCustomers({ query, cursor, limit: PAGE });
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, [query, cursor]);

  useEffect(() => {
    void fetchPage();
  }, [fetchPage]);

  // The right panel: ID-check counts (read from the list itself) and the loan book by state.
  const [counts, setCounts] = useState<IdentityCounts | "loading" | "error">("loading");
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  useEffect(() => {
    let live = true;
    void countCustomers().then((r) => live && setCounts(r.ok ? r.data : "error"));
    if (showLoans) void getPortfolio().then((r) => live && setPortfolio(r.ok && isPortfolio(r.data) ? r.data : null));
    return () => {
      live = false;
    };
  }, [showLoans]);

  const next = load.kind === "loaded" ? load.next : null;
  const error = useMemo<ApiFailure | null>(() => {
    if (load.kind !== "error") return null;
    // A 422 is a search the backend can't run (too short a phone or NIN fragment): say so.
    return load.error.status === 422
      ? { ...load.error, message: "That search wasn't accepted. Phone searches need at least 3 digits; NIN searches need the last 4 characters, including a digit." }
      : load.error;
  }, [load]);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <DataTable
        title="Customers"
        titleAs="h1"
        count={counts !== "loading" && counts !== "error" ? (counts.capped ? `${counts.total.toLocaleString("en-US")}+` : counts.total) : undefined}
        description="Borrower accounts, newest first. NINs show only their last four characters."
        caption="Customers"
        columns={cols}
        data={load.kind === "loaded" ? load.items : []}
        getRowId={(c) => c.id}
        loading={load.kind === "loading"}
        error={error}
        onRetry={() => void fetchPage()}
        rowHref={(c) => customerHref(c.id)}
        rowLabel={(c) => c.full_name ?? c.id}
        search={{
          placeholder: "Name, email, phone or last 4 of NIN",
          label: "Find a customer",
          value: typed,
          onChange: (v) => setTyped(v.slice(0, QUERY_MAX)),
        }}
        paging={{
          mode: "server",
          pageIndex,
          pageSize: PAGE,
          hasNextPage: next !== null,
          knownPages: cursors.length,
          onPageChange: (index) => {
            if (index > pageIndex && next) setCursors((c) => [...c.slice(0, index), next]);
            setPageIndex(index);
          },
        }}
        empty={
          query
            ? { icon: UsersRound, title: "No customer matches", description: "Phone searches need at least 3 digits; NIN searches need the last 4 characters, including a digit." }
            : { icon: UsersRound, title: "No customers yet", description: "Borrowers appear here when they create an account." }
        }
      />
      <aside aria-label="Customer summary" className="grid overflow-hidden rounded-2xl border border-border bg-card">
        <IdentitySummary counts={counts} />
        {portfolio ? <LoanStateSummary portfolio={portfolio} /> : null}
      </aside>
      <CustomerQuickView customerId={peeking?.id ?? null} fallbackName={peeking?.full_name ?? undefined} onClose={() => setPeeking(null)} />
    </div>
  );
}
