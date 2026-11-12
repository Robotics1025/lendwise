"use client";

import type { CustomerSummary } from "@lendwise/api-types";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDay } from "@/lib/format";
import { listCustomers } from "@/lib/servicing-api";

import { IdentityStatusChip } from "../Chips";
import { Icon } from "../Icon";
import { ListFooter, SearchBox } from "../ListParts";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";

const PAGE = 20;
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: CustomerSummary[]; next: string | null };

function initials(name: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ""}${parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : ""}`.toUpperCase() || "?";
}

/** Borrower accounts, newest first, searchable by name, email, phone or the end of the NIN. */
export function CustomerList({ initialQuery = "" }: { initialQuery?: string }) {
  // The top-bar search opens /customers?query=…; the page keys this list by that query.
  const [query, setQuery] = useState(initialQuery.slice(0, 100));
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listCustomers({ query, limit: PAGE });
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, [query]);

  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listCustomers({ query, cursor: load.next, limit: PAGE });
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <h1 className="page-title">Customers</h1>
          <p className="page-lead text-sm">Borrower accounts, newest first. NINs show only their last four characters.</p>
        </div>
        <div className="flex w-full xl:w-auto xl:min-w-[26rem]">
          <SearchBox label="Find a customer" placeholder="Name, email, phone or last 4 of NIN" onSearch={(v) => setQuery(v.slice(0, 100))} />
        </div>
      </div>

      {query ? (
        <p className="flex items-center gap-2 text-sm text-text-muted" role="status">
          <Icon name="search" size={16} />
          Results for “{query}”
        </p>
      ) : null}

      {load.kind === "loading" ? <LoadingState label="Loading customers…" /> : null}
      {load.kind === "error" ? (
        <ErrorState
          error={load.error}
          onRetry={() => void fetchFirst()}
          title={load.error.status === 422 ? "That search wasn't accepted" : "Couldn't load customers"}
        />
      ) : null}
      {load.kind === "loaded" && load.items.length === 0 ? (
        <EmptyState icon="user" title={query ? "No customer matches" : "No customers yet"}>
          {query ? "Phone searches need at least 3 digits; NIN searches need the last 4 characters including a digit." : "Borrowers appear here when they create an account."}
        </EmptyState>
      ) : null}

      {load.kind === "loaded" && load.items.length > 0 ? (
        <div className="md:overflow-hidden md:rounded-[6px] md:border md:border-line md:bg-surface">
          <div className="md:overflow-x-auto">
            <table className="rtable w-full border-collapse text-sm">
              <caption className="sr-only">Customers</caption>
              <thead>
                <tr>
                  <th scope="col" className="th">Customer</th>
                  <th scope="col" className="th">Phone</th>
                  <th scope="col" className="th">Identity</th>
                  <th scope="col" className="th">Joined</th>
                </tr>
              </thead>
              <tbody>
                {load.items.map((c, i) => (
                  <tr key={c.id} className="transition-colors motion-safe:animate-[lw-fade_.25s_ease-out_both] md:hover:bg-surface-raised" style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}>
                    <td className="td" data-label="Customer">
                      <Link href={`/customers/${encodeURIComponent(c.id)}`} className="group inline-flex min-h-11 items-center gap-3 text-text">
                        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-navy text-xs font-bold text-white ring-2 ring-brand-mint/60">
                          {initials(c.full_name)}
                        </span>
                        <span className="font-semibold group-hover:underline">{c.full_name ?? "Name not given yet"}</span>
                      </Link>
                    </td>
                    <td className="td font-mono text-xs" data-label="Phone">
                      {c.phone ?? "—"}
                    </td>
                    <td className="td" data-label="Identity">
                      <IdentityStatusChip status={c.identity_status} />
                    </td>
                    <td className="td" data-label="Joined">
                      {formatDay(c.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ListFooter shown={load.items.length} loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
        </div>
      ) : null}
    </div>
  );
}
