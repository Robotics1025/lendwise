"use client";

import type { ApplicationView, IdentityStatus, ReasonCode } from "@lendwise/api-types";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { getApplication, getBorrowerLimit, getIdentityReview, getReasonCodes, type ApiFailure } from "@/lib/client-api";
import { compareAmount } from "@/lib/limits";
import { formatDateTime, formatTerm, money } from "@/lib/format";
import { can } from "@/lib/roles";
import { isOpen, slaState } from "@/lib/sla";

import { ApplicationStatusChip, IdentityStatusChip, SlaChip } from "../Chips";
import { Icon } from "../Icon";
import { BorrowerLimitPanel, LimitsNotSetUp, type LimitLoad } from "../limits/BorrowerLimitPanel";
import { AssignDialog } from "../queue/AssignDialog";
import { useMe } from "../shell/MeContext";
import { ErrorState, LoadingState } from "../StateViews";
import { StatBlock, StatBlocks } from "../Stats";
import { Tabs } from "../Tabs";
import { ActivityList } from "./ActivityList";
import { ApplicantPanel } from "./ApplicantPanel";
import { DecisionNotice, DecisionPanel, type Notice } from "./DecisionPanel";
import { DecisionRecord } from "./DecisionRecord";
import { Fields } from "./Fields";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; app: ApplicationView };
type Identity = { kind: "loading" } | { kind: "known"; status: IdentityStatus } | { kind: "unknown" };

export function isDecided(app: ApplicationView): boolean {
  return !isOpen(app.status) || app.decision !== null;
}

/** The decision screen (plan C3): header, Overview / Applicant / Activity tabs and the decision panel. */
export function ApplicationReview({ applicationId }: { applicationId: string }) {
  const me = useMe();
  const canDecide = can(me.roles, "decideApplications");
  const canSeeLimit = can(me.roles, "borrowerLimits");
  const [limit, setLimit] = useState<LimitLoad>({ kind: "loading" });
  const tabsRef = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [codes, setCodes] = useState<ReasonCode[] | ApiFailure | null>(null);
  const [identity, setIdentity] = useState<Identity>({ kind: "loading" });
  const [tab, setTab] = useState("overview");
  const [assigning, setAssigning] = useState(false);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);

  const fetchApp = useCallback(async () => {
    const result = await getApplication(applicationId);
    setLoad(result.ok ? { kind: "loaded", app: result.data } : { kind: "error", error: result });
    if (result.ok) setVersion((v) => v + 1);
    return result;
  }, [applicationId]);

  const fetchCodes = useCallback(async () => {
    const result = await getReasonCodes();
    setCodes(result.ok ? result.data : result);
  }, []);

  const borrowerId = load.kind === "loaded" ? load.app.borrower_id : null;
  const fetchIdentity = useCallback(async () => {
    if (!borrowerId) return;
    setIdentity({ kind: "loading" });
    const result = await getIdentityReview(borrowerId);
    if (result.ok) setIdentity({ kind: "known", status: result.data.status });
    else if (result.status === 404) setIdentity({ kind: "known", status: "not_started" });
    else setIdentity({ kind: "unknown" });
  }, [borrowerId]);

  useEffect(() => {
    void fetchApp();
    void fetchCodes();
  }, [fetchApp, fetchCodes]);

  useEffect(() => {
    void fetchIdentity();
  }, [fetchIdentity]);

  /** `quiet`: refresh in place (after an adjustment) without a loading flash that would drop the panel's notice. */
  const fetchLimit = useCallback(async (quiet = false) => {
    if (!borrowerId || !canSeeLimit) return;
    if (!quiet) setLimit({ kind: "loading" });
    const result = await getBorrowerLimit(borrowerId);
    if (result.ok) setLimit({ kind: "loaded", limit: result.data });
    else if (result.status === 404) setLimit({ kind: "empty" });
    else if (result.code === "limit_policy_missing") setLimit({ kind: "not_set_up" });
    else setLimit({ kind: "error", error: result });
  }, [borrowerId, canSeeLimit]);

  useEffect(() => {
    void fetchLimit();
  }, [fetchLimit]);

  function openLimitPanel() {
    setTab("limit");
    requestAnimationFrame(() => {
      tabsRef.current?.scrollIntoView({ block: "start" });
      tabsRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    });
  }

  if (load.kind === "loading") return <LoadingState label="Loading application…" rows={5} />;
  if (load.kind === "error") {
    return (
      <div className="space-y-4">
        <h1 className="page-title">
          Application <span className="font-mono">{applicationId}</span>
        </h1>
        <ErrorState error={load.error} onRetry={() => void fetchApp()} title="Couldn't load this application" />
        <Link href="/applications" className="link inline-flex min-h-11 items-center">
          Back to applications
        </Link>
      </div>
    );
  }

  const app = load.app;
  const reasonCodes = Array.isArray(codes) ? codes : [];
  const sla = isOpen(app.status) ? slaState(app.sla_due_at, new Date()) : null;
  const decided = isDecided(app);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/applications" className="link mb-2 inline-flex min-h-11 items-center gap-1 text-sm">
          <Icon name="arrow-left" size={16} />
          Applications
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="page-title">
              Application <span className="break-all font-mono">{app.id}</span>
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <ApplicationStatusChip status={app.status} />
              {identity.kind === "known" ? (
                <Link href={`/id-checks/${encodeURIComponent(app.borrower_id)}`} className="rounded-chip">
                  <span className="sr-only">Borrower identity: </span>
                  <IdentityStatusChip status={identity.status} />
                  <span className="sr-only"> (open ID check)</span>
                </Link>
              ) : identity.kind === "loading" ? (
                <span className="text-sm text-text-muted">Checking identity…</span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-sm text-text-muted">
                  <Icon name="circle-alert" size={16} />
                  Identity status unavailable
                  <button type="button" className="link min-h-11" onClick={() => void fetchIdentity()}>
                    Retry
                  </button>
                </span>
              )}
              {sla ? <SlaChip state={sla} /> : null}
            </div>
          </div>
          {canDecide && isOpen(app.status) ? (
            <button type="button" className="btn-outline btn-sm self-start" onClick={() => setAssigning(true)}>
              <Icon name="user-plus" size={16} />
              {app.assignee_id === me.id ? "Reassign" : "Assign"}
            </button>
          ) : null}
        </div>
      </div>

      <StatBlocks label="Application figures" columns={canSeeLimit ? 5 : 4}>
        <StatBlock colour="navy" icon="banknote" label="Amount requested" value={<span data-money>{money(app.amount)}</span>} />
        {canSeeLimit ? (
          <StatBlock
            colour="green"
            icon="trending-up"
            label={limit.kind === "loaded" && limit.limit.level !== null ? `Borrower limit · level ${limit.limit.level}` : "Borrower limit"}
            value={
              <span data-testid="review-limit">
                {limit.kind === "loaded"
                  ? `${money(limit.limit.limit)}${limit.limit.status === "frozen" ? " (frozen)" : limit.limit.source === "manual" ? " (manual)" : ""}`
                  : limit.kind === "loading"
                    ? "…"
                    : limit.kind === "empty"
                      ? "None yet"
                      : limit.kind === "not_set_up"
                        ? "Not set up"
                      : "Unavailable"}
              </span>
            }
          />
        ) : null}
        <StatBlock colour="blue" icon="calendar-check" label="Term" value={formatTerm(app.term, app.term_unit)} />
        <StatBlock colour="navy" icon="package" label="Product" value={`${app.product_id} v${app.product_version}`} />
        <StatBlock colour="coral" icon="user" label="Assignee" value={app.assignee_id ? (app.assignee_id === me.id ? "You" : app.assignee_id) : "Unassigned"} />
      </StatBlocks>

      {canSeeLimit ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="limit-strip">
          {limit.kind === "loaded" && compareAmount(app.amount, limit.limit.limit) > 0 ? (
            <p className="notice-warning flex gap-2" data-testid="above-limit">
              <Icon name="triangle-alert" size={18} className="mt-0.5 shrink-0 text-warning" />
              The amount requested is above this borrower&apos;s current limit of {money(limit.limit.limit)}.
            </p>
          ) : null}
          {limit.kind === "not_set_up" ? <LimitsNotSetUp /> : null}
          {limit.kind === "loaded" && limit.limit.status === "frozen" ? (
            <p className="notice-warning flex gap-2">
              <Icon name="lock" size={18} className="mt-0.5 shrink-0 text-warning" />
              This borrower&apos;s borrowing is frozen.
            </p>
          ) : null}
          <button type="button" className="link inline-flex min-h-11 items-center gap-1 text-sm font-semibold" onClick={openLimitPanel}>
            View borrowing limit and history
            <Icon name="arrow-right" size={16} />
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="card min-w-0" ref={tabsRef}>
          <Tabs
            label="Application sections"
            active={tab}
            onChange={setTab}
            tabs={[
              { id: "overview", label: "Overview" },
              { id: "applicant", label: "Applicant" },
              { id: "activity", label: "Activity" },
              ...(canSeeLimit ? [{ id: "limit", label: "Borrowing limit" }] : []),
            ]}
          >
            {tab === "overview" ? (
              <Fields
                rows={[
                  ["Amount requested", <span key="a" className="font-semibold tabular-nums">{money(app.amount)}</span>],
                  ["Term", formatTerm(app.term, app.term_unit)],
                  ["Product", <span key="p"><span className="font-mono">{app.product_id}</span> · version {app.product_version}</span>],
                  ["Borrower account", <span key="b" className="font-mono">{app.borrower_id}</span>],
                  ["Submitted", <time key="s" dateTime={app.submitted_at}>{formatDateTime(app.submitted_at)}</time>],
                  ["SLA due", <time key="d" dateTime={app.sla_due_at}>{formatDateTime(app.sla_due_at)}</time>],
                  ["Assignee", app.assignee_id ? (app.assignee_id === me.id ? "You" : <span key="as" className="font-mono">{app.assignee_id}</span>) : "Unassigned"],
                ]}
              />
            ) : tab === "applicant" ? (
              <ApplicantPanel applicant={app.applicant} />
            ) : tab === "limit" ? (
              <BorrowerLimitPanel borrowerId={app.borrower_id} load={limit} onRetry={() => void fetchLimit()} onAdjusted={() => void fetchLimit(true)} />
            ) : (
              <ActivityList applicationId={app.id} version={version} />
            )}
          </Tabs>
        </div>

        <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <DecisionNotice notice={notice} />
          {decided && app.decision ? <DecisionRecord decision={app.decision} offer={app.offer} codes={reasonCodes} /> : null}
          {decided && !app.decision ? (
            <section className="card">
              <h2 className="card-title">Decided</h2>
              <p>This application is {app.status.replace("_", " ")}, but no decision record was returned.</p>
            </section>
          ) : null}
          {!decided && canDecide && codes && !Array.isArray(codes) ? <ErrorState error={codes} onRetry={() => void fetchCodes()} title="Couldn't load the reason codes" /> : null}
          {!decided && canDecide && codes === null ? <LoadingState label="Loading reason codes…" rows={3} /> : null}
          {!decided && canDecide && Array.isArray(codes) ? (
            <DecisionPanel
              app={app}
              codes={codes}
              identity={identity.kind === "known" ? identity.status : null}
              onDecided={(next) => {
                setLoad({ kind: "loaded", app: next });
                setVersion((v) => v + 1);
              }}
              refetch={fetchApp}
              onIdentityStale={() => void fetchIdentity()}
              notify={setNotice}
            />
          ) : null}
          {!decided && !canDecide ? (
            <p className="notice-info flex gap-2">
              <Icon name="eye" size={18} className="mt-0.5 shrink-0 text-info" />
              Read-only: your role can view applications but not decide them.
            </p>
          ) : null}
        </div>
      </div>

      <AssignDialog
        open={assigning}
        applicationIds={[app.id]}
        onClose={() => setAssigning(false)}
        onAssigned={(updated) => {
          setLoad({ kind: "loaded", app: updated[0] });
          setVersion((v) => v + 1);
        }}
      />
    </div>
  );
}
