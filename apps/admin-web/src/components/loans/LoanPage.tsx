"use client";

import { StatusChip } from "@lendwise/ui";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatDay, humanise, money } from "@/lib/format";
import { can } from "@/lib/roles";
import {
  canReadCustomers,
  canReconcile,
  canReleasePayouts,
  daysLabel,
  isOpenPayment,
  methodOf,
  payoutAction,
  reasonText,
  type LoanDetailView,
  type LoanPaymentView,
  type StaffPaymentView,
} from "@/lib/servicing";
import { getLoan } from "@/lib/servicing-api";

import { BorrowerLink, useBorrowerNames } from "../BorrowerName";
import { Icon } from "../Icon";
import { Fields } from "../review/Fields";
import { KindTag, LoanStatusChip, MethodTag, PaymentStatusChip } from "../ServicingChips";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";
import { StatBlock } from "../Stats";
import { Tabs } from "../Tabs";
import { Timeline, newestFirst, type TimelineEvent } from "../Timeline";
import { OperationsDialog, type OpsCommand, type OpsOutcome } from "./OperationsDialog";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; detail: LoanDetailView };

/** One attempt with what both payment lists know: the number it used, method, reason, checkout. */
export interface MergedPayment extends StaffPaymentView {
  pay_from: string | null;
  checkout_url: string | null;
}

export function mergePayments(detail: LoanDetailView): MergedPayment[] {
  const own = new Map<string, LoanPaymentView>(detail.loan.payments.map((p) => [p.id, p]));
  const staff: StaffPaymentView[] =
    detail.payments.length > 0
      ? detail.payments
      : detail.loan.payments.map((p) => ({ ...p, loan_id: detail.loan.id, borrower_id: detail.loan.borrower_id, currency: detail.loan.currency, msisdn: "" }));
  return staff.map((p) => {
    const o = own.get(p.id);
    return { ...p, method: p.method ?? o?.method, pay_from: o?.pay_from ?? null, checkout_url: o?.checkout_url ?? null };
  });
}

const INSTALMENT_TONE = { paid: "success", due: "info", overdue: "danger" } as const;

/** Loan page (staff): figures, schedule, payment timeline, journal and the operations commands. */
export function LoanPage({ loanId }: { loanId: string }) {
  const me = useMe();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [tab, setTab] = useState("payments");
  const [command, setCommand] = useState<OpsCommand | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mayRelease = canReleasePayouts(me.roles);
  const mayReconcile = canReconcile(me.roles);
  const canOpenCustomers = canReadCustomers(me.roles);

  const fetchLoan = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoad({ kind: "loading" });
      const result = await getLoan(loanId);
      setLoad(result.ok ? { kind: "loaded", detail: result.data } : { kind: "error", error: result });
    },
    [loanId],
  );

  useEffect(() => {
    void fetchLoan();
  }, [fetchLoan]);

  const borrowerId = load.kind === "loaded" ? load.detail.loan.borrower_id : "";
  const names = useBorrowerNames(borrowerId ? [borrowerId] : [], canOpenCustomers);

  function onDone(outcome: OpsOutcome) {
    setCommand(null);
    setNotice(outcome.message);
    if (outcome.detail) setLoad({ kind: "loaded", detail: outcome.detail });
    else void fetchLoan(true);
  }

  if (load.kind === "loading") return <LoadingState label="Loading loan…" rows={6} />;
  if (load.kind === "error") {
    return (
      <div className="space-y-4">
        <h1 className="page-title">
          Loan <span className="break-all font-mono">{loanId}</span>
        </h1>
        <ErrorState error={load.error} onRetry={() => void fetchLoan()} title="Couldn't load this loan" />
        <Link href="/loans" className="link inline-flex min-h-11 items-center">
          Back to loans
        </Link>
      </div>
    );
  }

  const { loan, journal } = load.detail;
  const payments = mergePayments(load.detail);
  const action = payoutAction(loan);
  const instalments = Array.isArray(loan.instalments) ? loan.instalments : [];

  const events: TimelineEvent[] = newestFirst(
    payments.map((p) => {
      const method = methodOf(p);
      const number = p.kind === "repayment" ? (method === "card" ? null : p.pay_from || p.msisdn || null) : p.msisdn || loan.pay_to;
      const reason = reasonText(p.reason);
      return {
        id: p.id,
        at: p.created_at,
        icon: p.kind === "payout" ? ("send" as const) : method === "card" ? ("wallet" as const) : ("banknote" as const),
        tone: p.status === "succeeded" ? ("good" as const) : p.status === "failed" ? ("problem" as const) : p.status === "unknown" ? ("pending" as const) : ("info" as const),
        title: (
          <span className="flex flex-wrap items-center gap-2">
            <KindTag kind={p.kind} />
            <span className="tabular-nums" data-money>
              {money(p.amount)}
            </span>
          </span>
        ),
        detail: (
          <div className="mt-1 space-y-2" data-testid={`payment-${p.id}`}>
            <div className="flex flex-wrap items-center gap-2">
              <PaymentStatusChip status={p.status} />
              <MethodTag method={method} />
              {number ? (
                <span className="text-xs">
                  {p.kind === "payout" ? "To" : "From"} <span className="font-mono text-text">{number}</span>
                </span>
              ) : null}
            </div>
            {reason ? (
              <p className="flex items-start gap-1.5 text-sm text-text">
                <Icon name="circle-alert" size={16} className="mt-0.5 shrink-0 text-danger" />
                {reason}
              </p>
            ) : null}
            <p className="text-xs">
              Reference <span className="font-mono">{p.id}</span> · last update {formatDateTime(p.updated_at)}
            </p>
            {mayReconcile && isOpenPayment(p.status) ? (
              <button type="button" className="btn-outline btn-sm" onClick={() => setCommand({ kind: "reconcile", loanId: loan.id, paymentId: p.id, paymentKind: p.kind, amount: p.amount })}>
                <Icon name="refresh-cw" size={16} />
                Check with provider
                <span className="sr-only"> ({p.kind} {p.id})</span>
              </button>
            ) : null}
          </div>
        ),
      };
    }),
  );

  return (
    <div className="space-y-6">
      <div>
        <Link href="/loans" className="link mb-2 inline-flex min-h-11 items-center gap-1 text-sm">
          <Icon name="arrow-left" size={16} />
          Loans
        </Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="page-title">
              Loan <span className="break-all font-mono">{loan.id}</span>
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <LoanStatusChip status={loan.status} daysOverdue={loan.days_overdue} />
              <span className="text-text-muted">
                Borrower <BorrowerLink id={loan.borrower_id} name={names[loan.borrower_id]} canOpen={canOpenCustomers} />
              </span>
              <span className="text-text-muted">Product {loan.product_id}</span>
              {can(me.roles, "applications") ? (
                <Link href={`/applications/${encodeURIComponent(loan.id)}`} className="link inline-flex min-h-6 items-center">
                  Application
                </Link>
              ) : null}
            </div>
          </div>
          {action && mayRelease ? (
            <button
              type="button"
              className="btn-primary self-start"
              onClick={() => setCommand({ kind: "payout", mode: action, loanId: loan.id, amount: loan.amount_received, payTo: loan.pay_to })}
            >
              <Icon name={action === "retry" ? "rotate-ccw" : "send"} size={18} />
              {action === "retry" ? "Retry payout…" : "Release payout…"}
            </button>
          ) : null}
        </div>
      </div>

      <div role="status" className={notice ? "alert-success flex items-center gap-2" : "sr-only"}>
        {notice ? <Icon name="circle-check" size={18} className="text-brand-green-text" /> : null}
        {notice}
      </div>

      {action && !mayRelease ? (
        <p className="notice-info flex gap-2">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-info" />
          {action === "retry" ? "The payout failed." : "The payout is held."} Operations staff can {action === "retry" ? "retry" : "release"} it.
        </p>
      ) : null}

      <section aria-label="Loan figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatBlock colour="navy" icon="banknote" label="Principal" value={<span data-money>{money(loan.principal)}</span>} />
        <StatBlock colour="blue" icon="send" label="Received by borrower" value={<span data-money>{money(loan.amount_received)}</span>} />
        <StatBlock colour="navy" icon="wallet" label="Balance" value={<span data-money>{money(loan.balance)}</span>} />
        <StatBlock colour="green" icon="circle-check" label="Paid so far" value={<span data-money>{money(loan.paid)}</span>} />
        <StatBlock
          colour="blue"
          icon="calendar-check"
          label="Next due"
          value={loan.next_due_date ? `${formatDay(loan.next_due_date)} · ${money(loan.next_due_amount)}` : "Nothing due"}
        />
        <StatBlock
          colour={loan.days_overdue > 0 ? "coral" : "green"}
          icon={loan.days_overdue > 0 ? "triangle-alert" : "clock"}
          label="Days overdue"
          value={loan.days_overdue > 0 ? `${daysLabel(loan.days_overdue)} · ${money(loan.amount_overdue)}` : "None"}
        />
      </section>

      <section aria-labelledby="loan-terms" className="card">
        <h2 id="loan-terms" className="card-title">
          Terms and dates
        </h2>
        <Fields
          columns={3}
          rows={[
            ["Fees", <span key="f" data-money>{money(loan.fees)}</span>],
            ["Total interest", <span key="i" data-money>{money(loan.total_interest)}</span>],
            ["Total repayable", <span key="t" data-money>{money(loan.total_repayable)}</span>],
            ["Pays out to", <span key="p" className="font-mono">{loan.pay_to || "—"}</span>],
            ["Payout status", <PaymentStatusChip key="ps" status={loan.payout_status} />],
            ["Accepted", formatDateTime(loan.accepted_at)],
            ["Activated", formatDateTime(loan.activated_at)],
            ["Closed", formatDateTime(loan.closed_at)],
            ["Currency", loan.currency],
          ]}
        />
      </section>

      <Tabs
        label="Loan records"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "payments", label: `Payments (${payments.length})` },
          { id: "schedule", label: `Schedule (${instalments.length})` },
          { id: "journal", label: `Journal (${journal.length})` },
        ]}
      >
        {tab === "payments" ? (
          events.length === 0 ? (
            <EmptyState icon="banknote" title="No payments yet">
              The payout and every repayment attempt appear here.
            </EmptyState>
          ) : (
            <Timeline label="Payments, newest first" events={events} />
          )
        ) : null}

        {tab === "schedule" ? (
          instalments.length === 0 ? (
            <EmptyState icon="calendar-check" title="No schedule">
              This loan has no instalments on record.
            </EmptyState>
          ) : (
            <div className="md:overflow-hidden md:rounded-[6px] md:border md:border-line md:bg-surface">
              <table className="rtable w-full border-collapse text-sm">
                <caption className="sr-only">Instalment schedule</caption>
                <thead>
                  <tr>
                    <th scope="col" className="th">No.</th>
                    <th scope="col" className="th">Due date</th>
                    <th scope="col" className="th text-right">Amount</th>
                    <th scope="col" className="th">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {instalments.map((i) => (
                    <tr key={i.number}>
                      <td className="td tabular-nums" data-label="No.">
                        {i.number}
                      </td>
                      <td className="td" data-label="Due date">
                        {formatDay(i.due_date)}
                      </td>
                      <td className="td tabular-nums md:text-right" data-label="Amount" data-money>
                        {money(i.amount)}
                      </td>
                      <td className="td" data-label="Status">
                        <StatusChip
                          tone={INSTALMENT_TONE[i.status] ?? "neutral"}
                          label={humanise(i.status)}
                          icon={<Icon name={i.status === "paid" ? "circle-check" : i.status === "overdue" ? "triangle-alert" : "clock"} size={16} />}
                          className="whitespace-nowrap"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        {tab === "journal" ? (
          journal.length === 0 ? (
            <EmptyState icon="file-text" title="No journal entries">
              Postings appear when money moves.
            </EmptyState>
          ) : (
            <ul className="space-y-4">
              {journal.map((e) => (
                <li key={e.id} className="card">
                  <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                    <h3 className="font-semibold">{e.memo}</h3>
                    <time dateTime={e.posted_at} className="text-xs text-text-muted">
                      {formatDateTime(e.posted_at)}
                    </time>
                  </div>
                  <table className="w-full border-collapse text-sm">
                    <caption className="sr-only">Lines of {e.memo}</caption>
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wide text-text-muted">
                        <th scope="col" className="py-1 pr-3 font-semibold">Account</th>
                        <th scope="col" className="py-1 pr-3 text-right font-semibold">Debit</th>
                        <th scope="col" className="py-1 text-right font-semibold">Credit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {e.lines.map((l, i) => (
                        <tr key={`${l.account}-${i}`} className="border-t border-line">
                          <td className="py-1.5 pr-3 font-mono text-xs">{l.account}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{/^0+(\.0+)?$/.test(l.debit) ? "" : money(l.debit)}</td>
                          <td className="py-1.5 text-right tabular-nums">{/^0+(\.0+)?$/.test(l.credit) ? "" : money(l.credit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </Tabs>

      <OperationsDialog command={command} onClose={() => setCommand(null)} onDone={onDone} />
    </div>
  );
}
