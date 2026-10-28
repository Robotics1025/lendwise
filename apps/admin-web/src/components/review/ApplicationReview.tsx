"use client";

import type { ApplicationView, IdentityStatus, ReasonCode } from "@lendwise/api-types";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getApplication, getIdentityReview, getReasonCodes, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatTerm, money } from "@/lib/format";
import { can } from "@/lib/roles";
import { isOpen, slaState } from "@/lib/sla";

import { ApplicationStatusChip, IdentityStatusChip, SlaChip } from "../Chips";
import { Icon } from "../Icon";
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

      <StatBlocks label="Application figures">
        <StatBlock colour="navy" icon="banknote" label="Amount requested" value={<span data-money>{money(app.amount)}</span>} />
        <StatBlock colour="green" icon="calendar-check" label="Term" value={formatTerm(app.term, app.term_unit)} />
        <StatBlock colour="blue" icon="package" label="Product" value={`${app.product_id} v${app.product_version}`} />
        <StatBlock colour="coral" icon="user" label="Assignee" value={app.assignee_id ? (app.assignee_id === me.id ? "You" : app.assignee_id) : "Unassigned"} />
      </StatBlocks>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="card min-w-0">
          <Tabs
            label="Application sections"
            active={tab}
            onChange={setTab}
            tabs={[
              { id: "overview", label: "Overview" },
              { id: "applicant", label: "Applicant" },
              { id: "activity", label: "Activity" },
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
