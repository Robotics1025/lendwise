"use client";

import type { ApplicationView } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { Clock, Inbox } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AmountCell, DataTable, DateCell, PersonCell, statusColumn, statusOptions } from "@/components/app/DataTable";
import { StatusBadge } from "@/components/app/StatusBadge";
import { ViewLinks } from "@/components/app/ViewLinks";
import { LoadMore } from "@/components/lists/LoadMore";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { listApplications, type ApiFailure, type ApplicationQuery } from "@/lib/client-api";
import { formatDay, formatTerm, money } from "@/lib/format";
import { canReadCustomers } from "@/lib/servicing";
import { isDueToday, isOpen } from "@/lib/sla";
import type { QueueView } from "@/lib/views";

import { useBorrowerNames } from "../BorrowerName";
import { useMe } from "../shell/MeContext";
import { isWaitingTooLong, WaitBadge } from "./parts";

interface ViewDef {
  id: QueueView;
  label: string;
  query: ApplicationQuery;
  empty: string;
  /** Narrows the loaded rows on top of the server query. */
  keep?: (a: ApplicationView, now: Date) => boolean;
}

const OPEN = "submitted,in_review";

export const APPLICATION_VIEWS: ViewDef[] = [
  { id: "open", label: "All open", query: { status: OPEN }, empty: "No applications are waiting. New ones appear here as borrowers apply." },
  { id: "late", label: "Waiting too long", query: { status: OPEN }, empty: "Nothing is past its deadline.", keep: (a, now) => isWaitingTooLong(a.sla_due_at, now) },
  { id: "due", label: "Due today", query: { status: OPEN }, empty: "Nothing is due today (Kampala time).", keep: (a, now) => isDueToday(a.sla_due_at, now) },
  { id: "decided", label: "Decided", query: { status: "approved,rejected,offer_accepted,offer_expired" }, empty: "No decisions yet." },
];

const PAGE = 25;

type Row = ApplicationView & { borrowerName: string | null };

function applicationColumns({ now }: { now: Date }): ColumnDef<Row, unknown>[] {
  return [
    {
      id: "applicant",
      header: "Applicant",
      // Search matches the name, the application number and the level.
      accessorFn: (a) => `${a.borrowerName ?? ""} ${a.id} ${productName(a.product_id)}`,
      cell: ({ row: { original: a } }) => (
        <PersonCell name={a.borrowerName || a.id} detail={a.borrowerName ? `${a.id} · ${productName(a.product_id)}` : productName(a.product_id)} href={applicationHref(a.id)} />
      ),
    },
    {
      id: "amount",
      header: "Amount",
      accessorFn: (a) => Number(a.amount),
      meta: { className: "text-right" },
      cell: ({ row: { original: a } }) => (
        <span className="grid justify-items-end gap-1">
          <AmountCell amount={money(a.amount)} detail={formatTerm(a.term, a.term_unit)} />
          {/* Phones have no status column: the status rides under the amount. */}
          <span className="sm:hidden">
            <StatusBadge variant="dot" kind="application" status={a.status} />
          </span>
        </span>
      ),
    },
    {
      id: "submitted",
      header: "Sent in",
      accessorFn: (a) => a.submitted_at,
      meta: { className: "hidden md:table-cell" },
      cell: ({ row: { original: a } }) => <DateCell iso={a.submitted_at} text={formatDay(a.submitted_at)} detail={isOpen(a.status) ? <WaitBadge dueAt={a.sla_due_at} now={now} /> : null} />,
    },
    { ...statusColumn<Row>({ id: "status", header: "Status", kind: "application", get: (a) => a.status }), meta: { className: "hidden sm:table-cell" } },
  ];
}

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: ApplicationView[]; next: string | null };

/** The level whose price a loan uses ("level-3" → "Level 3", ADR 0032); older loans say "Loan". */
export function productName(id: string): string {
  const level = /^level-(\d+)$/.exec(id);
  return level ? `Level ${level[1]}` : "Loan";
}

export const applicationHref = (id: string) => `/requests/applications/${encodeURIComponent(id)}`;

/**
 * Loan applications on the Requests page: saved views (each a backend query, some narrowed in the
 * browser), a searchable, filterable table with the borrower's name, the amount on the right and
 * how long each open one has left. No decisions here: they happen on the application's page.
 */
export function ApplicationList({ view }: { view: QueueView }) {
  const me = useMe();
  const views = APPLICATION_VIEWS;
  const def = views.find((v) => v.id === view) ?? views[0]!;
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [now, setNow] = useState(() => new Date());

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listApplications({ ...def.query, limit: PAGE });
    setNow(new Date());
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, [def]);

  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listApplications({ ...def.query, cursor: load.next, limit: PAGE });
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  const kept = useMemo(() => (load.kind === "loaded" ? load.items.filter((a) => !def.keep || def.keep(a, now)) : []), [load, def, now]);
  const names = useBorrowerNames(
    kept.map((a) => a.borrower_id),
    canReadCustomers(me.roles),
  );
  // Names ride on the rows (so search finds them once they arrive); the columns stay the same
  // object, so cells are not remounted and focus stays put while names change.
  const rows = useMemo<Row[]>(() => kept.map((a) => ({ ...a, borrowerName: names[a.borrower_id] ?? null })), [kept, names]);
  const late = def.id === "open" ? rows.filter((a) => isOpen(a.status) && isWaitingTooLong(a.sla_due_at, now)).length : 0;
  const columns = useMemo(() => applicationColumns({ now }), [now]);

  const lateAlert =
    late > 0 ? (
      <Alert className="mt-4 border-status-danger/30 bg-status-danger-bg">
        <Clock aria-hidden="true" className="text-status-danger" />
        <AlertTitle className="text-status-danger">{late === 1 ? "1 application is waiting too long" : `${late} applications are waiting too long`}</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-foreground">
          <span>Borrowers expect an answer by the deadline. Start with these.</span>
          <Button asChild size="sm" variant="outline" className="bg-card">
            <Link href="/requests?view=late">Show them</Link>
          </Button>
        </AlertDescription>
      </Alert>
    ) : null;

  return (
    <>
      <DataTable
        title={def.label}
        count={load.kind === "loaded" ? (load.next ? `${rows.length}+` : rows.length) : undefined}
        caption={`${def.label} applications`}
        columns={columns}
        data={rows}
        getRowId={(a) => a.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchFirst()}
        rowHref={(a) => applicationHref(a.id)}
        rowLabel={(a) => a.borrowerName || a.id}
        subheader={
          <>
            <ViewLinks
              label="Application views"
              items={views.map((v) => ({
                key: v.id,
                href: v.id === "open" ? "/requests" : `/requests?view=${v.id}`,
                active: v.id === def.id,
                label: (
                  <>
                    {v.id === "late" ? <Clock aria-hidden="true" className="size-3.5" /> : null}
                    {v.label}
                  </>
                ),
              }))}
            />
            {lateAlert}
          </>
        }
        search={{ placeholder: "Name, number or level", label: "Search loaded applications" }}
        filters={[{ id: "status", label: "Status", options: statusOptions("application") }]}
        empty={{ icon: Inbox, title: `${def.label}: nothing here`, description: def.empty }}
        footer={
          load.kind === "loaded" && (load.next || more.error) ? (
            <LoadMore noun="applications" loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
          ) : undefined
        }
      />
    </>
  );
}
