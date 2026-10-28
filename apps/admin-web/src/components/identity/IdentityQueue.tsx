"use client";

import type { IdentityReview } from "@lendwise/api-types";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, waitingLabel } from "@/lib/format";
import { reasonLabel } from "@/lib/identity";
import type { IdentityTab } from "@/lib/views";

import { IdentityStatusChip } from "../Chips";
import { DateRangeFilter, ListFooter, ListHeader, SearchBox, inRange, type DateRange } from "../ListParts";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";

const IDENTITY_TABS: { id: IdentityTab; label: string; empty: string }[] = [
  { id: "pending", label: "Pending", empty: "No ID checks are waiting. Submitted IDs appear here, oldest first." },
  { id: "verified", label: "Verified", empty: "No identities have been verified yet." },
  { id: "rejected", label: "Rejected", empty: "No identities have been rejected." },
];

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: IdentityReview[]; next: string | null };

/** Officer queue for ADR 0006 identity reviews, oldest submission first (the backend's order). */
export function IdentityQueue({ tab }: { tab: IdentityTab }) {
  const def = IDENTITY_TABS.find((t) => t.id === tab) ?? IDENTITY_TABS[0];
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [now, setNow] = useState(() => new Date());
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<DateRange>({ from: "", to: "" });
  const rows = useMemo(() => {
    if (load.kind !== "loaded") return [];
    const q = query.toLowerCase();
    return load.items.filter((r) => `${r.full_name ?? ""} ${r.nin ?? ""} ${r.email ?? ""}`.toLowerCase().includes(q) && inRange(r.submitted_at, range));
  }, [load, query, range]);

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listIdentityReviews(def.id);
    setNow(new Date());
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, [def.id]);

  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listIdentityReviews(def.id, load.next);
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  return (
    <div className="space-y-4">
      <ListHeader title={`${def.label} ID checks`} lead="National ID submissions, oldest first.">
        <SearchBox label="Find by name or NIN" placeholder="Name or NIN" onSearch={setQuery} />
        <DateRangeFilter value={range} onChange={setRange} />
      </ListHeader>
      <nav aria-label="ID check status" className="-mx-1 overflow-x-auto pb-1">
        <ul className="flex min-w-max gap-2 px-1">
          {IDENTITY_TABS.map((t) => (
            <li key={t.id}>
              <Link
                href={`/id-checks?status=${t.id}`}
                aria-current={t.id === def.id ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-[6px] px-4 text-sm font-semibold ${
                  t.id === def.id ? "bg-brand-mint text-brand-navy" : "bg-surface text-text ring-1 ring-line hover:bg-surface-raised"
                }`}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {load.kind === "loading" ? <LoadingState label="Loading ID checks…" /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load ID checks" /> : null}
      {load.kind === "loaded" && rows.length === 0 ? (
        <EmptyState icon="id-card" title={`${def.label}: nothing here`}>
          {load.items.length > 0 ? "No loaded ID check matches the search or dates." : def.empty}
        </EmptyState>
      ) : null}
      {load.kind === "loaded" && rows.length > 0 ? (
        <div className="md:overflow-x-auto md:rounded-[6px] md:border md:border-line md:bg-surface">
          <table className="rtable w-full border-collapse text-sm">
            <caption className="sr-only">{def.label} ID checks</caption>
            <thead>
              <tr>
                <th scope="col" className="th">Borrower</th>
                <th scope="col" className="th">NIN</th>
                <th scope="col" className="th">Submitted</th>
                <th scope="col" className="th">{def.id === "pending" ? "Waiting" : "Outcome"}</th>
                <th scope="col" className="th">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.account_id} className="md:hover:bg-surface-raised">
                  <td className="td" data-label="Borrower">
                    <span className="text-right md:text-left">
                      <Link href={`/id-checks/${encodeURIComponent(r.account_id)}`} className="link font-semibold">
                        {r.full_name ?? r.account_id}
                      </Link>
                      <span className="block break-all text-xs text-text-muted">{r.email ?? r.account_id}</span>
                    </span>
                  </td>
                  <td className="td font-mono" data-label="NIN">
                    {r.nin ?? "—"}
                  </td>
                  <td className="td" data-label="Submitted">
                    {r.submitted_at ? <time dateTime={r.submitted_at}>{formatDateTime(r.submitted_at)}</time> : "—"}
                  </td>
                  <td className="td" data-label={def.id === "pending" ? "Waiting" : "Outcome"}>
                    {def.id === "pending" ? waitingLabel(r.submitted_at, now) : reasonLabel(r.reason_code)}
                  </td>
                  <td className="td" data-label="Status">
                    <IdentityStatusChip status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ListFooter shown={rows.length} loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
        </div>
      ) : null}
    </div>
  );
}
