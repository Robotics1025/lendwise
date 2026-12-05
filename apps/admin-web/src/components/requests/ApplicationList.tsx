"use client";

import type { ApplicationView } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { Inbox } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, PersonCell } from "@/components/app/DataTable";
import { LoadMore } from "@/components/lists/LoadMore";
import { StatusPill, plainMoney } from "@/components/lw/kit";
import { listApplications, type ApiFailure, type ApplicationQuery } from "@/lib/client-api";
import { applicationDisplayStatus } from "@/lib/display-status";
import { canReadCustomers, canReadLoans, type LoanView } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";
import { isOpen } from "@/lib/sla";
import type { QueueView } from "@/lib/views";

import { useBorrowerNames } from "../BorrowerName";
import { useMe } from "../shell/MeContext";
import { isWaitingTooLong } from "./parts";

const OPEN = "submitted,in_review";
const ALL = "submitted,in_review,approved,rejected,offer_accepted,offer_expired";

/** Older links still work: ?view=late narrows to applications past their deadline. */
const QUERIES: Record<QueueView, ApplicationQuery> = { open: { status: ALL }, late: { status: OPEN }, due: { status: OPEN }, decided: { status: "approved,rejected,offer_accepted,offer_expired" } };

const PAGE = 25;
const STATUS_OPTIONS = ["Pending review", "Offer sent", "Accepted", "Disbursing", "Disbursed", "Disbursement failed", "Rejected", "Offer expired"].map((s) => ({ value: s, label: s }));

type Row = ApplicationView & { borrowerName: string | null; display: ReturnType<typeof applicationDisplayStatus> };

const dateApplied = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", day: "numeric", month: "short", year: "numeric" });

export const applicationHref = (id: string) => `/requests/applications/${encodeURIComponent(id)}`;

const COLUMNS: ColumnDef<Row, unknown>[] = [
  {
    id: "applicant",
    header: "Applicant",
    accessorFn: (a) => `${a.borrowerName ?? ""} ${a.id}`,
    cell: ({ row: { original: a } }) => <PersonCell name={a.borrowerName || a.id} detail={a.borrowerName ? a.id : undefined} href={applicationHref(a.id)} />,
  },
  {
    id: "amount",
    header: "Amount (UGX)",
    accessorFn: (a) => Number(a.amount),
    cell: ({ row: { original: a } }) => (
      <span className="text-sm tabular-nums text-foreground" data-money>
        {plainMoney(a.amount)}
      </span>
    ),
  },
  {
    id: "date",
    header: "Date applied",
    accessorFn: (a) => a.submitted_at,
    meta: { className: "hidden md:table-cell" },
    cell: ({ row: { original: a } }) => <span className="whitespace-nowrap text-sm text-foreground">{dateApplied.format(new Date(a.submitted_at))}</span>,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (a) => a.display.label,
    filterFn: (row, id, value) => !value || row.getValue(id) === value,
    cell: ({ row: { original: a } }) => <StatusPill status={a.display} />,
  },
];

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: ApplicationView[]; next: string | null };

/**
 * Figma "Loan applications" table: the count, search, All dates and Filters, then Applicant,
 * Amount (UGX), Date applied, Status and a ⋯ menu per row. Statuses combine the application
 * with its loan and payout ("Disbursed").
 */
export function ApplicationList({ view }: { view: QueueView }) {
  const me = useMe();
  const query = QUERIES[view] ?? QUERIES.open;
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [now] = useState(() => new Date());
  const [loans, setLoans] = useState<Map<string, LoanView>>(new Map());
  const readsLoans = canReadLoans(me.roles);

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listApplications({ ...query, limit: PAGE });
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, [query]);
  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);
  useEffect(() => {
    if (!readsLoans) return;
    let live = true;
    void listLoans({ limit: 200 }).then((r) => {
      if (live && r.ok && Array.isArray(r.data)) setLoans(new Map(r.data.map((l) => [l.id, l])));
    });
    return () => {
      live = false;
    };
  }, [readsLoans]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listApplications({ ...query, cursor: load.next, limit: PAGE });
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  const kept = useMemo(() => {
    if (load.kind !== "loaded") return [];
    if (view === "late") return load.items.filter((a) => isOpen(a.status) && isWaitingTooLong(a.sla_due_at, now));
    return load.items;
  }, [load, view, now]);
  const names = useBorrowerNames(
    kept.map((a) => a.borrower_id),
    canReadCustomers(me.roles),
  );
  const rows = useMemo<Row[]>(() => kept.map((a) => ({ ...a, borrowerName: names[a.borrower_id] ?? null, display: applicationDisplayStatus(a.status, loans.get(a.id)) })), [kept, names, loans]);
  const n = rows.length;

  return (
    <DataTable
      title={load.kind === "loaded" ? `${load.next ? `${n}+` : n} ${n === 1 ? "application" : "applications"}` : "Applications"}
      caption="Loan applications"
      columns={COLUMNS}
      data={rows}
      getRowId={(a) => a.id}
      loading={load.kind === "loading"}
      error={load.kind === "error" ? load.error : null}
      onRetry={() => void fetchFirst()}
      rowHref={(a) => applicationHref(a.id)}
      rowLabel={(a) => a.borrowerName || a.id}
      search={{ placeholder: "Search name or application ID...", label: "Search loaded applications" }}
      dates={{ get: (a) => a.submitted_at }}
      filters={[{ id: "status", label: "Status", options: STATUS_OPTIONS }]}
      empty={{ icon: Inbox, title: "No applications yet", description: "New loan applications appear here as customers apply." }}
      footer={
        load.kind === "loaded" && (load.next || more.error) ? (
          <LoadMore noun="applications" loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
        ) : undefined
      }
    />
  );
}

export { productName } from "@/lib/loans";
