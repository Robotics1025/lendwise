"use client";

import type { LimitPolicyView } from "@lendwise/api-types";
import { useCallback, useEffect, useState } from "react";

import { listLimitPolicies, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, money } from "@/lib/format";
import { isSeedPlaceholder, sortPolicies } from "@/lib/limits";
import { can } from "@/lib/roles";

import { VersionStatusChip } from "../Chips";
import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../StateViews";
import { PolicyEditor } from "./PolicyEditor";
import { PolicyPublishDialog } from "./PolicyPublishDialog";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; policies: LimitPolicyView[] };
type Action = { kind: "new" } | { kind: "edit"; policy: LimitPolicyView } | { kind: "publish"; policy: LimitPolicyView } | null;

/** The "placeholder" marker for the contract's seed values, which the client has not approved. */
export function PlaceholderChip() {
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip border border-warning bg-surface px-3 py-1 text-sm font-medium text-warning"
      data-testid="placeholder-chip"
    >
      <Icon name="triangle-alert" size={16} />
      Placeholder — needs client approval
    </span>
  );
}

/**
 * Limit policy versions (ADR 0007): levels, start level and default threshold. Product managers draft;
 * a product approver who did not author the version publishes it (maker-checker), which retires the
 * previously published version.
 */
export function LimitPolicies() {
  const me = useMe();
  const canDraft = can(me.roles, "draftLimitPolicies");
  const canApprove = can(me.roles, "approveLimitPolicies");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [action, setAction] = useState<Action>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listLimitPolicies();
    setLoad(result.ok ? { kind: "loaded", policies: sortPolicies(Array.isArray(result.data) ? result.data : []) } : { kind: "error", error: result });
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const policies = load.kind === "loaded" ? load.policies : [];
  const published = policies.find((p) => p.status === "published") ?? null;
  const done = (message: string) => {
    setNotice(message);
    void fetchAll();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Credit"
        title="Borrowing limits"
        lead="Each borrower's limit comes from the published limit policy: they start at the start level, move up one level after each on-time full repayment, and drop to the start level (frozen) after a default."
        actions={
          canDraft ? (
            <button type="button" className="btn-primary" onClick={() => setAction({ kind: "new" })}>
              <Icon name="plus" size={18} />
              New draft policy
            </button>
          ) : null
        }
      />

      <p className="notice-warning flex gap-2">
        <Icon name="triangle-alert" size={18} className="mt-0.5 shrink-0 text-warning" />
        <span>Limit values are lending policy. They stay drafts until the client approves them (ADR 0007).</span>
      </p>

      {notice ? (
        <p role="status" className="alert-success flex gap-2">
          <Icon name="circle-check" size={18} className="mt-0.5 shrink-0 text-brand-green-text" />
          {notice}
        </p>
      ) : null}

      {load.kind === "loading" ? <LoadingState label="Loading limit policies…" rows={4} /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchAll()} title="Couldn't load the limit policies" /> : null}
      {load.kind === "loaded" && policies.length === 0 ? (
        <EmptyState icon="trending-up" title="No limit policy yet">
          {canDraft ? "Draft the first policy to give borrowers a starting limit." : "A product manager drafts the first policy."}
        </EmptyState>
      ) : null}

      {load.kind === "loaded" && !published ? (
        <p className="notice-info flex gap-2" data-testid="limits-not-set-up">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-info" />
          <span>Borrowing limits aren&apos;t set up yet: no policy is published, so borrowers have no limit and applications are refused.</span>
        </p>
      ) : null}

      {policies.length > 0 ? (
        <ol className="space-y-4" aria-label="Limit policy versions, newest first">
          {policies.map((p) => (
            <li key={p.version}>
              <PolicyCard
                policy={p}
                meId={me.id}
                canDraft={canDraft}
                canApprove={canApprove}
                onEdit={() => setAction({ kind: "edit", policy: p })}
                onPublish={() => setAction({ kind: "publish", policy: p })}
              />
            </li>
          ))}
        </ol>
      ) : null}

      {action?.kind === "new" ? (
        <PolicyEditor open mode={{ kind: "new", from: published ?? policies[0] ?? null }} onClose={() => setAction(null)} onSaved={(v) => done(`Draft v${v.version} saved.`)} />
      ) : null}
      {action?.kind === "edit" ? (
        <PolicyEditor open mode={{ kind: "edit", policy: action.policy }} onClose={() => setAction(null)} onSaved={(v) => done(`Draft v${v.version} updated.`)} />
      ) : null}
      {action?.kind === "publish" ? (
        <PolicyPublishDialog
          policy={action.policy}
          open
          onClose={() => setAction(null)}
          onDone={(v) => done(`Policy v${v.version} published. The previous version was retired.`)}
        />
      ) : null}
    </div>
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
  const headingId = `policy-${policy.version}`;
  return (
    <article className="card" aria-labelledby={headingId} data-testid={`policy-${policy.version}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={headingId} className="card-title">
            Policy v{policy.version}
          </h2>
          <VersionStatusChip status={policy.status} />
          {isSeedPlaceholder(policy) ? <PlaceholderChip /> : null}
        </div>
        {draft ? (
          <div className="flex flex-wrap items-center gap-2">
            {canDraft && isAuthor ? (
              <button type="button" className="btn-outline btn-sm" onClick={onEdit}>
                <Icon name="pencil" size={16} />
                Edit draft
              </button>
            ) : null}
            {canApprove ? (
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={onPublish}
                disabled={isAuthor}
                aria-describedby={isAuthor ? `${headingId}-mc` : undefined}
              >
                Publish…
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {draft && canApprove && isAuthor ? (
        <p id={`${headingId}-mc`} className="mt-3 flex gap-2 text-sm text-text-muted">
          <Icon name="lock" size={16} className="mt-0.5 shrink-0" />
          Maker-checker: you drafted this version, so a different product approver must publish it.
        </p>
      ) : null}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[18rem] text-sm">
          <caption className="sr-only">Levels of policy v{policy.version}</caption>
          <thead>
            <tr className="border-b border-line text-left text-text-muted">
              <th scope="col" className="py-2 pr-3 font-medium">
                Level
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                Limit
              </th>
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">Notes</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {levels.map((l) => (
              <tr key={l.level} className="border-b border-line last:border-0">
                <td className="py-2 pr-3 font-semibold">{l.level}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{money(l.limit)}</td>
                <td className="py-2 text-text-muted">{l.level === policy.start_level ? "Start level" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="dl-label">Start level</dt>
          <dd>{policy.start_level}</dd>
        </div>
        <div>
          <dt className="dl-label">Default after</dt>
          <dd>{policy.default_after_days} days overdue</dd>
        </div>
        <div>
          <dt className="dl-label">Maker (author)</dt>
          <dd className="font-mono text-xs">{policy.author_id}</dd>
        </div>
        <div>
          <dt className="dl-label">Checker</dt>
          <dd className="font-mono text-xs">{policy.approver_id ?? "—"}</dd>
        </div>
        <div>
          <dt className="dl-label">Drafted on</dt>
          <dd>{formatDateTime(policy.created_at)}</dd>
        </div>
        <div>
          <dt className="dl-label">Published on</dt>
          <dd>{formatDateTime(policy.published_at)}</dd>
        </div>
      </dl>
    </article>
  );
}
