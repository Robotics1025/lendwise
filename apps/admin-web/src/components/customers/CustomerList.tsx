"use client";

import type { CustomerSummary } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { Download, UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, DateCell, PersonCell } from "@/components/app/DataTable";
import { DetailDrawer } from "@/components/app/DetailDrawer";
import { StatusBadge, statusStyle } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import type { ApiFailure } from "@/lib/client-api";
import { downloadCsv, toCsv } from "@/lib/csv";
import { formatDay } from "@/lib/format";
import { shortId } from "@/lib/servicing";
import { listCustomers } from "@/lib/servicing-api";

import { LoanQuickView } from "../loans/LoanQuickView";
import { CustomerQuickView } from "./CustomerQuickView";
import { countCustomers, type IdentityCounts } from "./CustomerSummary";

const PAGE = 10;
const QUERY_MAX = 100;
const DEBOUNCE_MS = 350;

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: CustomerSummary[]; next: string | null };

export const customerHref = (id: string) => `/customers/${encodeURIComponent(id)}`;

const COLUMNS: ColumnDef<CustomerSummary, unknown>[] = [
  {
    id: "ref",
    header: "Customer ID",
    accessorFn: (c) => c.id,
    enableSorting: false,
    meta: { className: "hidden lg:table-cell" },
    cell: ({ row: { original: c } }) => (
      <span className="font-mono text-sm text-muted-foreground" title={c.id}>
        #{shortId(c.id)}
      </span>
    ),
  },
  {
    id: "customer",
    header: "Name",
    accessorFn: (c) => c.full_name ?? "",
    cell: ({ row: { original: c } }) => <PersonCell name={c.full_name ?? "Name not given yet"} />,
  },
  {
    id: "phone",
    header: "Phone",
    accessorFn: (c) => c.phone ?? "",
    enableSorting: false,
    meta: { className: "hidden md:table-cell" },
    cell: ({ row: { original: c } }) => <span className="text-sm text-foreground tabular-nums">{c.phone ?? "No phone yet"}</span>,
  },
  {
    id: "identity",
    header: "ID check",
    accessorFn: (c) => c.identity_status,
    cell: ({ row: { original: c } }) => <StatusBadge kind="identity" status={c.identity_status} />,
  },
  {
    id: "joined",
    header: "Joined",
    accessorFn: (c) => c.created_at,
    meta: { className: "hidden sm:table-cell" },
    cell: ({ row: { original: c } }) => <DateCell iso={c.created_at} text={formatDay(c.created_at)} />,
  },
];

function exportCustomers(rows: CustomerSummary[]) {
  const csv = toCsv(
    ["Customer ID", "Name", "Phone", "ID check", "Joined"],
    rows.map((c) => [c.id, c.full_name ?? "", c.phone ?? "", statusStyle("identity", c.identity_status).label, c.created_at.slice(0, 10)]),
  );
  downloadCsv(`lendwise-customers-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}

/**
 * Borrower accounts, newest first. The backend searches (name, email, phone, or the last
 * characters of the NIN) and pages by cursor; the table shows one page at a time.
 */
export function CustomerList({ initialQuery = "" }: { initialQuery?: string }) {
  // The header search opens /customers?query=…; the page keys this list by that query.
  const [typed, setTyped] = useState(initialQuery.slice(0, QUERY_MAX));
  const [query, setQuery] = useState(() => initialQuery.slice(0, QUERY_MAX).trim());
  // cursors[i] opens page i; page 0 has none.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [open, setOpen] = useState<CustomerSummary | null>(null);
  const [loanId, setLoanId] = useState<string | null>(null);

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
    setLoad(
      result.ok
        ? {
            kind: "loaded",
            items: result.data.items,
            next: result.data.next_cursor,
          }
        : { kind: "error", error: result },
    );
  }, [query, cursor]);

  useEffect(() => {
    void fetchPage();
  }, [fetchPage]);

  // The number after the title, counted from the list itself.
  const [counts, setCounts] = useState<IdentityCounts | "loading" | "error">("loading");
  useEffect(() => {
    let live = true;
    void countCustomers().then((r) => live && setCounts(r.ok ? r.data : "error"));
    return () => {
      live = false;
    };
  }, []);

  const next = load.kind === "loaded" ? load.next : null;
  const error = useMemo<ApiFailure | null>(() => {
    if (load.kind !== "error") return null;
    // A 422 is a search the backend can't run (too short a phone or NIN fragment): say so.
    return load.error.status === 422
      ? {
          ...load.error,
          message: "That search wasn't accepted. Phone searches need at least 3 digits; NIN searches need the last 4 characters, including a digit.",
        }
      : load.error;
  }, [load]);

  return (
    <>
      <DataTable
        split
        title="Customers"
        titleAs="h1"
        count={counts !== "loading" && counts !== "error" ? (counts.capped ? `${counts.total.toLocaleString("en-US")}+` : counts.total) : undefined}
        description="Find, check and follow up on every borrower account, newest first."
        actions={
          <Button
            variant="outline"
            className="h-10 rounded-xl bg-card shadow-none"
            disabled={load.kind !== "loaded" || load.items.length === 0}
            onClick={() => load.kind === "loaded" && exportCustomers(load.items)}
          >
            <Download aria-hidden="true" />
            Export CSV
          </Button>
        }
        caption="Customers"
        columns={COLUMNS}
        data={load.kind === "loaded" ? load.items : []}
        getRowId={(c) => c.id}
        loading={load.kind === "loading"}
        error={error}
        onRetry={() => void fetchPage()}
        onOpen={(c) => setOpen(c)}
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
            ? {
                icon: UsersRound,
                title: "No customer matches",
                description: "Phone searches need at least 3 digits; NIN searches need the last 4 characters, including a digit.",
              }
            : {
                icon: UsersRound,
                title: "No customers yet",
                description: "Borrowers appear here when they create an account.",
              }
        }
      />
      <DetailDrawer open={open !== null} title={open?.full_name ?? "Customer"} onClose={() => setOpen(null)}>
        {open ? <CustomerQuickView customerId={open.id} onOpenLoan={setLoanId} /> : null}
      </DetailDrawer>
      <DetailDrawer open={loanId !== null} title="Loan" onClose={() => setLoanId(null)}>
        {loanId ? <LoanQuickView loanId={loanId} /> : null}
      </DetailDrawer>
    </>
  );
}
