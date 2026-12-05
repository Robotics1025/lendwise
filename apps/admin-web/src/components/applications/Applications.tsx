"use client";

import type { ApplicationView, OriginationMetrics } from "@lendwise/api-types";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useMe } from "@/components/shell/MeContext";
import { useBorrowerNames } from "@/components/useBorrowerNames";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { KpiCard, PageHeading, Person, StatusPill, type Pill } from "@/components/ui/kit";
import { RowMenu } from "@/components/ui/RowMenu";
import { getMetrics, listApplications, type ApiFailure } from "@/lib/client-api";
import { dayText, plainMoney } from "@/lib/money";
import { can } from "@/lib/roles";
import type { LoanView } from "@/lib/servicing";
import { listLoans } from "@/lib/servicing-api";
import { applicationPill } from "@/lib/status";

import { ActivityDrawer, ConfirmDecision, DetailsDrawer, ReviewModal, appRef } from "./ApplicationPanels";

type Row = ApplicationView & { name: string; pill: Pill };
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: ApplicationView[]; next: string | null };
type Panel = { kind: "details" | "activity" | "review" | "approve" | "reject"; id: string } | null;

const PAGE = 100;
const isPending = (a: ApplicationView) => a.status === "submitted" || a.status === "in_review";

/** Figma "LendWise / Loan applications". */
export function Applications({ openId, delayed }: { openId?: string; delayed?: boolean }) {
  const me = useMe();
  const decides = can(me.roles, "decideApplications");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [metrics, setMetrics] = useState<OriginationMetrics | null | "error">(null);
  const [loans, setLoans] = useState<Map<string, LoanView>>(new Map());
  const [panel, setPanel] = useState<Panel>(openId ? { kind: "details", id: openId } : null);
  const [busyMore, setBusyMore] = useState(false);

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const r = await listApplications({ limit: PAGE });
    setLoad(r.ok ? { kind: "loaded", items: r.data.items, next: r.data.next_cursor } : { kind: "error", error: r });
  }, []);
  useEffect(() => {
    void fetchFirst();
    void getMetrics().then((r) => setMetrics(r.ok ? r.data : "error"));
    void listLoans({ limit: 200 }).then((r) => r.ok && Array.isArray(r.data) && setLoans(new Map(r.data.map((l) => [l.id, l]))));
  }, [fetchFirst]);

  const items = useMemo(() => (load.kind === "loaded" ? load.items : []), [load]);
  const names = useBorrowerNames(items.map((a) => a.borrower_id));
  const rows = useMemo<Row[]>(() => items.map((a) => ({ ...a, name: names[a.borrower_id] ?? "Customer", pill: applicationPill(a.status, loans.get(a.id)) })), [items, names, loans]);
  const current = panel ? rows.find((r) => r.id === panel.id) : undefined;

  async function more() {
    if (load.kind !== "loaded" || !load.next) return;
    setBusyMore(true);
    const r = await listApplications({ limit: PAGE, cursor: load.next });
    setBusyMore(false);
    if (r.ok) setLoad({ kind: "loaded", items: [...load.items, ...r.data.items], next: r.data.next_cursor });
  }

  const columns: Column<Row>[] = [
    { id: "applicant", header: "Applicant", sort: (a) => a.name.toLowerCase(), cell: (a) => <Person name={a.name} detail={appRef(a.id).slice(1)} /> },
    { id: "amount", header: "Amount (UGX)", sort: (a) => Number(a.amount), cell: (a) => <span className="tabular-nums">{plainMoney(a.amount)}</span> },
    { id: "date", header: "Date applied", sort: (a) => a.submitted_at, className: "whitespace-nowrap", cell: (a) => dayText(a.submitted_at) },
    { id: "status", header: "Status", sort: (a) => a.pill.label, cell: (a) => <StatusPill status={a.pill} /> },
    {
      id: "actions",
      header: "Actions",
      className: "w-24 text-center",
      cell: (a) => (
        <RowMenu
          label={a.name}
          items={[
            ...(decides && isPending(a) ? [{ label: "Review application", icon: "tick-circle" as const, onSelect: () => setPanel({ kind: "review", id: a.id }) }] : []),
            { label: "View details", icon: "document-text", onSelect: () => setPanel({ kind: "details", id: a.id }) },
            { label: "View activity", icon: "chart-2", onSelect: () => setPanel({ kind: "activity", id: a.id }) },
          ]}
        />
      ),
    },
  ];

  const m = metrics && metrics !== "error" ? metrics : null;
  const kpi = (v: string | number | null | undefined) => (metrics === "error" ? "—" : m ? String(v ?? "—") : null);
  const approval = m?.approval_rate_30d != null ? `${Math.round(Number(m.approval_rate_30d) * (Number(m.approval_rate_30d) <= 1 ? 100 : 1))}%` : "—";

  return (
    <>
      <PageHeading title="Loan applications" description="Review and manage customer loan requests." />
      <section aria-label="Applications at a glance" className="mb-8 grid gap-6 sm:grid-cols-3">
        <KpiCard featured icon="document-text" label="Open applications" value={kpi(m?.open_applications)} />
        <KpiCard icon="clock" label="Delayed applications" value={kpi(m?.sla_breaches)} />
        <KpiCard icon="tick-circle" label="Approval rate (30 days)" value={m ? approval : kpi(null)} />
      </section>
      <DataTable<Row>
        label="Loan applications"
        noun={["application", "applications"]}
        columns={columns}
        rows={delayed ? rows.filter((a) => isPending(a) && new Date(a.sla_due_at) < new Date()) : rows}
        rowKey={(a) => a.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchFirst()}
        onRowClick={(a) => setPanel({ kind: "details", id: a.id })}
        more={load.kind === "loaded" && !!load.next}
        search={{ placeholder: "Search name or application ID...", text: (a) => `${a.name} ${a.id} ${appRef(a.id)}` }}
        dates={{ title: "Submission date", get: (a) => a.submitted_at }}
        filter={{
          title: "Application status",
          description: "Find the loan applications you're looking for.",
          get: (a) => a.pill.label,
          options: [
            { value: "Pending review", label: "Pending review", icon: "document-text" },
            { value: "Offer sent", label: "Offer sent", icon: "receipt-2" },
            { value: "Disbursing", label: "Disbursing", icon: "money-send" },
            { value: "Disbursed", label: "Disbursed", icon: "tick-circle" },
            { value: "Rejected", label: "Rejected", icon: "close-circle" },
            { value: "Offer expired", label: "Offer expired", icon: "money-time" },
            { value: "On hold", label: "On hold", icon: "money-time" },
            { value: "Disbursement failed", label: "Disbursement failed", icon: "warning-2" },
          ],
          toggle: { label: "Delayed applications", hint: "Past their review deadline", icon: "clock", test: (a) => isPending(a) && new Date(a.sla_due_at) < new Date() },
        }}
        empty={{ icon: "document-text", title: "No applications yet", description: "New loan applications will appear here." }}
        footer={
          load.kind === "loaded" && load.next ? (
            <button type="button" disabled={busyMore} onClick={() => void more()} className="self-center text-sm font-medium text-brand disabled:opacity-50">
              {busyMore ? "Loading…" : "Load older applications"}
            </button>
          ) : null
        }
      />
      {current && panel?.kind === "details" ? (
        <DetailsDrawer
          a={current}
          name={current.name}
          status={current.pill}
          canReview={decides && isPending(current)}
          onReview={() => setPanel({ kind: "review", id: current.id })}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {current && panel?.kind === "activity" ? <ActivityDrawer a={current} onClose={() => setPanel(null)} /> : null}
      {current && panel?.kind === "review" ? (
        <ReviewModal
          a={current}
          name={current.name}
          onClose={() => setPanel(null)}
          onApprove={() => setPanel({ kind: "approve", id: current.id })}
          onReject={() => setPanel({ kind: "reject", id: current.id })}
        />
      ) : null}
      {current && (panel?.kind === "approve" || panel?.kind === "reject") ? (
        <ConfirmDecision
          a={current}
          name={current.name}
          outcome={panel.kind}
          onBack={() => setPanel({ kind: "review", id: current.id })}
          onDone={(next) => {
            setLoad((l) => (l.kind === "loaded" ? { ...l, items: l.items.map((x) => (x.id === next.id ? next : x)) } : l));
            setPanel({ kind: "details", id: next.id });
            void getMetrics().then((r) => r.ok && setMetrics(r.data));
          }}
        />
      ) : null}
    </>
  );
}
