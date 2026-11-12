"use client";

import type { IdentityReview } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { IdCard, Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, PersonCell } from "@/components/app/DataTable";
import { ErrorState } from "@/components/app/ErrorState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { listIdentityReviews, type ApiFailure } from "@/lib/client-api";
import { formatDay, waitingLabel } from "@/lib/format";
import { reasonLabel } from "@/lib/identity";
import type { IdentityTab } from "@/lib/views";

const TABS: { id: IdentityTab; label: string; empty: string }[] = [
  { id: "pending", label: "To check", empty: "No IDs are waiting. Submitted IDs appear here, oldest first." },
  { id: "verified", label: "Verified", empty: "No identities have been verified yet." },
  { id: "rejected", label: "Rejected", empty: "No identities have been rejected." },
];

/** An ID check has been waiting too long after a day (the backend sets no deadline for IDs). */
const LATE_MS = 24 * 3_600_000;

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: IdentityReview[]; next: string | null };

export const idCheckHref = (accountId: string) => `/requests/id-checks/${encodeURIComponent(accountId)}`;

/** ID checks on the Requests page (ADR 0006): national ID submissions, oldest first (the backend's order). */
export function IdentityList({ status }: { status: IdentityTab }) {
  const def = TABS.find((t) => t.id === status) ?? TABS[0]!;
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [now, setNow] = useState(() => new Date());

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

  const columns = useMemo<ColumnDef<IdentityReview, unknown>[]>(
    () => [
      {
        id: "borrower",
        header: "Borrower",
        accessorFn: (r) => `${r.full_name ?? ""} ${r.email ?? ""} ${r.nin ?? ""}`,
        cell: ({ row: { original: r } }) => <PersonCell name={r.full_name ?? r.account_id} detail={r.email ?? r.mobile_money_number ?? undefined} href={idCheckHref(r.account_id)} />,
      },
      {
        id: "nin",
        header: "NIN",
        accessorFn: (r) => r.nin ?? "",
        meta: { className: "hidden md:table-cell" },
        cell: ({ getValue }) => <span className="font-mono text-xs">{String(getValue()) || "—"}</span>,
      },
      {
        id: "submitted",
        header: "Sent in",
        accessorFn: (r) => r.submitted_at ?? "",
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row: { original: r } }) => (r.submitted_at ? <time dateTime={r.submitted_at}>{formatDay(r.submitted_at)}</time> : "—"),
      },
      def.id === "pending"
        ? {
            id: "waiting",
            header: "Waiting",
            accessorFn: (r) => r.submitted_at ?? "",
            cell: ({ row: { original: r } }) => {
              const late = r.submitted_at !== null && now.getTime() - new Date(r.submitted_at).getTime() > LATE_MS;
              const label = waitingLabel(r.submitted_at, now);
              return <StatusBadge tone={late ? "danger" : "neutral"} label={late ? `Waiting too long · ${label}` : label} />;
            },
          }
        : {
            id: "outcome",
            header: "Reason",
            accessorFn: (r) => reasonLabel(r.reason_code),
            meta: { className: "hidden md:table-cell" },
          },
      {
        id: "status",
        header: "Status",
        accessorFn: (r) => r.status,
        cell: ({ row: { original: r } }) => <StatusBadge kind="identity" status={r.status} />,
      },
    ],
    [def.id, now],
  );

  return (
    <div className="grid gap-4">
      <nav aria-label="ID check status" className="-mx-1 overflow-x-auto px-1 pb-1">
        <ul className="flex min-w-max gap-2">
          {TABS.map((t) => {
            const active = t.id === def.id;
            return (
              <li key={t.id}>
                <Button asChild size="sm" variant={active ? "default" : "outline"} className={active ? "rounded-full" : "rounded-full bg-card"}>
                  <Link href={`/requests?tab=id-checks${t.id === "pending" ? "" : `&status=${t.id}`}`} aria-current={active ? "page" : undefined} scroll={false}>
                    {t.label}
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
      </nav>

      <DataTable
        caption={`ID checks: ${def.label.toLowerCase()}`}
        columns={columns}
        data={load.kind === "loaded" ? load.items : []}
        getRowId={(r) => r.account_id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchFirst()}
        rowHref={(r) => idCheckHref(r.account_id)}
        search={{ placeholder: "Name, email or NIN", label: "Search loaded ID checks" }}
        empty={{ icon: IdCard, title: `${def.label}: nothing here`, description: def.empty }}
      />

      {load.kind === "loaded" && (load.next || more.error) ? (
        <div className="grid justify-items-start gap-3 sm:flex sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">{load.items.length} loaded. Search works on the loaded ID checks.</p>
          {more.error ? <ErrorState error={more.error} onRetry={() => void loadMore()} title="Couldn't load more" /> : null}
          {load.next ? (
            <Button variant="outline" className="bg-card" onClick={() => void loadMore()} disabled={more.busy}>
              {more.busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              Load more
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
