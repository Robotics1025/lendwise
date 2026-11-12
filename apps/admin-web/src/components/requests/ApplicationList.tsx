"use client";

import type { ApplicationView } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { Clock, Inbox, Loader2, UserPlus } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { DataTable, PersonCell, statusColumn, statusOptions } from "@/components/app/DataTable";
import { ErrorState } from "@/components/app/ErrorState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { listApplications, type ApiFailure, type ApplicationQuery } from "@/lib/client-api";
import { formatDay, formatTerm, money } from "@/lib/format";
import { can } from "@/lib/roles";
import { canReadCustomers } from "@/lib/servicing";
import { isDueToday, isOpen } from "@/lib/sla";
import type { QueueView } from "@/lib/views";

import { useBorrowerNames } from "../BorrowerName";
import { useMe } from "../shell/MeContext";
import { AssignDialog } from "./AssignDialog";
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
  { id: "mine", label: "My queue", query: { assignee: "me" }, empty: "Nothing is assigned to you. Take work from Unassigned." },
  { id: "unassigned", label: "Unassigned", query: { status: "submitted" }, empty: "Every new application has an owner." },
  { id: "due", label: "Due today", query: { status: OPEN }, empty: "Nothing is due today (Kampala time).", keep: (a, now) => isDueToday(a.sla_due_at, now) },
  { id: "decided", label: "Decided", query: { status: "approved,rejected,offer_accepted,offer_expired" }, empty: "No decisions yet." },
];

const PAGE = 25;

type Row = ApplicationView & { borrowerName: string | null };

interface Selection {
  selected: ReadonlySet<string>;
  allSelected: boolean;
  none: boolean;
  toggle: (id: string) => void;
  toggleAll: () => void;
}
const SelectionContext = createContext<Selection | null>(null);

function SelectAllBox() {
  const s = useContext(SelectionContext)!;
  return <Checkbox aria-label="Select all open applications" checked={s.allSelected} disabled={s.none} onCheckedChange={s.toggleAll} />;
}

function SelectBox({ id }: { id: string }) {
  const s = useContext(SelectionContext)!;
  return <Checkbox aria-label={`Select ${id}`} checked={s.selected.has(id)} onCheckedChange={() => s.toggle(id)} />;
}

function applicationColumns({ meId, canAssign, now }: { meId: string; canAssign: boolean; now: Date }): ColumnDef<Row, unknown>[] {
  const cols: ColumnDef<Row, unknown>[] = [
    {
      id: "applicant",
      header: "Applicant",
      // Search matches the name, the application number and the product.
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
        <span className="grid justify-items-end">
          <span className="font-semibold tabular-nums text-foreground" data-money>
            {money(a.amount)}
          </span>
          <span className="text-xs text-muted-foreground">{formatTerm(a.term, a.term_unit)}</span>
          {/* Phones have no status column: the pill rides under the amount. */}
          <span className="mt-1 sm:hidden">
            <StatusBadge kind="application" status={a.status} />
          </span>
        </span>
      ),
    },
    {
      id: "submitted",
      header: "Sent in",
      accessorFn: (a) => a.submitted_at,
      meta: { className: "hidden md:table-cell" },
      cell: ({ row: { original: a } }) => (
        <span className="grid justify-items-start gap-1">
          <time dateTime={a.submitted_at} className="text-sm text-foreground">
            {formatDay(a.submitted_at)}
          </time>
          {isOpen(a.status) ? <WaitBadge dueAt={a.sla_due_at} now={now} /> : null}
        </span>
      ),
    },
    { ...statusColumn<Row>({ id: "status", header: "Status", kind: "application", get: (a) => a.status }), meta: { className: "hidden sm:table-cell" } },
    {
      id: "assignee",
      header: "Owner",
      accessorFn: (a) => (a.assignee_id ? (a.assignee_id === meId ? "You" : a.assignee_id) : "Unassigned"),
      meta: { className: "hidden lg:table-cell" },
      cell: ({ row: { original: a } }) =>
        a.assignee_id ? (
          a.assignee_id === meId ? (
            <span className="font-medium text-foreground">You</span>
          ) : (
            <span className="font-mono text-xs">{a.assignee_id}</span>
          )
        ) : (
          <span className="text-muted-foreground">Unassigned</span>
        ),
    },
  ];
  if (!canAssign) return cols;
  return [
    {
      id: "select",
      enableSorting: false,
      meta: { className: "w-10" },
      header: () => <SelectAllBox />,
      cell: ({ row: { original: a } }) => (isOpen(a.status) ? <SelectBox id={a.id} /> : null),
    },
    ...cols,
  ];
}

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: ApplicationView[]; next: string | null };

/** "salary-advance" → "Salary advance". */
export function productName(id: string): string {
  const words = id.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const applicationHref = (id: string) => `/requests/applications/${encodeURIComponent(id)}`;

/**
 * Loan applications on the Requests page: saved views (each a backend query, some narrowed in the
 * browser), a searchable, filterable table with the borrower's name, the amount on the right and
 * how long each open one has left. No decisions here: they happen on the application's page.
 * Officers and credit managers can select open rows and assign them in one go.
 */
export function ApplicationList({ view }: { view: QueueView }) {
  const me = useMe();
  const canAssign = can(me.roles, "decideApplications");
  const views = APPLICATION_VIEWS.filter((v) => v.id !== "mine" || canAssign);
  const def = views.find((v) => v.id === view) ?? views[0]!;
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assigning, setAssigning] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    setSelected(new Set());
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
  // object, so cells are not remounted and focus stays put while names and selection change.
  const rows = useMemo<Row[]>(() => kept.map((a) => ({ ...a, borrowerName: names[a.borrower_id] ?? null })), [kept, names]);
  const late = def.id === "open" ? rows.filter((a) => isOpen(a.status) && isWaitingTooLong(a.sla_due_at, now)).length : 0;
  const selectable = rows.filter((a) => isOpen(a.status));
  const allSelected = selectable.length > 0 && selectable.every((a) => selected.has(a.id));
  const selection: Selection = {
    selected,
    allSelected,
    none: selectable.length === 0,
    toggle: (id) =>
      setSelected((s) => {
        const next = new Set(s);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    toggleAll: () => setSelected(allSelected ? new Set() : new Set(selectable.map((a) => a.id))),
  };
  const columns = useMemo(() => applicationColumns({ meId: me.id, canAssign, now }), [me.id, canAssign, now]);

  function onAssigned(updated: ApplicationView[]) {
    if (load.kind !== "loaded") return;
    const byId = new Map(updated.map((a) => [a.id, a]));
    setLoad({ ...load, items: load.items.map((a) => byId.get(a.id) ?? a) });
    setSelected(new Set());
  }

  return (
    <div className="grid gap-4">
      <nav aria-label="Application views" className="-mx-1 overflow-x-auto px-1 pb-1">
        <ul className="flex min-w-max gap-2">
          {views.map((v) => {
            const active = v.id === def.id;
            return (
              <li key={v.id}>
                <Button asChild size="sm" variant={active ? "default" : "outline"} className={active ? "rounded-full" : "rounded-full bg-card"}>
                  <Link href={v.id === "open" ? "/requests" : `/requests?view=${v.id}`} aria-current={active ? "page" : undefined} scroll={false}>
                    {v.id === "late" ? <Clock aria-hidden="true" /> : null}
                    {v.label}
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
      </nav>

      {late > 0 ? (
        <Alert className="border-status-danger/30 bg-status-danger-bg">
          <Clock aria-hidden="true" className="text-status-danger" />
          <AlertTitle className="text-status-danger">
            {late === 1 ? "1 application is waiting too long" : `${late} applications are waiting too long`}
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-foreground">
            <span>Borrowers expect an answer by the deadline. Start with these.</span>
            <Button asChild size="sm" variant="outline" className="bg-card">
              <Link href="/requests?view=late">Show them</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <SelectionContext.Provider value={selection}>
        <DataTable
          caption={`${def.label} applications`}
          columns={columns}
          data={rows}
          getRowId={(a) => a.id}
          loading={load.kind === "loading"}
          error={load.kind === "error" ? load.error : null}
          onRetry={() => void fetchFirst()}
          rowHref={(a) => applicationHref(a.id)}
          search={{ placeholder: "Name, number or product", label: "Search loaded applications" }}
          filters={[{ id: "status", label: "Status", options: statusOptions("application") }]}
          empty={{ icon: Inbox, title: `${def.label}: nothing here`, description: def.empty }}
          toolbar={
            canAssign && selectable.length > 0 ? (
              <Button size="sm" disabled={selected.size === 0} onClick={() => setAssigning(true)}>
                <UserPlus aria-hidden="true" />
                Assign selected{selected.size > 0 ? ` (${selected.size})` : ""}
              </Button>
            ) : null
          }
        />
      </SelectionContext.Provider>

      {load.kind === "loaded" && (load.next || more.error) ? (
        <div className="grid justify-items-start gap-3 sm:flex sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {load.items.length} loaded. Search and filters work on the loaded applications.
          </p>
          {more.error ? <ErrorState error={more.error} onRetry={() => void loadMore()} title="Couldn't load more" /> : null}
          {load.next ? (
            <Button variant="outline" className="bg-card" onClick={() => void loadMore()} disabled={more.busy}>
              {more.busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              Load more
            </Button>
          ) : null}
        </div>
      ) : null}

      <AssignDialog open={assigning} applicationIds={[...selected]} onClose={() => setAssigning(false)} onAssigned={onAssigned} />
    </div>
  );
}
