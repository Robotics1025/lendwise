"use client";

import type { LimitPolicyView } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { Info, Lock, Pencil, Plus, TrendingUp, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { DataTable } from "@/components/app/DataTable";
import { DetailCard, DetailList } from "@/components/app/DetailLayout";
import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge, type StatusTone } from "@/components/app/StatusBadge";
import { useMe } from "@/components/shell/MeContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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

type Level = LimitPolicyView["levels"][number];

/** What a 4-week loan of the whole limit costs at this level: flat interest for 28 days plus the fee. Display only. */
function fourWeekCost(l: Level): string | null {
  if (!l.monthly_interest_rate || l.fee_percent == null) return null;
  const amount = Number(l.limit);
  const interest = Math.round((amount * Number(l.monthly_interest_rate) * 28) / 30 / 100);
  const fee = Math.round((amount * Number(l.fee_percent)) / 100);
  return money(String(interest + fee));
}

function levelColumns(startLevel: number): ColumnDef<Level, unknown>[] {
  return [
    {
      id: "level",
      header: "Level",
      accessorFn: (l) => l.level,
      cell: ({ row }) => (
        <span className="flex items-center gap-2.5">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-accent text-sm font-bold text-accent-foreground tabular-nums">
            {row.original.level}
          </span>
          <span className="font-medium text-foreground">Level {row.original.level}</span>
          {row.original.level === startLevel ? <StatusBadge tone="info" label="Start" /> : null}
        </span>
      ),
    },
    {
      id: "limit",
      header: "Can borrow up to",
      accessorFn: (l) => Number(l.limit),
      meta: { className: "text-right" },
      cell: ({ row }) => (
        <span className="font-semibold text-foreground tabular-nums" data-money>
          {money(row.original.limit)}
        </span>
      ),
    },
    {
      id: "rate",
      header: "Interest a month",
      accessorFn: (l) => Number(l.monthly_interest_rate ?? -1),
      meta: { className: "text-right" },
      cell: ({ row }) => <span className="tabular-nums">{pct(row.original.monthly_interest_rate)}</span>,
    },
    {
      id: "fee",
      header: "Fee",
      accessorFn: (l) => Number(l.fee_percent ?? -1),
      meta: { className: "text-right" },
      cell: ({ row }) => <span className="tabular-nums">{pct(row.original.fee_percent)}</span>,
    },
    {
      id: "late",
      header: "Late fee",
      accessorFn: (l) => Number(l.late_fee_percent ?? 0),
      meta: { className: "text-right" },
      cell: ({ row }) => (
        <span className="tabular-nums" title="Of a missed weekly payment, charged once">
          {pct(row.original.late_fee_percent ?? "0")}
        </span>
      ),
    },
    {
      id: "example",
      header: "4 weeks at the limit costs",
      enableSorting: false,
      meta: { className: "hidden text-right md:table-cell" },
      cell: ({ row }) => {
        const cost = fourWeekCost(row.original);
        return cost ? (
          <span className="text-muted-foreground tabular-nums" data-money>
            {cost}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
  ];
}

const EARLIER_COLUMNS: ColumnDef<LimitPolicyView, unknown>[] = [
  { id: "version", header: "Version", accessorFn: (p) => p.version, cell: ({ row }) => <span className="font-medium text-foreground">Version {row.original.version}</span> },
  {
    id: "levels",
    header: "Levels",
    enableSorting: false,
    cell: ({ row }) => {
      const ls = row.original.levels;
      const top = ls.reduce((m, l) => (Number(l.limit) > Number(m.limit) ? l : m), ls[0]!);
      const rates = [...new Set(ls.map((l) => l.monthly_interest_rate).filter(Boolean))].map((r) => pct(r));
      return (
        <span className="text-sm text-muted-foreground">
          {ls.length} levels · up to {money(top.limit)}
          {rates.length ? ` · ${rates.join(" – ")} a month` : ""}
        </span>
      );
    },
  },
  { id: "author", header: "Made by", accessorFn: (p) => p.author_id, cell: ({ row }) => <span className="font-mono text-xs">{row.original.author_id}</span> },
  { id: "approver", header: "Checked by", accessorFn: (p) => p.approver_id ?? "", cell: ({ row }) => <span className="font-mono text-xs">{row.original.approver_id ?? "—"}</span> },
  {
    id: "published",
    header: "Was live from",
    accessorFn: (p) => p.published_at ?? "",
    cell: ({ row }) => <span className="text-sm text-muted-foreground">{formatDateTime(row.original.published_at)}</span>,
  },
];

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
  const current = policies.filter((p) => p.status !== "retired");
  const earlier = policies.filter((p) => p.status === "retired");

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

        {current.length > 0 ? (
          <ol className="grid gap-4" aria-label="Level versions, newest first">
            {current.map((p) => (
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
        {earlier.length > 0 ? (
          <DataTable
            title="Earlier versions"
            description="Levels and prices that were live before. Loans taken under them keep their price."
            caption="Earlier level versions"
            columns={EARLIER_COLUMNS}
            data={earlier}
            getRowId={(p) => String(p.version)}
            viewOptions={false}
            paging={{ mode: "client", pageSize: 10 }}
          />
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
          <DataTable
            caption={`Levels of version ${policy.version}`}
            columns={levelColumns(policy.start_level)}
            data={levels}
            getRowId={(l) => String(l.level)}
            viewOptions={false}
            pagination={false}
          />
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
