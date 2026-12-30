"use client";

import type { CustomerSummary } from "@lendwise/api-types";
import { useEffect, useMemo, useState } from "react";

import { DataTable, type Column } from "@/components/ui/DataTable";
import { Icon } from "@/components/ui/Icon";
import { LevelPill, PageHeading, Person, StatusPill, Tabs } from "@/components/ui/kit";
import { fullMoney, phoneText } from "@/lib/money";
import { identityPill } from "@/lib/status";

import { CustomerDrawer } from "./CustomerDrawer";
import { customerRef, useAllCustomers, useBorrowerLimit } from "./data";

function LevelCell({ id }: { id: string }) {
  const l = useBorrowerLimit(id);
  return l === undefined ? <span className="text-ink-2">…</span> : l && typeof l.level === "number" ? <LevelPill level={l.level} /> : <span className="text-ink-2">—</span>;
}
function LimitCell({ id }: { id: string }) {
  const l = useBorrowerLimit(id);
  return <span className="whitespace-nowrap tabular-nums">{l === undefined ? "…" : l?.limit ? fullMoney(l.limit, l.currency) : "—"}</span>;
}

type Tab = "all" | "verified" | "pending" | "unverified";
const tabOf = (c: CustomerSummary): Tab => (c.identity_status === "verified" ? "verified" : c.identity_status === "pending" || c.identity_status === "in_progress" ? "pending" : "unverified");

/** Figma "LendWise / All customers". */
export function AllCustomers({ query = "" }: { query?: string }) {
  const { load, fetchAll } = useAllCustomers();
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState(query);
  useEffect(() => {
    setSearch(query);
  }, [query]);
  const [open, setOpen] = useState<CustomerSummary | null>(null);
  const items = useMemo(() => (load.kind === "loaded" ? load.items : []), [load]);
  const counts = useMemo(
    () => ({
      verified: items.filter((c) => tabOf(c) === "verified").length,
      pending: items.filter((c) => tabOf(c) === "pending").length,
      unverified: items.filter((c) => tabOf(c) === "unverified").length,
    }),
    [items],
  );
  const total = items.length;
  const loaded = load.kind === "loaded";
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);

  const columns: Column<CustomerSummary>[] = [
    { id: "customer", header: "Customer", sort: (c) => (c.full_name ?? "").toLowerCase(), cell: (c) => <Person name={c.full_name ?? "Name not given yet"} detail={customerRef(c.id)} /> },
    { id: "phone", header: "Phone number", sort: (c) => c.phone ?? "", className: "whitespace-nowrap", cell: (c) => phoneText(c.phone) },
    { id: "level", header: "Level", cell: (c) => <LevelCell id={c.id} /> },
    { id: "limit", header: "Borrowing limit", cell: (c) => <LimitCell id={c.id} /> },
    { id: "identity", header: "Identity status", sort: (c) => c.identity_status, cell: (c) => <StatusPill status={identityPill(c.identity_status)} /> },
  ];

  return (
    <>
      <PageHeading title="All customers" description="Manage borrower profiles, borrowing levels and identity status." />
      <section aria-label="Customers at a glance" className="mb-8 grid gap-6 xl:grid-cols-[328fr_680fr]">
        <div className="lw-rise flex min-h-[176px] flex-col gap-4 rounded-3xl bg-brand p-6 text-white">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-[#e0deff]">Total customers</p>
            <Icon name="customers" />
          </div>
          <p className="text-[36px] font-semibold leading-none">{loaded ? `${total.toLocaleString("en-US")}${load.capped ? "+" : ""}` : "…"}</p>
          <p className="text-xs text-[#e0deff]">Registered borrowers</p>
        </div>
        <div className="flex min-h-[176px] flex-col gap-3 rounded-3xl bg-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Identity verification</h2>
            <span className="text-xs text-ink-2">{loaded ? `${total.toLocaleString("en-US")} customers` : ""}</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-[#e7e5ed]" role="img" aria-label={`Verified ${counts.verified}, pending ${counts.pending}, not verified ${counts.unverified}`}>
            <span className="h-full bg-green transition-[width] duration-700" style={{ width: `${pct(counts.verified)}%` }} />
            <span className="h-full bg-[#e9b949] transition-[width] duration-700" style={{ width: `${pct(counts.pending)}%` }} />
          </div>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(
              [
                ["Verified", counts.verified],
                ["Pending", counts.pending],
                ["Not verified", counts.unverified],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="grid gap-1.5">
                <dt className="text-xs text-ink-2">{k}</dt>
                <dd className="text-2xl font-semibold text-ink">{loaded ? v.toLocaleString("en-US") : "…"}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <DataTable<CustomerSummary>
        label="Customers"
        noun={["customer", "customers"]}
        columns={columns}
        rows={tab === "all" ? items : items.filter((c) => tabOf(c) === tab)}
        rowKey={(c) => c.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchAll()}
        onRowClick={setOpen}
        tabs={
          <Tabs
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
        }
        search={{ placeholder: "Search name or phone number...", value: search, onChange: setSearch, text: (c) => `${c.full_name ?? ""} ${c.phone ?? ""} ${phoneText(c.phone)} ${customerRef(c.id)}` }}
        dates={{ title: "Registration date", get: (c) => c.created_at }}
        filter={{
          title: "Identity status",
          description: "Find the customers you're looking for.",
          get: (c) => identityPill(c.identity_status).label,
          options: [
            { value: "Verified", label: "Verified", icon: "verify" },
            { value: "Pending", label: "Pending", icon: "clock" },
            { value: "Not verified", label: "Not verified", icon: "close-circle" },
          ],
        }}
        empty={{ icon: "customers", title: "No customers yet", description: "Registered customers will appear here." }}
      />
      {open ? <CustomerDrawer id={open.id} name={open.full_name ?? "Customer"} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
