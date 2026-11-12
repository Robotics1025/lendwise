"use client";

import type { CustomerSummary } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, PersonCell } from "@/components/app/DataTable";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import type { ApiFailure } from "@/lib/client-api";
import { formatDay } from "@/lib/format";
import { listCustomers } from "@/lib/servicing-api";

const PAGE = 20;
const QUERY_MAX = 100;
const DEBOUNCE_MS = 350;

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: CustomerSummary[]; next: string | null };

export const customerHref = (id: string) => `/customers/${encodeURIComponent(id)}`;

const COLUMNS: ColumnDef<CustomerSummary, unknown>[] = [
  {
    id: "customer",
    header: "Customer",
    accessorFn: (c) => c.full_name ?? "",
    cell: ({ row: { original: c } }) => <PersonCell name={c.full_name ?? "Name not given yet"} detail={c.phone ?? undefined} href={customerHref(c.id)} />,
  },
  {
    id: "phone",
    header: "Phone",
    accessorFn: (c) => c.phone ?? "",
    meta: { className: "hidden lg:table-cell" },
    cell: ({ getValue }) => <span className="font-mono text-xs">{String(getValue()) || "—"}</span>,
  },
  {
    id: "identity",
    header: "Identity",
    accessorFn: (c) => c.identity_status,
    cell: ({ row: { original: c } }) => <StatusBadge kind="identity" status={c.identity_status} />,
  },
  {
    id: "joined",
    header: "Joined",
    accessorFn: (c) => c.created_at,
    meta: { className: "hidden sm:table-cell" },
    cell: ({ row: { original: c } }) => <time dateTime={c.created_at}>{formatDay(c.created_at)}</time>,
  },
];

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

  const next = load.kind === "loaded" ? load.next : null;
  const error = useMemo<ApiFailure | null>(() => {
    if (load.kind !== "error") return null;
    // A 422 is a search the backend can't run (too short a phone or NIN fragment): say so.
    return load.error.status === 422
      ? { ...load.error, message: "That search wasn't accepted. Phone searches need at least 3 digits; NIN searches need the last 4 characters, including a digit." }
      : load.error;
  }, [load]);

  return (
    <>
      <PageHeader title="Customers" description="Borrower accounts, newest first. NINs show only their last four characters." />
      <DataTable
        caption="Customers"
        columns={COLUMNS}
        data={load.kind === "loaded" ? load.items : []}
        getRowId={(c) => c.id}
        loading={load.kind === "loading"}
        error={error}
        onRetry={() => void fetchPage()}
        rowHref={(c) => customerHref(c.id)}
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
    </>
  );
}
