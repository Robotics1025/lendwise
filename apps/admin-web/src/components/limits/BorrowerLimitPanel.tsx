"use client";

import type { BorrowerLimitView, BorrowingLimit } from "@lendwise/api-types";
import { StatusChip } from "@lendwise/ui";
import { useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, money } from "@/lib/format";
import { CAUSE_LABELS } from "@/lib/limits";
import { can } from "@/lib/roles";

import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";
import { AdjustLimitDialog } from "./AdjustLimitDialog";

export type LimitLoad =
  | { kind: "loading" }
  | { kind: "error"; error: ApiFailure }
  | { kind: "empty" }
  /** 503 limit_policy_missing: no limit policy has been published yet. */
  | { kind: "not_set_up" }
  | { kind: "loaded"; limit: BorrowerLimitView };

/** Calm notice for 503 limit_policy_missing. */
export function LimitsNotSetUp() {
  return (
    <p className="notice-info flex gap-2" data-testid="limits-not-set-up">
      <Icon name="info" size={18} className="mt-0.5 shrink-0 text-info" />
      <span>
        Borrowing limits aren&apos;t set up yet. Publish a limit policy under Credit → Borrowing limits; until then applications
        are refused.
      </span>
    </p>
  );
}

export function LimitStatusChip({ limit }: { limit: BorrowingLimit }) {
  return limit.status === "frozen" ? (
    <StatusChip tone="danger" label="Frozen" icon={<Icon name="lock" size={16} />} className="whitespace-nowrap" />
  ) : (
    <StatusChip tone="success" label="Active" icon={<Icon name="circle-check" size={16} />} className="whitespace-nowrap" />
  );
}

export function LimitSourceChip({ limit }: { limit: BorrowingLimit }) {
  return limit.source === "manual" ? (
    <StatusChip tone="warning" label="Manual" icon={<Icon name="pencil" size={16} />} className="whitespace-nowrap" />
  ) : (
    <StatusChip tone="info" label={limit.level !== null ? `Policy · level ${limit.level}` : "Policy"} icon={<Icon name="trending-up" size={16} />} className="whitespace-nowrap" />
  );
}

/**
 * The borrower's limit for staff (ADR 0007): current limit, source (policy level or manual), status and
 * the change history (newest first). Credit managers can adjust it; every figure is the backend's.
 */
export function BorrowerLimitPanel({ borrowerId, load, onRetry, onAdjusted }: { borrowerId: string; load: LimitLoad; onRetry: () => void; onAdjusted: () => void }) {
  const me = useMe();
  const self = borrowerId === me.id;
  const canAdjust = can(me.roles, "adjustLimits");
  const [adjusting, setAdjusting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (load.kind === "loading") return <LoadingState label="Loading borrowing limit…" rows={3} />;
  if (load.kind === "error") return <ErrorState error={load.error} onRetry={onRetry} title="Couldn't load the borrowing limit" />;
  if (load.kind === "not_set_up") return <LimitsNotSetUp />;
  if (load.kind === "empty") {
    return (
      <EmptyState icon="trending-up" title="No borrowing limit yet">
        This borrower has no limit on record. The published limit policy gives one when they first apply.
      </EmptyState>
    );
  }
  const limit = load.limit;
  const levels = [...limit.levels].sort((a, b) => a.level - b.level);
  const history = Array.isArray(limit.history) ? limit.history : [];

  return (
    <section aria-labelledby="limit-panel-title" className="space-y-5" data-testid="limit-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="limit-panel-title" className="card-title">
            Borrowing limit
          </h2>
          <p className="mt-1 text-3xl font-bold tabular-nums" data-testid="panel-limit">
            {money(limit.limit)}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <LimitSourceChip limit={limit} />
            <LimitStatusChip limit={limit} />
          </div>
        </div>
        {canAdjust ? (
          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={() => setAdjusting(true)}
            disabled={self}
            aria-describedby={self ? "limit-self-note" : undefined}
          >
            <Icon name="sliders" size={16} />
            Adjust limit
          </button>
        ) : null}
      </div>
      {canAdjust && self ? (
        <p id="limit-self-note" className="text-sm text-text-muted">
          You can&apos;t adjust your own limit; another credit manager must do it.
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="alert-success">
          {notice}
        </p>
      ) : null}
      {limit.status === "frozen" ? (
        <p className="notice-warning flex gap-2">
          <Icon name="lock" size={18} className="mt-0.5 shrink-0 text-warning" />
          New applications are refused (403 borrowing_frozen) until the defaulted loan is repaid.
        </p>
      ) : null}

      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="dl-label">Next level unlocks</dt>
          <dd className="tabular-nums">{limit.next_limit ? money(limit.next_limit) : "Top level"}</dd>
        </div>
        <div>
          <dt className="dl-label">Last changed</dt>
          <dd>{formatDateTime(limit.updated_at)}</dd>
        </div>
      </dl>

      {levels.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold">Policy levels</h3>
          <ol className="mt-2 flex flex-wrap gap-2" aria-label="Policy levels">
            {levels.map((l) => {
              const current = l.level === limit.level;
              return (
                <li
                  key={l.level}
                  aria-current={current ? "step" : undefined}
                  className={`rounded-button border px-3 py-1.5 text-sm tabular-nums ${current ? "border-brand-green-text bg-mint-wash font-bold text-text" : "border-line text-text-muted"}`}
                >
                  <span className="block text-xs">Level {l.level}</span>
                  {money(l.limit)}
                  {current ? <span className="sr-only"> (current)</span> : null}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      <div>
        <h3 className="text-sm font-semibold">History</h3>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-text-muted">No changes recorded yet.</p>
        ) : (
          <ol className="mt-3 space-y-0 border-l-2 border-line pl-4" aria-label="Limit history, newest first" data-testid="limit-history">
            {history.map((h, i) => (
              <li key={`${h.at}-${i}`} className="relative pb-4 last:pb-0">
                <span aria-hidden="true" className={`absolute -left-[1.4rem] top-1 size-3 rounded-full ring-2 ring-surface ${h.cause === "manual" ? "bg-warning" : h.cause === "demotion" ? "bg-danger" : "bg-brand-green-text"}`} />
                <p className="text-sm font-semibold">{CAUSE_LABELS[h.cause] ?? h.cause}</p>
                <p className="text-sm tabular-nums">
                  {money(h.from_limit)} <span aria-hidden="true">→</span>
                  <span className="sr-only">to</span> {money(h.to_limit)}
                </p>
                <p className="text-xs text-text-muted">
                  <time dateTime={h.at}>{formatDateTime(h.at)}</time>
                  {h.actor_id ? <> · <span className="font-mono">{h.actor_id}</span></> : null}
                </p>
                {h.reason ? <p className="mt-1 rounded-button bg-surface-raised p-2 text-sm">“{h.reason}”</p> : null}
              </li>
            ))}
          </ol>
        )}
      </div>

      {canAdjust ? (
        <AdjustLimitDialog
          open={adjusting}
          borrowerId={borrowerId}
          current={limit}
          onClose={() => setAdjusting(false)}
          onAdjusted={(next) => {
            setNotice(`Limit set to ${money(next.limit)}. The change is in the audit log.`);
            onAdjusted();
          }}
        />
      ) : null}
    </section>
  );
}
