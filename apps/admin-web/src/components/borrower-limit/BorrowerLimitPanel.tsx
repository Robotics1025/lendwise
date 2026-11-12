"use client";

import type { BorrowerLimitView, BorrowingLimit } from "@lendwise/api-types";
import { Info, Lock, SlidersHorizontal, TrendingUp } from "lucide-react";
import { useState } from "react";

import { DetailCard, DetailList } from "@/components/app/DetailLayout";
import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, money } from "@/lib/format";
import { CAUSE_LABELS } from "@/lib/limits";
import { can } from "@/lib/roles";
import { cn } from "@/lib/utils";

import { useMe } from "../shell/MeContext";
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
    <Alert variant="info" role="note" data-testid="limits-not-set-up">
      <Info aria-hidden="true" />
      <AlertDescription>Borrowing limits aren&apos;t set up yet. Publish a limit policy under Settings › Borrowing limits; until then applications are refused.</AlertDescription>
    </Alert>
  );
}

/** "Policy · level 3" or "Manual", and "Active" or "Frozen", as pills. */
export function LimitBadges({ limit }: { limit: BorrowingLimit }) {
  return (
    <span className="flex flex-wrap gap-2">
      {limit.source === "manual" ? <StatusBadge tone="warning" label="Manual" /> : <StatusBadge tone="info" label={limit.level !== null ? `Policy · level ${limit.level}` : "Policy"} />}
      {limit.status === "frozen" ? <StatusBadge tone="danger" label="Frozen" /> : <StatusBadge tone="success" label="Active" />}
    </span>
  );
}

/** The limit in one line for a summary card: "UGX 400,000", "UGX 400,000 (frozen)", "Not set up"… */
export function limitSummary(load: LimitLoad): string | null {
  switch (load.kind) {
    case "loading":
      return null;
    case "loaded":
      return `${money(load.limit.limit)}${load.limit.status === "frozen" ? " (frozen)" : load.limit.source === "manual" ? " (manual)" : ""}`;
    case "empty":
      return "None yet";
    case "not_set_up":
      return "Not set up";
    default:
      return "Unavailable";
  }
}

/**
 * A borrower's limit for staff (ADR 0007): the limit, where it comes from (a policy level or set
 * by hand), whether it is frozen, the policy levels and every change, newest first. Credit
 * managers can adjust it (not their own); every figure comes from the backend.
 */
export function BorrowerLimitPanel({ borrowerId, load, onRetry, onAdjusted }: { borrowerId: string; load: LimitLoad; onRetry: () => void; onAdjusted: () => void }) {
  const me = useMe();
  const self = borrowerId === me.id;
  const canAdjust = can(me.roles, "adjustLimits");
  const [adjusting, setAdjusting] = useState(false);

  if (load.kind === "loading") {
    return (
      <DetailCard title="Borrowing limit">
        <div role="status" className="grid gap-3">
          <span className="sr-only">Loading borrowing limit…</span>
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-5 w-64" />
        </div>
      </DetailCard>
    );
  }
  if (load.kind === "error") return <ErrorState error={load.error} onRetry={onRetry} title="Couldn't load the borrowing limit" />;
  if (load.kind === "not_set_up") return <LimitsNotSetUp />;
  if (load.kind === "empty") {
    return <EmptyState icon={TrendingUp} title="No borrowing limit yet" description="This borrower has no limit on record. The published limit policy gives one when they first apply." />;
  }

  const limit = load.limit;
  const levels = [...limit.levels].sort((a, b) => a.level - b.level);
  const history = Array.isArray(limit.history) ? limit.history : [];

  return (
    <div className="grid gap-6" data-testid="limit-panel">
      <DetailCard
        title="Borrowing limit"
        action={
          canAdjust ? (
            <Button variant="outline" size="sm" onClick={() => setAdjusting(true)} disabled={self} aria-describedby={self ? "limit-self-note" : undefined}>
              <SlidersHorizontal aria-hidden="true" />
              Adjust limit
            </Button>
          ) : null
        }
      >
        <div className="grid gap-5">
          <div className="grid gap-2">
            <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground" data-testid="panel-limit">
              {money(limit.limit)}
            </p>
            <LimitBadges limit={limit} />
          </div>
          {canAdjust && self ? (
            <p id="limit-self-note" className="text-sm text-muted-foreground">
              You can&apos;t adjust your own limit; another credit manager must do it.
            </p>
          ) : null}
          {limit.status === "frozen" ? (
            <Alert variant="warning" role="note">
              <Lock aria-hidden="true" />
              <AlertDescription>New applications are refused until the defaulted loan is repaid.</AlertDescription>
            </Alert>
          ) : null}
          <DetailList
            items={[
              { label: "Next level unlocks", value: <span className="tabular-nums">{limit.next_limit ? money(limit.next_limit) : "Top level"}</span> },
              { label: "Last changed", value: formatDateTime(limit.updated_at) },
            ]}
          />
          {levels.length > 0 ? (
            <div className="grid gap-2">
              <h3 className="text-sm text-muted-foreground">Policy levels</h3>
              <ol className="flex flex-wrap gap-2" aria-label="Policy levels">
                {levels.map((l) => {
                  const current = l.level === limit.level;
                  return (
                    <li
                      key={l.level}
                      aria-current={current ? "step" : undefined}
                      className={cn("rounded-xl border px-3 py-1.5 text-sm tabular-nums", current ? "border-primary bg-accent font-semibold text-accent-foreground" : "border-border text-muted-foreground")}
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
        </div>
      </DetailCard>

      <DetailCard title="Limit history" description="Newest first.">
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">No changes recorded yet.</p>
        ) : (
          <ol className="grid gap-4" aria-label="Limit history, newest first" data-testid="limit-history">
            {history.map((h, i) => (
              <li key={`${h.at}-${i}`} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-1.5 size-2.5 shrink-0 rounded-full",
                    h.cause === "manual" ? "bg-status-warning" : h.cause === "demotion" || h.cause === "hold" ? "bg-status-danger" : "bg-status-success",
                  )}
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{CAUSE_LABELS[h.cause] ?? h.cause}</p>
                  <p className="text-sm tabular-nums">
                    {money(h.from_limit)} <span aria-hidden="true">→</span>
                    <span className="sr-only">to</span> {money(h.to_limit)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <time dateTime={h.at}>{formatDateTime(h.at)}</time>
                    {h.actor_id ? <span className="font-mono"> · {h.actor_id}</span> : null}
                  </p>
                  {h.reason ? <p className="mt-1 rounded-lg bg-muted px-3 py-2 text-sm">“{h.reason}”</p> : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </DetailCard>

      {canAdjust ? <AdjustLimitDialog open={adjusting} borrowerId={borrowerId} current={limit} onClose={() => setAdjusting(false)} onAdjusted={() => onAdjusted()} /> : null}
    </div>
  );
}
