"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, money } from "@/lib/format";
import {
  METHOD_LABELS,
  PAYMENT_KINDS,
  PAYMENT_KIND_LABELS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_LABELS,
  canReadCustomers,
  canReconcile,
  isOpenPayment,
  methodOf,
  reasonText,
  shortId,
  type PaymentKind,
  type PaymentMethodKind,
  type PaymentStatus,
  type StaffPaymentView,
} from "@/lib/servicing";
import { listPayments } from "@/lib/servicing-api";

import { BorrowerLink, useBorrowerNames } from "../BorrowerName";
import { FilterBar, FilterSelect } from "../FilterBar";
import { Icon } from "../Icon";
import { OperationsDialog, type OpsCommand, type OpsOutcome } from "../loans/OperationsDialog";
import { MetricCard, MetricRow } from "../MetricCard";
import { KindTag, MethodTag, PaymentStatusChip } from "../ServicingChips";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";

const PAGE = 50;
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: StaffPaymentView[]; next: number | null };

/** Every payout and repayment attempt across loans, newest first (staff). */
export function PaymentList({ initialKind = "" }: { initialKind?: PaymentKind | "" }) {
  const me = useMe();
  const mayReconcile = canReconcile(me.roles);
  const canOpenCustomers = canReadCustomers(me.roles);
  const [kind, setKind] = useState<PaymentKind | "">(initialKind);
  const [status, setStatus] = useState<PaymentStatus | "">("");
  const [method, setMethod] = useState<PaymentMethodKind | "">("");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [command, setCommand] = useState<OpsCommand | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listPayments({ kind, status, limit: PAGE });
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_offset } : { kind: "error", error: result });
  }, [kind, status]);

  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || load.next === null) return;
    setMore({ busy: true, error: null });
    const result = await listPayments({ kind, status, limit: PAGE, offset: load.next });
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_offset });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  // The API filters kind and status; method is filtered here over the loaded rows.
  const rows = useMemo(() => (load.kind === "loaded" ? load.items.filter((p) => !method || methodOf(p) === method) : []), [load, method]);
  const names = useBorrowerNames(
    rows.slice(0, 25).map((p) => p.borrower_id),
    canOpenCustomers,
  );

  function onDone(outcome: OpsOutcome) {
    setCommand(null);
    setNotice(outcome.message);
    const updated = outcome.detail?.payments ?? [];
    if (load.kind === "loaded" && updated.length) {
      const byId = new Map(updated.map((p) => [p.id, p]));
      setLoad({ ...load, items: load.items.map((p) => ({ ...p, ...(byId.get(p.id) ?? {}) })) });
    }
  }

  const count = (s: PaymentStatus) => (load.kind === "loaded" ? load.items.filter((p) => p.status === s).length : 0);
  const filtered = kind !== "" || status !== "" || method !== "";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Payments</h1>
        <p className="page-lead text-sm">Every payout and repayment attempt, newest first, with the provider&apos;s latest answer.</p>
      </div>

      {load.kind === "loaded" && !filtered ? (
        <MetricRow label="Loaded payments by status">
          <MetricCard index={0} icon="hourglass" tone="info" label="Waiting on provider" value={count("pending")} hint="In the loaded rows" onSelect={() => setStatus("pending")} />
          <MetricCard index={1} icon="circle-help" tone="pending" label="Unknown, check again" value={count("unknown")} hint="Timeouts to reconcile" onSelect={() => setStatus("unknown")} />
          <MetricCard index={2} icon="circle-x" tone="problem" label="Failed" value={count("failed")} hint="In the loaded rows" onSelect={() => setStatus("failed")} />
          <MetricCard index={3} icon="circle-check" tone="good" label="Succeeded" value={count("succeeded")} hint="In the loaded rows" onSelect={() => setStatus("succeeded")} />
        </MetricRow>
      ) : null}

      <FilterBar label="Payment filters">
        <FilterSelect label="Kind" value={kind} onChange={setKind} options={[{ value: "", label: "Payouts and repayments" }, ...PAYMENT_KINDS.map((k) => ({ value: k, label: PAYMENT_KIND_LABELS[k] }))]} />
        <FilterSelect label="Status" value={status} onChange={setStatus} options={[{ value: "", label: "Any status" }, ...PAYMENT_STATUSES.map((s) => ({ value: s, label: PAYMENT_STATUS_LABELS[s] }))]} />
        <FilterSelect label="Method" value={method} onChange={setMethod} options={[{ value: "", label: "Any method" }, ...PAYMENT_METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m] }))]} />
        {filtered ? (
          <button
            type="button"
            className="btn-ghost btn-sm sm:ml-auto"
            onClick={() => {
              setKind("");
              setStatus("");
              setMethod("");
            }}
          >
            <Icon name="x" size={16} />
            Clear filters
          </button>
        ) : null}
      </FilterBar>

      <div role="status" className={notice ? "alert-success flex items-center gap-2" : "sr-only"}>
        {notice ? <Icon name="circle-check" size={18} className="text-brand-green-text" /> : null}
        {notice}
      </div>

      {load.kind === "loading" ? <LoadingState label="Loading payments…" /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load payments" /> : null}
      {load.kind === "loaded" && rows.length === 0 ? (
        <EmptyState icon="banknote" title={filtered ? "No payment matches these filters" : "No payments yet"}>
          {filtered ? (method && load.next !== null ? "The method filter covers loaded rows only. Load more or clear it." : "Clear a filter to see more.") : "Payouts and repayments appear here as soon as they are attempted."}
        </EmptyState>
      ) : null}

      {load.kind === "loaded" && rows.length > 0 ? (
        <div className="md:overflow-hidden md:rounded-[6px] md:border md:border-line md:bg-surface">
          <div className="md:overflow-x-auto">
            <table className="rtable w-full border-collapse text-sm">
              <caption className="sr-only">Payments</caption>
              <thead>
                <tr>
                  <th scope="col" className="th">When | Kind</th>
                  <th scope="col" className="th">Loan | Borrower</th>
                  <th scope="col" className="th text-right">Amount</th>
                  <th scope="col" className="th">Method | Number</th>
                  <th scope="col" className="th">Provider status</th>
                  {mayReconcile ? <th scope="col" className="th"><span className="sr-only">Actions</span></th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const m = methodOf(p);
                  const reason = reasonText(p.reason);
                  return (
                    <tr key={p.id} className="transition-colors md:hover:bg-surface-raised" data-testid={`payment-row-${p.id}`}>
                      <td className="td" data-label="When">
                        <span className="flex flex-col items-end gap-0.5 md:items-start">
                          <time dateTime={p.created_at}>{formatDateTime(p.created_at)}</time>
                          <KindTag kind={p.kind} />
                        </span>
                      </td>
                      <td className="td" data-label="Loan">
                        <span className="flex flex-col items-end gap-0.5 md:items-start">
                          <Link href={`/loans/${encodeURIComponent(p.loan_id)}`} title={p.loan_id} className="font-mono font-bold text-text hover:underline">
                            {shortId(p.loan_id)}
                            <span className="sr-only"> (open loan {p.loan_id})</span>
                          </Link>
                          <BorrowerLink id={p.borrower_id} name={names[p.borrower_id]} canOpen={canOpenCustomers} />
                        </span>
                      </td>
                      <td className="td font-semibold tabular-nums md:text-right" data-label="Amount" data-money>
                        {money(p.amount)}
                      </td>
                      <td className="td" data-label="Method">
                        <span className="flex flex-col items-end gap-1 md:items-start">
                          <MethodTag method={m} />
                          {p.msisdn ? <span className="font-mono text-xs">{p.msisdn}</span> : null}
                        </span>
                      </td>
                      <td className="td" data-label="Status">
                        <span className="flex flex-col items-end gap-1 md:items-start">
                          <PaymentStatusChip status={p.status} />
                          {reason ? <span className="max-w-64 text-xs text-text-muted">{reason}</span> : null}
                        </span>
                      </td>
                      {mayReconcile ? (
                        <td className="td" data-label="Action">
                          {isOpenPayment(p.status) ? (
                            <button type="button" className="btn-outline btn-sm" onClick={() => setCommand({ kind: "reconcile", loanId: p.loan_id, paymentId: p.id, paymentKind: p.kind, amount: p.amount })}>
                              <Icon name="refresh-cw" size={16} />
                              Check again
                              <span className="sr-only"> ({p.kind} {p.id})</span>
                            </button>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaymentFooter shown={rows.length} loaded={load.items.length} hasMore={load.next !== null} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
        </div>
      ) : null}

      <OperationsDialog command={command} onClose={() => setCommand(null)} onDone={onDone} />
    </div>
  );
}

function PaymentFooter({ shown, loaded, hasMore, busy, error, onMore }: { shown: number; loaded: number; hasMore: boolean; busy: boolean; error: ApiFailure | null; onMore: () => void }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line px-1 pt-4 sm:flex-row sm:items-center sm:justify-between md:px-4 md:pb-4">
      <p className="text-sm text-text-muted" aria-live="polite">
        Showing <strong className="text-text">{shown}</strong>
        {shown !== loaded ? ` of ${loaded} loaded` : hasMore ? " so far" : ` of ${loaded}`}
      </p>
      {error ? <ErrorState error={error} onRetry={onMore} title="Couldn't load more" /> : null}
      {hasMore ? (
        <button type="button" className="btn-primary btn-sm" onClick={onMore} disabled={busy}>
          {busy ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </div>
  );
}
