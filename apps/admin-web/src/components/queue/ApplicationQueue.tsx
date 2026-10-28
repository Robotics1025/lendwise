"use client";

import type { ApplicationView } from "@zenka/api-types";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { listApplications, type ApiFailure, type ApplicationQuery } from "@/lib/client-api";
import { formatDateTime, formatTerm, money } from "@/lib/format";
import { can } from "@/lib/roles";
import { isDueToday, isOpen, slaState } from "@/lib/sla";

import { ApplicationStatusChip, SlaChip } from "../Chips";
import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";
import { AssignDialog } from "./AssignDialog";

export type QueueView = "open" | "mine" | "unassigned" | "due" | "decided";
export const QUEUE_VIEWS: QueueView[] = ["open", "mine", "unassigned", "due", "decided"];

interface ViewDef {
  id: QueueView;
  label: string;
  query: ApplicationQuery;
  empty: string;
  /** Client-side filter on top of the server query. */
  filter?: (a: ApplicationView, now: Date) => boolean;
}

const VIEWS: ViewDef[] = [
  { id: "open", label: "All open", query: { status: "submitted,in_review" }, empty: "No applications are waiting. New ones appear here as borrowers apply." },
  { id: "mine", label: "My queue", query: { assignee: "me" }, empty: "Nothing is assigned to you. Pick up work from Unassigned." },
  { id: "unassigned", label: "Unassigned", query: { status: "submitted" }, empty: "Every submitted application has an owner." },
  { id: "due", label: "Due today", query: { status: "submitted,in_review" }, empty: "Nothing is due today (East Africa Time).", filter: (a, now) => isDueToday(a.sla_due_at, now) },
  { id: "decided", label: "Decided", query: { status: "approved,rejected,offer_accepted,offer_expired" }, empty: "No decisions yet." },
];

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: ApplicationView[]; next: string | null };

/** The officer queue (plan C2). There are no decision controls here: decisions happen on the review page. */
export function ApplicationQueue({ view }: { view: QueueView }) {
  const me = useMe();
  const canAssign = can(me.roles, "decideApplications");
  const views = VIEWS.filter((v) => v.id !== "mine" || canAssign);
  const def = views.find((v) => v.id === view) ?? views[0];
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assigning, setAssigning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    setSelected(new Set());
    const result = await listApplications({ ...def.query, limit: 25 });
    setNow(new Date());
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, [def]);

  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listApplications({ ...def.query, cursor: load.next, limit: 25 });
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else {
      setMore({ busy: false, error: result });
    }
  }

  const rows = useMemo(() => (load.kind === "loaded" ? (def.filter ? load.items.filter((a) => def.filter!(a, now)) : load.items) : []), [load, def, now]);
  const selectable = rows.filter((a) => isOpen(a.status));
  const allSelected = selectable.length > 0 && selectable.every((a) => selected.has(a.id));

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function onAssigned(updated: ApplicationView[]) {
    if (load.kind !== "loaded") return;
    const byId = new Map(updated.map((a) => [a.id, a]));
    setLoad({ ...load, items: load.items.map((a) => byId.get(a.id) ?? a) });
    setSelected(new Set());
    setNotice(updated.length === 1 ? `Assigned ${updated[0].id}.` : `Assigned ${updated.length} applications.`);
  }

  return (
    <div className="space-y-4">
      <nav aria-label="Saved views" className="-mx-1 overflow-x-auto pb-1">
        <ul className="flex min-w-max gap-2 px-1">
          {views.map((v) => {
            const active = v.id === def.id;
            return (
              <li key={v.id}>
                <Link
                  href={`/applications?view=${v.id}`}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-chip px-4 text-sm font-semibold transition-colors ${
                    active ? "bg-brand-navy text-white dark:bg-brand-mint dark:text-brand-navy" : "bg-surface text-text ring-1 ring-line hover:bg-surface-raised"
                  }`}
                >
                  {v.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div role="status" className={notice ? "alert-success flex items-center gap-2" : "sr-only"}>
        {notice ? <Icon name="circle-check" size={18} className="text-brand-green-text" /> : null}
        {notice}
      </div>

      {canAssign && load.kind === "loaded" && selectable.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary btn-sm" disabled={selected.size === 0} onClick={() => setAssigning(true)}>
            <Icon name="user-plus" size={18} />
            Assign selected{selected.size > 0 ? ` (${selected.size})` : ""}
          </button>
          <span className="text-sm text-text-muted">Select open applications to assign them in one go.</span>
        </div>
      ) : null}

      {load.kind === "loading" ? <LoadingState label="Loading applications…" /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load the queue" /> : null}
      {load.kind === "loaded" && rows.length === 0 ? <EmptyState title={`${def.label}: nothing here`}>{def.empty}</EmptyState> : null}

      {load.kind === "loaded" && rows.length > 0 ? (
        <div className="md:overflow-x-auto md:rounded-card md:border md:border-line md:bg-surface md:shadow-1">
          <table className="rtable w-full border-collapse text-sm">
            <caption className="sr-only">{def.label} applications</caption>
            <thead>
              <tr>
                {canAssign ? (
                  <th scope="col" className="th w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all open applications"
                      checked={allSelected}
                      disabled={selectable.length === 0}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((a) => a.id)))}
                      className="size-4 accent-[var(--color-brand-green-text)]"
                    />
                  </th>
                ) : null}
                <th scope="col" className="th">Application</th>
                <th scope="col" className="th text-right">Amount</th>
                <th scope="col" className="th">Term</th>
                <th scope="col" className="th">Submitted</th>
                <th scope="col" className="th">SLA</th>
                <th scope="col" className="th">Status</th>
                <th scope="col" className="th">Assignee</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const sla = isOpen(a.status) ? slaState(a.sla_due_at, now) : null;
                return (
                  <tr key={a.id} className="md:hover:bg-surface-raised">
                    {canAssign ? (
                      <td className="td" data-label="Select">
                        {isOpen(a.status) ? (
                          <input
                            type="checkbox"
                            aria-label={`Select ${a.id}`}
                            checked={selected.has(a.id)}
                            onChange={() => toggle(a.id)}
                            className="size-5 accent-[var(--color-brand-green-text)] md:size-4"
                          />
                        ) : (
                          <span className="text-text-muted">—</span>
                        )}
                      </td>
                    ) : null}
                    <td className="td" data-label="Application">
                      <span className="text-right md:text-left">
                        <Link href={`/applications/${encodeURIComponent(a.id)}`} className="link inline-flex min-h-6 items-center font-mono font-semibold">
                          {a.id}
                        </Link>
                        <span className="block text-xs text-text-muted md:mt-0.5">
                          {a.product_id} v{a.product_version}
                        </span>
                      </span>
                    </td>
                    <td className="td md:text-right" data-label="Amount">
                      <span className="font-semibold tabular-nums" data-money>
                        {money(a.amount)}
                      </span>
                    </td>
                    <td className="td" data-label="Term">
                      {formatTerm(a.term_months)}
                    </td>
                    <td className="td" data-label="Submitted">
                      <time dateTime={a.submitted_at}>{formatDateTime(a.submitted_at)}</time>
                    </td>
                    <td className="td" data-label="SLA">
                      {sla ? <SlaChip state={sla} /> : <span className="text-text-muted">—</span>}
                    </td>
                    <td className="td" data-label="Status">
                      <ApplicationStatusChip status={a.status} />
                    </td>
                    <td className="td" data-label="Assignee">
                      {a.assignee_id ? (
                        a.assignee_id === me.id ? (
                          <span className="font-semibold">You</span>
                        ) : (
                          <span className="font-mono text-xs">{a.assignee_id}</span>
                        )
                      ) : (
                        <span className="text-text-muted">Unassigned</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {load.kind === "loaded" && load.next ? (
        <div className="flex flex-col items-center gap-3">
          {more.error ? <ErrorState error={more.error} onRetry={() => void loadMore()} title="Couldn't load more" /> : null}
          <button type="button" className="btn-secondary" onClick={() => void loadMore()} disabled={more.busy}>
            {more.busy ? "Loading…" : "Load more"}
          </button>
        </div>
      ) : null}

      <AssignDialog open={assigning} applicationIds={[...selected]} onClose={() => setAssigning(false)} onAssigned={onAssigned} />
    </div>
  );
}
