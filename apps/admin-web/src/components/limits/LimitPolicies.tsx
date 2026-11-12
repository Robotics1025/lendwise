"use client";

import type { LimitPolicyView } from "@lendwise/api-types";
import { Info, Lock, Pencil, Plus, TrendingUp, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { DetailCard, DetailList } from "@/components/app/DetailLayout";
import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { versionStatus } from "@/components/products/Products";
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
 * Settings › Borrowing limits (ADR 0007): the limit policy versions, newest first. Customers start
 * at the start level, move up one level after each loan repaid in full and on time, and drop to
 * the start level (frozen) after a default. Product managers draft; a product approver who did not
 * draft the version publishes it (maker-checker), which retires the published one.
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
        title="Borrowing limits"
        description="How much each customer can borrow. Customers start at the start level, move up a level each time they repay on time, and drop back after a default."
        actions={
          canDraft ? (
            <Button onClick={() => setAction({ kind: "edit", mode: { kind: "new", from: published ?? policies[0] ?? null } })}>
              <Plus aria-hidden="true" />
              New draft policy
            </Button>
          ) : null
        }
      />

      <div className="grid gap-6">
        <Alert variant="warning" role="note">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>Limit values are lending policy. They stay drafts until the client approves them (ADR 0007).</AlertDescription>
        </Alert>

        {load.kind === "loading" ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">Loading the limit policies</span>
            <Skeleton className="h-64 rounded-2xl" />
          </div>
        ) : null}
        {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchAll()} title="Couldn't load the limit policies" /> : null}
        {load.kind === "loaded" && policies.length === 0 ? (
          <EmptyState icon={TrendingUp} title="No limit policy yet" description={canDraft ? "Draft the first policy to give customers a starting limit." : "A product manager drafts the first policy."} />
        ) : null}
        {load.kind === "loaded" && !published ? (
          <Alert variant="info" role="note" data-testid="limits-not-set-up">
            <Info aria-hidden="true" />
            <AlertDescription>Borrowing limits aren&apos;t set up yet: no policy is published, so customers have no limit and applications are refused.</AlertDescription>
          </Alert>
        ) : null}

        {policies.length > 0 ? (
          <ol className="grid gap-4" aria-label="Limit policy versions, newest first">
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

function PolicyCard({ policy, meId, canDraft, canApprove, onEdit, onPublish }: { policy: LimitPolicyView; meId: string; canDraft: boolean; canApprove: boolean; onEdit: () => void; onPublish: () => void }) {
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
        title={`Policy version ${policy.version}`}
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
              Maker-checker: you drafted this version, so a different product approver must publish it.
            </p>
          ) : null}
          <div className="overflow-x-auto rounded-xl border border-border">
            <Table>
              <TableCaption className="sr-only">Levels of policy version {policy.version}</TableCaption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4 text-xs text-muted-foreground">Level</TableHead>
                  <TableHead className="px-4 text-right text-xs text-muted-foreground">Can borrow up to</TableHead>
                  <TableHead className="px-4 text-xs text-muted-foreground">
                    <span className="sr-only">Notes</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {levels.map((l) => (
                  <TableRow key={l.level}>
                    <TableCell className="px-4 font-medium">Level {l.level}</TableCell>
                    <TableCell className="px-4 text-right font-semibold tabular-nums">{money(l.limit)}</TableCell>
                    <TableCell className="px-4">{l.level === policy.start_level ? <StatusBadge tone="info" label="Start level" /> : null}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DetailList
            className="lg:grid-cols-3"
            items={[
              { label: "Start level", value: `Level ${policy.start_level}` },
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
