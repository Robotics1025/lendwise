"use client";

import type { CustomerSummary } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import type { Portfolio } from "@lendwise/api-types";
import { CircleAlert, Clock, Download, ShieldCheck, UsersRound, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ChipTabs } from "@/components/app/ChipTabs";
import { DataTable, DateCell, PersonCell } from "@/components/app/DataTable";
import { RowActions } from "@/components/app/RowActions";
import { StatCard, StatProgress } from "@/components/app/StatCard";
import { useMe } from "@/components/shell/MeContext";
import { DetailDrawer } from "@/components/app/DetailDrawer";
import { statusStyle } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import type { ApiFailure } from "@/lib/client-api";
import { downloadCsv, toCsv } from "@/lib/csv";
import { formatDay } from "@/lib/format";
import { canReadPortfolio, getPortfolio } from "@/lib/portfolio";
import { cn } from "@/lib/utils";
import { shortId } from "@/lib/servicing";
import { listCustomers } from "@/lib/servicing-api";

import { LoanQuickView } from "../loans/LoanQuickView";
import { CustomerQuickView } from "./CustomerQuickView";
import { countCustomers, isPortfolio, type IdentityCounts } from "./CustomerSummary";

const PAGE = 10;
const QUERY_MAX = 100;
const DEBOUNCE_MS = 350;

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: CustomerSummary[]; next: string | null };

export const customerHref = (id: string) => `/customers/${encodeURIComponent(id)}`;

const COUNT_FAILED: ApiFailure = { ok: false, status: 0, code: "count_failed", detail: null, message: "Couldn't read the customer list." };

const NEW_SIGNUP = new Set<CustomerSummary["identity_status"]>(["not_started", "in_progress"]);

export type CustomerTab = "all" | "new" | "verified" | "attention" | "failed";
const TAB_MATCH: Record<Exclude<CustomerTab, "all">, (c: CustomerSummary) => boolean> = {
  new: (c) => NEW_SIGNUP.has(c.identity_status),
  verified: (c) => c.identity_status === "verified",
  attention: (c) => c.identity_status === "pending",
  failed: (c) => c.identity_status === "rejected",
};

const ID_ICON: Partial<Record<CustomerSummary["identity_status"], typeof ShieldCheck>> = { verified: ShieldCheck, rejected: CircleAlert, pending: Clock };

function columns(open: (c: CustomerSummary) => void): ColumnDef<CustomerSummary, unknown>[] {
  return [
    {
      id: "customer",
      header: "Customer",
      accessorFn: (c) => c.full_name ?? "",
      cell: ({ row: { original: c } }) => <PersonCell name={c.full_name ?? "Name not given yet"} detail={c.phone ?? "No phone yet"} />,
    },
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
      id: "identity",
      header: "ID check",
      accessorFn: (c) => c.identity_status,
      cell: ({ row: { original: c } }) => {
        const Icon = ID_ICON[c.identity_status];
        const st = statusStyle("identity", c.identity_status);
        return (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 text-sm",
              c.identity_status === "rejected" ? "text-status-danger" : c.identity_status === "verified" ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {Icon ? <Icon aria-hidden="true" className={cn("size-4", c.identity_status === "verified" && "text-status-success")} /> : null}
            {st.label}
          </span>
        );
      },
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
      header: "Actions",
      enableSorting: false,
      meta: { className: "w-px text-right" },
      cell: ({ row: { original: c } }) => <RowActions name={c.full_name ?? c.id} phone={c.phone} onView={() => open(c)} />,
    },
  ];
}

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
  const me = useMe();
  const readsMoney = canReadPortfolio(me.roles);
  const [tab, setTab] = useState<CustomerTab>("all");
  // Ticked rows: Export downloads only these when any are ticked.
  const [picked, setPicked] = useState<CustomerSummary[]>([]);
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
  const [book, setBook] = useState<Portfolio | null>(null);
  useEffect(() => {
    let live = true;
    void countCustomers().then((r) => live && setCounts(r.ok ? r.data : "error"));
    if (readsMoney) void getPortfolio().then((r) => live && r.ok && isPortfolio(r.data) && setBook(r.data));
    return () => {
      live = false;
    };
  }, [readsMoney]);
  const cols = useMemo(() => columns(setOpen), []);
  const loaded = counts !== "loading" && counts !== "error" ? counts : null;
  const n = (t: Exclude<CustomerTab, "all">) => (loaded ? loaded.items.filter(TAB_MATCH[t]).length : null);
  const tabRows = useMemo(() => {
    if (!loaded || tab === "all") return [];
    const q = typed.trim().toLowerCase();
    return loaded.items.filter(TAB_MATCH[tab]).filter((c) => !q || (c.full_name ?? "").toLowerCase().includes(q) || (c.phone ?? "").includes(q));
  }, [loaded, tab, typed]);
  const verified = loaded?.byStatus.verified ?? 0;
  const verifiedShare = loaded && loaded.total > 0 ? Math.round((verified / loaded.total) * 100) : 0;
  const late = book ? book.currencies.reduce((sum, c) => sum + c.overdue_count, 0) : null;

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
        { value: "all", label: "All", count: shownCount },
        { value: "new", label: "New sign-ups", count: n("new") },
        { value: "verified", label: "Verified", count: n("verified") },
        { value: "attention", label: "Needs attention", count: n("attention") },
        { value: "failed", label: "ID failed", count: n("failed") },
      ]}
    />
  );
  const common = {
    title: "Customers",
    count: shownCount,
    titleAs: "h1" as const,
    description: "Everyone who signed up in the app. ID checks are automatic; only exceptions come here.",
    subheader: tabs,
    caption: "Customers",
    columns: cols,
    getRowId: (c: CustomerSummary) => c.id,
    onOpen: (c: CustomerSummary) => setOpen(c),
    details: false,
    rowLabel: (c: CustomerSummary) => c.full_name ?? c.id,
    search: { placeholder: "Search name, phone or NIN…", label: "Find a customer", value: typed, onChange: (v: string) => setTyped(v.slice(0, QUERY_MAX)) },
    selectable: true,
    onSelectionChange: setPicked,
    toolbar: (
      <Button
        variant="outline"
        className="h-9 bg-card shadow-none"
        disabled={tab === "all" ? load.kind !== "loaded" || load.items.length === 0 : tabRows.length === 0}
        onClick={() => exportCustomers(picked.length ? picked : tab === "all" ? (load.kind === "loaded" ? load.items : []) : tabRows)}
      >
        <Download aria-hidden="true" />
        {picked.length ? `Export ${picked.length}` : "Export"}
      </Button>
    ),
  };

  return (
    <>
      <section aria-labelledby="customer-glance" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <h2 id="customer-glance" className="sr-only">
          Customers at a glance
        </h2>
        <StatCard
          label="Customers"
          icon={UsersRound}
          value={counts === "error" ? "Not available" : shownCount === null ? null : typeof shownCount === "number" ? shownCount.toLocaleString("en-US") : shownCount}
          hint="Signed up in the app"
        />
        <StatCard
          label="ID verified"
          icon={ShieldCheck}
          tile="green"
          value={loaded ? verified.toLocaleString("en-US") : counts === "error" ? "Not available" : null}
          footer={loaded ? <StatProgress label="Verification rate" value={verified} max={loaded.total} /> : undefined}
          badge={loaded ? { text: `${verifiedShare}%`, tone: "success" } : undefined}
        />
        {readsMoney ? <StatCard label="With a loan now" icon={Wallet} value={book ? String(book.loans_by_status?.active ?? 0) : null} hint="Repaying a loan" /> : null}
        {readsMoney ? (
          <StatCard
            label="Behind on payments"
            icon={CircleAlert}
            tile="rose"
            tone={late ? "attention" : "default"}
            value={late === null ? null : String(late)}
            hint={late ? "Late on a weekly payment" : "Nobody is late"}
          />
        ) : null}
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
          footer={loaded?.capped ? <p className="text-sm text-muted-foreground">These tabs cover the newest {loaded.total.toLocaleString("en-US")} customers.</p> : undefined}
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
