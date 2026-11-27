"use client";

import type { LimitPolicyView } from "@lendwise/api-types";
import { Info, Lock, Pencil, Plus, TrendingUp, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { DetailCard, DetailList } from "@/components/app/DetailLayout";
import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge, type StatusTone } from "@/components/app/StatusBadge";
import { useMe } from "@/components/shell/MeContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listLimitPolicies, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, money } from "@/lib/format";
import { isSeedPlaceholder, sortPolicies } from "@/lib/limits";
import { can } from "@/lib/roles";

import { PolicyEditor, type PolicyEditorMode } from "./PolicyEditor";
import { PolicyPublishDialog } from "./PolicyPublishDialog";

const VERSION: Record<LimitPolicyView["status"], { label: string; tone: StatusTone }> = {
  draft: { label: "Draft", tone: "info" },
  published: { label: "Live", tone: "success" },
  retired: { label: "Replaced", tone: "neutral" },
};
const versionStatus = (s: LimitPolicyView["status"]) => VERSION[s] ?? { label: s, tone: "neutral" as const };
const pct = (v: string | null | undefined) => (v ? `${Number(v).toLocaleString("en-US", { maximumFractionDigits: 4 })}%` : "Not set");

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; policies: LimitPolicyView[] };
type Action = { kind: "edit"; mode: PolicyEditorMode } | { kind: "publish"; policy: LimitPolicyView } | null;

/** The marker for the contract's seed values, which the client has not approved. */
export function PlaceholderBadge() {
  return (
    <span data-testid="placeholder-chip">
      <StatusBadge tone="warning" label="Placeholder, needs client approval" />
    </span>
  );
}

/**
 * Settings › Levels (ADR 0007, ADR 0032): every version of the levels, newest first. Each level has
 * a limit, a monthly interest rate and a fee; customers start at the start level, move up one level
 * after each loan repaid in full and on time, and drop back (frozen) after a default. One person
 * drafts; someone else publishes (maker-checker), which replaces the live version.
 */
export function LimitPolicies() {
  const me = useMe();
  const canDraft = can(me.roles, "draftLimitPolicies");
  const canApprove = can(me.roles, "approveLimitPolicies");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [action, setAction] = useState<Action>(null);

  const fetchAll = useCallback(async () => {
    setLoad((l) => (l.kind === "loaded" ? l : { kind: "loading" }));
    const result = await listLimitPolicies();
    setLoad(result.ok ? { kind: "loaded", policies: sortPolicies(Array.isArray(result.data) ? result.data : []) } : { kind: "error", error: result });
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const policies = load.kind === "loaded" ? load.policies : [];
  const published = policies.find((p) => p.status === "published") ?? null;

  return (
    <>
      <PageHeader
        title="Levels"
        description="What each level can borrow and what it pays. Customers start at the start level, move up a level each time they repay on time, and drop back after a default."
        actions={
          canDraft ? (
            <Button onClick={() => setAction({ kind: "edit", mode: { kind: "new", from: published ?? policies[0] ?? null } })}>
              <Plus aria-hidden="true" />
              New draft
            </Button>
          ) : null
        }
      />

      <div className="grid gap-6">
        <Alert variant="warning" role="note">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>Limits, interest and fees are lending policy. Publish them only after the client approves them.</AlertDescription>
        </Alert>

        {load.kind === "loading" ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">Loading the levels</span>
            <Skeleton className="h-64 rounded-2xl" />
          </div>
        ) : null}
        {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchAll()} title="Couldn't load the levels" /> : null}
        {load.kind === "loaded" && policies.length === 0 ? (
          <EmptyState icon={TrendingUp} title="No levels yet" description={canDraft ? "Draft the first levels to give customers a limit and a price." : "A levels manager drafts the first levels."} />
        ) : null}
        {load.kind === "loaded" && !published ? (
          <Alert variant="info" role="note" data-testid="limits-not-set-up">
            <Info aria-hidden="true" />
            <AlertDescription>Levels aren&apos;t set up yet: none are published, so customers have no limit or price and applications are refused.</AlertDescription>
          </Alert>
        ) : null}

        {policies.length > 0 ? (
          <ol className="grid gap-4" aria-label="Level versions, newest first">
            {policies.map((p) => (
              <li key={p.version}>
                <PolicyCard
                  policy={p}
                  meId={me.id}
                  canDraft={canDraft}
                  canApprove={canApprove}
                  onEdit={() => setAction({ kind: "edit", mode: { kind: "edit", policy: p } })}
                  onPublish={() => setAction({ kind: "publish", policy: p })}
                />
              </li>
            ))}
          </ol>
        ) : null}
      </div>

      {action?.kind === "edit" ? <PolicyEditor mode={action.mode} onClose={() => setAction(null)} onSaved={() => void fetchAll()} /> : null}
      {action?.kind === "publish" ? <PolicyPublishDialog policy={action.policy} onClose={() => setAction(null)} onDone={() => void fetchAll()} /> : null}
    </>
  );
}

function PolicyCard({
  policy,
  meId,
  canDraft,
  canApprove,
  onEdit,
  onPublish,
}: {
  policy: LimitPolicyView;
  meId: string;
  canDraft: boolean;
  canApprove: boolean;
  onEdit: () => void;
  onPublish: () => void;
}) {
  const levels = [...policy.levels].sort((a, b) => a.level - b.level);
  const draft = policy.status === "draft";
  const isAuthor = policy.author_id === meId;
  const s = versionStatus(policy.status);
  const mcId = `policy-${policy.version}-mc`;
  const buttons = draft
    ? [
        canDraft && isAuthor ? (
          <Button key="edit" variant="outline" size="sm" onClick={onEdit}>
            <Pencil aria-hidden="true" />
            Edit draft
          </Button>
        ) : null,
        canApprove ? (
          <Button key="publish" size="sm" onClick={onPublish} disabled={isAuthor} aria-describedby={isAuthor ? mcId : undefined}>
            Publish…
          </Button>
        ) : null,
      ].filter(Boolean)
    : [];
  return (
    <div data-testid={`policy-${policy.version}`}>
      <DetailCard
        title={`Levels version ${policy.version}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={s.tone} label={s.label} />
            {isSeedPlaceholder(policy) ? <PlaceholderBadge /> : null}
          </span>
        }
        action={buttons.length ? <div className="flex flex-wrap justify-end gap-2">{buttons}</div> : undefined}
      >
        <div className="grid gap-5">
          {draft && canApprove && isAuthor ? (
            <p id={mcId} className="flex gap-2 text-sm text-muted-foreground">
              <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              Maker-checker: you drafted this version, so someone else must publish it.
            </p>
          ) : null}
          <div className="overflow-hidden rounded-xl border border-border">
            <Table>
              <TableCaption className="sr-only">Levels of version {policy.version}</TableCaption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-3 text-xs text-muted-foreground sm:px-4">Level</TableHead>
                  <TableHead className="px-3 text-right text-xs text-muted-foreground sm:px-4">Can borrow up to</TableHead>
                  <TableHead className="px-3 text-right text-xs text-muted-foreground sm:px-4">Interest a month</TableHead>
                  <TableHead className="px-3 text-right text-xs text-muted-foreground sm:px-4">Fee</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {levels.map((l) => (
                  <TableRow key={l.level}>
                    <TableCell className="px-3 font-medium sm:px-4">
                      <span className="flex flex-wrap items-center gap-2">
                        Level {l.level}
                        {l.level === policy.start_level ? <StatusBadge tone="info" label="Start" /> : null}
                      </span>
                    </TableCell>
                    <TableCell className="px-3 text-right font-semibold tabular-nums sm:px-4">{money(l.limit)}</TableCell>
                    <TableCell className="px-3 text-right tabular-nums sm:px-4">{pct(l.monthly_interest_rate)}</TableCell>
                    <TableCell className="px-3 text-right tabular-nums sm:px-4">{pct(l.fee_percent)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DetailList
            className="lg:grid-cols-3"
            items={[
              { label: "Start level", value: `Level ${policy.start_level}` },
              { label: "Smallest loan", value: policy.min_amount ? money(policy.min_amount) : "Not set" },
              { label: "Loan length", value: "1 to 4 weeks, one payment a week" },
              { label: "Default after", value: `${policy.default_after_days} days late` },
              { label: "Made by", value: <span className="font-mono text-xs">{policy.author_id}</span> },
              { label: "Checked by", value: policy.approver_id ? <span className="font-mono text-xs">{policy.approver_id}</span> : "Not checked yet" },
              { label: "Drafted on", value: formatDateTime(policy.created_at) },
              { label: "Published on", value: formatDateTime(policy.published_at) },
            ]}
          />
        </div>
      </DetailCard>
    </div>
  );
}
