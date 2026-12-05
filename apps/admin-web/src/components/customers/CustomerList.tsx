"use client";

import type { CustomerSummary } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ChipTabs } from "@/components/app/ChipTabs";
import { DataTable, PersonCell } from "@/components/app/DataTable";
import { DetailDrawer } from "@/components/app/DetailDrawer";
import { PageHeader } from "@/components/app/PageHeader";
import { Icon } from "@/components/lw/Icon";
import { StatusPill, plainMoney } from "@/components/lw/kit";
import type { BorrowerLimitView } from "@lendwise/api-types";
import { getBorrowerLimit, type ApiFailure } from "@/lib/client-api";
import type { DisplayStatus } from "@/lib/display-status";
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

const COUNT_FAILED: ApiFailure = { ok: false, status: 0, code: "count_failed", detail: null, message: "Couldn't read the customer list." };

const NEW_SIGNUP = new Set<CustomerSummary["identity_status"]>(["not_started", "in_progress"]);

export type CustomerTab = "all" | "verified" | "pending" | "unverified";
const TAB_MATCH: Record<Exclude<CustomerTab, "all">, (c: CustomerSummary) => boolean> = {
  verified: (c) => c.identity_status === "verified",
  pending: (c) => c.identity_status === "pending" || c.identity_status === "in_progress",
  unverified: (c) => (NEW_SIGNUP.has(c.identity_status) && c.identity_status !== "in_progress") || c.identity_status === "rejected",
};

const ID_PILL: Record<CustomerSummary["identity_status"], DisplayStatus> = {
  verified: { label: "Verified", tone: "green" },
  pending: { label: "Pending", tone: "amber" },
  in_progress: { label: "Pending", tone: "amber" },
  not_started: { label: "Not verified", tone: "grey" },
  rejected: { label: "Not verified", tone: "red" },
};

/** "07XX XXX 124": the phone the API gives, masked like the design when it is partly hidden. */
const phoneText = (p: string | null) => (p ? p.replace(/^\+?256/, "0") : "—");

function LevelCell({ id }: { id: string }) {
  const limit = useBorrowerLimit(id);
  if (limit === undefined) return <span className="text-sm text-muted-foreground">…</span>;
  if (!limit || typeof limit.level !== "number") return <span className="text-sm text-muted-foreground">—</span>;
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-[#fff4d9] px-2.5 text-[11px] font-medium text-[#956400]">
      <span aria-hidden="true">★</span> Level {limit.level}
    </span>
  );
}

function LimitCell({ id }: { id: string }) {
  const limit = useBorrowerLimit(id);
  if (limit === undefined) return <span className="text-sm text-muted-foreground">…</span>;
  return <span className="whitespace-nowrap text-sm tabular-nums">{limit?.limit ? `${limit.currency} ${plainMoney(limit.limit)}` : "—"}</span>;
}

function columns(): ColumnDef<CustomerSummary, unknown>[] {
  return [
    {
      id: "customer",
      header: "Customer",
      accessorFn: (c) => c.full_name ?? "",
      cell: ({ row: { original: c } }) => <PersonCell name={c.full_name ?? "Name not given yet"} detail={shortId(c.id)} />,
    },
    {
      id: "phone",
      header: "Phone number",
      accessorFn: (c) => c.phone ?? "",
      meta: { className: "hidden md:table-cell" },
      cell: ({ row: { original: c } }) => <span className="whitespace-nowrap text-sm">{phoneText(c.phone)}</span>,
    },
    { id: "level", header: "Level", enableSorting: false, meta: { className: "hidden lg:table-cell" }, cell: ({ row: { original: c } }) => <LevelCell id={c.id} /> },
    { id: "limit", header: "Borrowing limit", enableSorting: false, meta: { className: "hidden lg:table-cell" }, cell: ({ row: { original: c } }) => <LimitCell id={c.id} /> },
    {
      id: "identity",
      header: "Identity status",
      accessorFn: (c) => ID_PILL[c.identity_status]?.label ?? c.identity_status,
      filterFn: (row, id, value) => !value || row.getValue(id) === value,
      cell: ({ row: { original: c } }) => <StatusPill status={ID_PILL[c.identity_status] ?? { label: c.identity_status, tone: "grey" }} />,
    },
  ];
}

const limits = new Map<string, Promise<BorrowerLimitView | null>>();
function useBorrowerLimit(id: string): BorrowerLimitView | null | undefined {
  const [value, setValue] = useState<BorrowerLimitView | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const p = limits.get(id) ?? getBorrowerLimit(id).then((r) => (r.ok ? r.data : null));
    limits.set(id, p);
    void p.then((v) => live && setValue(v));
    return () => {
      live = false;
    };
  }, [id]);
  return value;
}

/**
 * Borrower accounts, newest first. The backend searches (name, email, phone, or the last
 * characters of the NIN) and pages by cursor; the table shows one page at a time.
 */
export function CustomerList({ initialQuery = "" }: { initialQuery?: string }) {
  const [tab, setTab] = useState<CustomerTab>("all");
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

  // Counts and the status tabs come from reading the list itself (the API has no counts).
  const [counts, setCounts] = useState<IdentityCounts | "loading" | "error">("loading");
  useEffect(() => {
    let live = true;
    void countCustomers().then((r) => live && setCounts(r.ok ? r.data : "error"));
    return () => {
      live = false;
    };
  }, []);
  const cols = useMemo(() => columns(), []);
  const loaded = counts !== "loading" && counts !== "error" ? counts : null;
  const tabRows = useMemo(() => {
    if (!loaded || tab === "all") return [];
    const q = typed.trim().toLowerCase();
    return loaded.items.filter(TAB_MATCH[tab]).filter((c) => !q || (c.full_name ?? "").toLowerCase().includes(q) || (c.phone ?? "").includes(q));
  }, [loaded, tab, typed]);
  const verified = loaded?.byStatus.verified ?? 0;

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

  const shownCount = loaded ? (loaded.capped ? `${loaded.total.toLocaleString("en-US")}+` : loaded.total) : null;
  const tabs = (
    <ChipTabs
      label="Customer lists"
      value={tab}
      onChange={setTab}
      tabs={[
        { value: "all", label: "All customers" },
        { value: "verified", label: "Verified" },
        { value: "pending", label: "Pending" },
        { value: "unverified", label: "Not verified" },
      ]}
    />
  );
  const rowsShown = tab === "all" ? (load.kind === "loaded" ? load.items.length : null) : tabRows.length;
  const common = {
    title: rowsShown === null ? "Customers" : `${rowsShown} ${rowsShown === 1 ? "customer" : "customers"}`,
    subheader: tabs,
    caption: "Customers",
    columns: cols,
    getRowId: (c: CustomerSummary) => c.id,
    onOpen: (c: CustomerSummary) => setOpen(c),
    details: false,
    rowLabel: (c: CustomerSummary) => c.full_name ?? c.id,
    search: { placeholder: "Search name or phone number...", label: "Find a customer", value: typed, onChange: (v: string) => setTyped(v.slice(0, QUERY_MAX)) },
    dates: { get: (c: CustomerSummary) => c.created_at },
    filters: [{ id: "identity", label: "Identity status", options: ["Verified", "Pending", "Not verified"].map((v) => ({ value: v, label: v })) }],
  };
  const pending = loaded ? loaded.byStatus.pending + loaded.byStatus.in_progress : 0;
  const unverified = loaded ? loaded.byStatus.not_started + loaded.byStatus.rejected : 0;
  const pct = (n: number) => (loaded && loaded.total > 0 ? (n / loaded.total) * 100 : 0);

  return (
    <>
      <PageHeader title="All customers" description="Manage borrower profiles, borrowing levels and identity status." />
      <section aria-label="Customers at a glance" className="mb-8 grid gap-6 lg:grid-cols-[328fr_680fr]">
        <div className="lw-rise flex min-h-[176px] flex-col rounded-2xl bg-primary px-6 py-6 text-white">
          <div className="flex items-start justify-between">
            <p className="text-sm font-medium">Total customers</p>
            <Icon name="customers" className="text-white" />
          </div>
          <p className="mt-4 text-[40px] font-bold leading-tight tabular-nums">
            {counts === "error" ? "—" : shownCount === null ? "…" : typeof shownCount === "number" ? shownCount.toLocaleString("en-US") : shownCount}
          </p>
          <p className="mt-auto text-xs">Registered borrowers</p>
        </div>
        <div className="rounded-2xl bg-card px-6 py-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-foreground">Identity verification</h2>
            <span className="text-xs text-muted-foreground">{loaded ? `${loaded.total.toLocaleString("en-US")} customers` : ""}</span>
          </div>
          <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-[#e6e6ee]" role="img" aria-label={`Verified ${verified}, pending ${pending}, not verified ${unverified}`}>
            <span className="h-full bg-[#16834a] transition-[width] duration-700" style={{ width: `${pct(verified)}%` }} />
            <span className="h-full bg-[#e8b84a] transition-[width] duration-700" style={{ width: `${pct(pending)}%` }} />
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-4">
            {[
              ["Verified", verified],
              ["Pending", pending],
              ["Not verified", unverified],
            ].map(([label, value]) => (
              <div key={label as string}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-2xl font-bold text-foreground tabular-nums">{loaded ? (value as number).toLocaleString("en-US") : counts === "error" ? "—" : "…"}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      {tab === "all" ? (
        <DataTable
          key="all"
          {...common}
          data={load.kind === "loaded" ? load.items : []}
          loading={load.kind === "loading"}
          error={error}
          onRetry={() => void fetchPage()}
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
      ) : (
        <DataTable
          key={tab}
          {...common}
          data={tabRows}
          loading={counts === "loading"}
          error={counts === "error" ? COUNT_FAILED : null}
          paging={{ mode: "client", pageSize: PAGE }}
          empty={{ icon: UsersRound, title: "Nobody here", description: "No customer is in this list right now." }}
        />
      )}
      <DetailDrawer open={open !== null} title={open?.full_name ?? "Customer"} onClose={() => setOpen(null)}>
        {open ? <CustomerQuickView customerId={open.id} onOpenLoan={setLoanId} /> : null}
      </DetailDrawer>
      <DetailDrawer open={loanId !== null} title="Loan" onClose={() => setLoanId(null)}>
        {loanId ? <LoanQuickView loanId={loanId} /> : null}
      </DetailDrawer>
    </>
  );
}
