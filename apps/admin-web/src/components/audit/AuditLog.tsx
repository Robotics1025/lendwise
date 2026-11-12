"use client";

import type { AuditLogEntry } from "@lendwise/api-types";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, humanise } from "@/lib/format";
import { canReadCustomers, isUuid, shortId } from "@/lib/servicing";
import { listAuditLog } from "@/lib/servicing-api";

import { FilterBar, FilterSelect } from "../FilterBar";
import { Icon } from "../Icon";
import { ListFooter } from "../ListParts";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";

const PAGE = 50;
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: AuditLogEntry[]; next: string | null };

/** "identity.verified" → "Identity verified"; "staff.roles_changed" → "Staff roles changed". */
export function actionLabel(action: string): string {
  return humanise(action.replace(/[._]/g, " "));
}

/** Customer accounts link to Customer 360; staff-account actions do not (those ids are staff). */
function isStaffAction(action: string): boolean {
  return action.startsWith("staff");
}

/** Who did what and when (auditor, admin, credit manager). Covers identity and staff-account actions. */
export function AuditLog({ initialAccount = "" }: { initialAccount?: string }) {
  const me = useMe();
  const linkCustomers = canReadCustomers(me.roles);
  const accountId = useId();
  const [draft, setDraft] = useState(initialAccount);
  const [account, setAccount] = useState(isUuid(initialAccount) ? initialAccount.trim() : "");
  const [invalid, setInvalid] = useState(initialAccount !== "" && !isUuid(initialAccount));
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listAuditLog({ accountId: account || undefined, limit: PAGE });
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, [account]);

  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listAuditLog({ accountId: account || undefined, cursor: load.next, limit: PAGE });
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  function applyAccount(value: string) {
    const v = value.trim();
    if (v && !isUuid(v)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setAccount(v);
  }

  const actions = useMemo(() => (load.kind === "loaded" ? [...new Set(load.items.map((e) => e.action))].sort() : []), [load]);
  const rows = useMemo(() => {
    if (load.kind !== "loaded") return [];
    const who = actor.trim().toLowerCase();
    return load.items.filter((e) => (!action || e.action === action) && (!who || e.actor_id.toLowerCase().includes(who) || (who === "me" && e.actor_id === me.id)));
  }, [load, action, actor, me.id]);
  const filtered = action !== "" || actor.trim() !== "";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Audit log</h1>
        <p className="page-lead text-sm">Who did what and when: identity checks and staff-account changes, newest first. Entries can&apos;t be edited.</p>
      </div>

      <FilterBar label="Audit log filters">
        <form
          className="flex min-w-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            applyAccount(draft);
          }}
        >
          <label htmlFor={accountId} className="text-xs font-semibold text-text-muted">
            Account id
          </label>
          <div className="mt-1 flex">
            <input
              id={accountId}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (!e.target.value) applyAccount("");
              }}
              placeholder="Full account id (UUID)"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? `${accountId}-error` : undefined}
              className="min-h-11 w-full min-w-0 rounded-l-[6px] border border-r-0 border-text-muted/50 bg-surface px-3 font-mono text-sm text-text placeholder:font-sans placeholder:text-text-muted aria-invalid:border-danger"
            />
            <button type="submit" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-r-[6px] bg-brand-mint px-3 text-sm font-semibold text-brand-navy hover:bg-brand-mint-hover">
              <Icon name="search" size={16} />
              Apply
            </button>
          </div>
          {invalid ? (
            <p id={`${accountId}-error`} className="field-error">
              <Icon name="circle-alert" size={16} />
              Enter a full account id, like 3f2a1c4e-…-000000000001.
            </p>
          ) : null}
        </form>
        <FilterSelect label="Action" value={action} onChange={setAction} options={[{ value: "", label: "Any action" }, ...actions.map((a) => ({ value: a, label: actionLabel(a) }))]} />
        <ActorFilter value={actor} onChange={setActor} />
      </FilterBar>

      {load.kind === "loading" ? <LoadingState label="Loading audit log…" /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load the audit log" /> : null}
      {load.kind === "loaded" && rows.length === 0 ? (
        <EmptyState icon="history" title={account || filtered ? "No entry matches" : "Nothing recorded yet"}>
          {filtered && load.next ? "Action and person filters cover loaded entries only. Load more or clear them." : account || filtered ? "Clear a filter to see more." : "Staff actions appear here as they happen."}
        </EmptyState>
      ) : null}

      {load.kind === "loaded" && rows.length > 0 ? (
        <div className="md:overflow-hidden md:rounded-[6px] md:border md:border-line md:bg-surface">
          <div className="md:overflow-x-auto">
            <table className="rtable w-full border-collapse text-sm">
              <caption className="sr-only">Audit log entries</caption>
              <thead>
                <tr>
                  <th scope="col" className="th">When</th>
                  <th scope="col" className="th">Action</th>
                  <th scope="col" className="th">By</th>
                  <th scope="col" className="th">Account</th>
                  <th scope="col" className="th">Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => {
                  const details = Object.entries(e.detail ?? {});
                  return (
                    <tr key={e.id} className="transition-colors md:hover:bg-surface-raised" data-testid={`audit-${e.id}`}>
                      <td className="td whitespace-nowrap" data-label="When">
                        <time dateTime={e.occurred_at}>{formatDateTime(e.occurred_at)}</time>
                      </td>
                      <td className="td" data-label="Action">
                        <span className="flex flex-col items-end md:items-start">
                          <span className="font-semibold">{actionLabel(e.action)}</span>
                          <code className="text-xs text-text-muted">{e.action}</code>
                        </span>
                      </td>
                      <td className="td" data-label="By">
                        {e.actor_id === me.id ? <span className="font-semibold">You</span> : <span className="font-mono text-xs" title={e.actor_id}>{shortId(e.actor_id)}</span>}
                      </td>
                      <td className="td" data-label="Account">
                        {linkCustomers && !isStaffAction(e.action) ? (
                          <Link href={`/customers/${encodeURIComponent(e.account_id)}`} title={e.account_id} className="font-mono text-xs text-text hover:underline">
                            {shortId(e.account_id)}
                            <span className="sr-only"> (open customer {e.account_id})</span>
                          </Link>
                        ) : (
                          <span className="font-mono text-xs" title={e.account_id}>
                            {shortId(e.account_id)}
                          </span>
                        )}
                      </td>
                      <td className="td" data-label="Details">
                        {details.length ? (
                          <dl className="flex flex-wrap justify-end gap-x-3 gap-y-0.5 text-xs md:justify-start">
                            {details.map(([k, v]) => (
                              <div key={k} className="flex gap-1">
                                <dt className="text-text-muted">{humanise(k)}:</dt>
                                <dd className="font-mono">{v}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <span className="text-text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ListFooter shown={rows.length} loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
        </div>
      ) : null}
    </div>
  );
}

function ActorFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col">
      <label htmlFor={id} className="text-xs font-semibold text-text-muted">
        Done by
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Staff id, or “me”"
        autoComplete="off"
        className="mt-1 min-h-11 min-w-0 rounded-[6px] border border-text-muted/50 bg-surface px-3 text-sm text-text placeholder:text-text-muted"
      />
    </div>
  );
}
