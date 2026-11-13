"use client";

import type { IdentityReview } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { IdCard } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, DateCell, PersonCell } from "@/components/app/DataTable";
import { StatusBadge } from "@/components/app/StatusBadge";
import { ViewLinks } from "@/components/app/ViewLinks";
import { LoadMore } from "@/components/lists/LoadMore";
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
        cell: ({ getValue }) => <span className="font-mono text-xs text-muted-foreground">{String(getValue()) || "—"}</span>,
      },
      {
        id: "submitted",
        header: "Sent in",
        accessorFn: (r) => r.submitted_at ?? "",
        meta: { className: "hidden sm:table-cell" },
        cell: ({ row: { original: r } }) => (r.submitted_at ? <DateCell iso={r.submitted_at} text={formatDay(r.submitted_at)} /> : <span className="text-muted-foreground">—</span>),
      },
      def.id === "pending"
        ? {
            id: "waiting",
            header: "Waiting",
            accessorFn: (r) => r.submitted_at ?? "",
            cell: ({ row: { original: r } }) => {
              const late = r.submitted_at !== null && now.getTime() - new Date(r.submitted_at).getTime() > LATE_MS;
              const label = waitingLabel(r.submitted_at, now);
              return <StatusBadge variant="dot" tone={late ? "danger" : "neutral"} label={late ? `Waiting too long · ${label}` : label} />;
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
        cell: ({ row: { original: r } }) => <StatusBadge variant="dot" kind="identity" status={r.status} />,
      },
    ],
    [def.id, now],
  );

  return (
    <DataTable
      title={`ID checks: ${def.label.toLowerCase()}`}
      count={load.kind === "loaded" ? (load.next ? `${load.items.length}+` : load.items.length) : undefined}
      caption={`ID checks: ${def.label.toLowerCase()}`}
      columns={columns}
      data={load.kind === "loaded" ? load.items : []}
      getRowId={(r) => r.account_id}
      loading={load.kind === "loading"}
      error={load.kind === "error" ? load.error : null}
      onRetry={() => void fetchFirst()}
      rowHref={(r) => idCheckHref(r.account_id)}
      rowLabel={(r) => r.full_name ?? r.account_id}
      subheader={
        <ViewLinks
          label="ID check status"
          items={TABS.map((t) => ({ key: t.id, href: `/requests?tab=id-checks${t.id === "pending" ? "" : `&status=${t.id}`}`, active: t.id === def.id, label: t.label }))}
        />
      }
      search={{ placeholder: "Name, email or NIN", label: "Search loaded ID checks" }}
      empty={{ icon: IdCard, title: `${def.label}: nothing here`, description: def.empty }}
      footer={
        load.kind === "loaded" && (load.next || more.error) ? (
          <LoadMore noun="ID checks" loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
        ) : undefined
      }
    />
  );
}
