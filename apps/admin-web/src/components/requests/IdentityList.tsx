"use client";

import type { IdentityReview } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { IdCard } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ChipTabs } from "@/components/app/ChipTabs";
import { DataTable, PersonCell } from "@/components/app/DataTable";
import { Icon } from "@/components/lw/Icon";
import { StatusPill } from "@/components/lw/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import type { DisplayStatus } from "@/lib/display-status";
import { shortId } from "@/lib/servicing";
import type { IdentityTab } from "@/lib/views";

type Tab = "all" | "pending" | "verified" | "rejected";
type Row = IdentityReview;
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: Row[]; more: Record<IdentityTab, boolean> };

const STATUS: Record<string, DisplayStatus> = {
  pending: { label: "Processing", tone: "amber" },
  verified: { label: "Verified", tone: "green" },
  rejected: { label: "Not completed", tone: "grey" },
};
const statusOf = (s: string): DisplayStatus => STATUS[s] ?? { label: s, tone: "grey" };

const dayYear = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "short", year: "numeric" });
const phoneText = (p: string | null | undefined) => (p ? p.replace(/^\+?256/, "0") : "—");

export const idCheckHref = (accountId: string) => `/requests/id-checks/${encodeURIComponent(accountId)}`;

const COLUMNS: ColumnDef<Row, unknown>[] = [
  {
    id: "customer",
    header: "Customer",
    accessorFn: (r) => `${r.full_name ?? ""} ${r.account_id}`,
    cell: ({ row: { original: r } }) => <PersonCell name={r.full_name ?? shortId(r.account_id)} detail={shortId(r.account_id)} />,
  },
  {
    id: "phone",
    header: "Phone number",
    accessorFn: (r) => r.mobile_money_number ?? "",
    meta: { className: "hidden md:table-cell" },
    cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{phoneText(r.mobile_money_number)}</span>,
  },
  {
    id: "date",
    header: "Date received",
    accessorFn: (r) => r.submitted_at ?? "",
    meta: { className: "hidden sm:table-cell" },
    cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{r.submitted_at ? dayYear.format(new Date(r.submitted_at)) : "—"}</span>,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (r) => statusOf(r.status).label,
    filterFn: (row, id, value) => !value || row.getValue(id) === value,
    cell: ({ row: { original: r } }) => <StatusPill status={statusOf(r.status)} />,
  },
  {
    id: "action",
    header: "Action",
    enableSorting: false,
    cell: ({ row: { original: r } }) => (
      <Link
        href={idCheckHref(r.account_id)}
        aria-label={`View ${r.full_name ?? r.account_id}`}
        className="inline-flex h-9 w-28 items-center justify-center rounded-md bg-[#efedff] text-sm font-medium text-primary transition-colors hover:bg-[#dedbff]"
      >
        View
      </Link>
    ),
  },
];

/**
 * Figma "Identity verification": checks run automatically; staff see what is processing and the
 * outcomes, then open a record with View.
 */
export function IdentityList({ status }: { status: IdentityTab }) {
  const [tab, setTab] = useState<Tab>(status === "pending" ? "all" : status);
  const [load, setLoad] = useState<Load>({ kind: "loading" });

  const fetchAll = useCallback(async () => {
    setLoad({ kind: "loading" });
    const results = await Promise.all((["pending", "verified", "rejected"] as const).map((s) => listIdentityReviews(s)));
    const failed = results.find((r) => !r.ok);
    if (failed && !failed.ok) {
      setLoad({ kind: "error", error: failed });
      return;
    }
    const pages = results.map((r) => (r.ok ? r.data : { items: [], next_cursor: null }));
    setLoad({
      kind: "loaded",
      items: pages.flatMap((p) => p.items).sort((a, b) => ((a.submitted_at ?? "") < (b.submitted_at ?? "") ? 1 : -1)),
      more: { pending: !!pages[0]?.next_cursor, verified: !!pages[1]?.next_cursor, rejected: !!pages[2]?.next_cursor },
    });
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const items = useMemo(() => (load.kind === "loaded" ? load.items : []), [load]);
  const count = (s: IdentityTab) => items.filter((r) => r.status === s).length;
  const plus = (s: IdentityTab) => (load.kind === "loaded" && load.more[s] ? "+" : "");
  const rows = useMemo(() => (tab === "all" ? items : items.filter((r) => r.status === tab)), [items, tab]);
  const loaded = load.kind === "loaded";

  return (
    <>
      <section aria-label="Identity checks at a glance" className="mb-8 grid gap-6 lg:grid-cols-[648fr_360fr]">
        <div className="lw-rise flex min-h-[176px] flex-col rounded-2xl bg-[#fff4d9] px-6 py-6">
          <div className="flex items-center gap-3">
            <Icon name="security-user" className="text-foreground" />
            <p className="text-base font-semibold text-foreground">Automatic identity verification</p>
          </div>
          {loaded ? (
            <p className="mt-4 text-[32px] font-bold leading-tight text-[#956400]">
              {count("pending")}
              {plus("pending")} {count("pending") === 1 ? "check" : "checks"} processing
            </p>
          ) : (
            <Skeleton className="mt-4 h-10 w-72" />
          )}
          <p className="mt-auto pt-4 text-sm text-foreground">Identity checks run automatically. Staff can view outcomes.</p>
        </div>
        <div className="rounded-2xl bg-card px-6 py-6">
          <h2 className="text-base font-semibold text-foreground">Verification outcomes</h2>
          <dl className="mt-4 grid gap-4">
            <div className="flex items-center justify-between">
              <dt className="text-sm text-foreground">Verified</dt>
              <dd className="text-2xl font-bold text-[#16834a] tabular-nums">{loaded ? `${count("verified")}${plus("verified")}` : "…"}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-sm text-foreground">Failed / incomplete</dt>
              <dd className="text-2xl font-bold text-[#c62828] tabular-nums">{loaded ? `${count("rejected")}${plus("rejected")}` : "…"}</dd>
            </div>
          </dl>
        </div>
      </section>
      <DataTable
        title={loaded ? `${rows.length} verification ${rows.length === 1 ? "record" : "records"}` : "Verification records"}
        caption="Identity verification records"
        subheader={
          <ChipTabs
            label="Verification lists"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All records" },
              { value: "pending", label: "Processing" },
              { value: "verified", label: "Verified" },
              { value: "rejected", label: "Not completed" },
            ]}
          />
        }
        columns={COLUMNS}
        data={rows}
        getRowId={(r) => r.account_id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchAll()}
        rowHref={(r) => idCheckHref(r.account_id)}
        details={false}
        rowLabel={(r) => r.full_name ?? r.account_id}
        search={{ placeholder: "Search name or customer ID...", label: "Search verification records" }}
        dates={{ get: (r) => r.submitted_at }}
        filters={[{ id: "status", label: "Status", options: ["Processing", "Verified", "Not completed"].map((v) => ({ value: v, label: v })) }]}
        paging={{ mode: "client", pageSize: 10 }}
        empty={{ icon: IdCard, title: "No verification records", description: "Identity checks appear here as customers submit their ID." }}
      />
    </>
  );
}
