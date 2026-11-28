"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Banknote, CalendarCheck, CreditCard, Info, RefreshCw, RotateCcw, Send, Smartphone } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ActivityTimeline, type ActivityItem } from "@/components/app/ActivityTimeline";
import { DataTable } from "@/components/app/DataTable";
import { DetailCard, DetailLayout, DetailList } from "@/components/app/DetailLayout";
import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { StatusBadge, statusStyle, type StatusTone } from "@/components/app/StatusBadge";
import { BorrowerName, useBorrowerName } from "@/components/BorrowerName";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatDay, money } from "@/lib/format";
import { KIND_WORDS, loanStatus, paymentMethodLine, productName } from "@/lib/loans";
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
  type LoanView,
  type StaffPaymentView,
  shortId,
} from "@/lib/servicing";
import { getLoan } from "@/lib/servicing-api";

import { useMe } from "../shell/MeContext";
import { FollowUpPanel } from "./FollowUpPanel";
import { OperationsDialog, type OpsCommand, type OpsOutcome } from "./OperationsDialog";
import { RecordTitle } from "@/lib/record-title";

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

/** A payment as a line in the timeline: what, how much, how it went, and the number it used. */
export function paymentActivity(p: MergedPayment, payTo: string): ActivityItem {
  const { label, tone } = statusStyle("payment", p.status);
  const reason = reasonText(p.reason);
  return {
    id: p.id,
    at: p.created_at,
    title: `${KIND_WORDS[p.kind]}: ${money(p.amount)}, ${label.toLowerCase()}`,
    detail: [paymentMethodLine(p, payTo), reason, `Reference ${p.id}`].filter(Boolean).join(". "),
    icon: p.kind === "payout" ? Send : methodOf(p) === "card" ? CreditCard : Smartphone,
    tone,
  };
}

const INSTALMENT: Record<string, { label: string; tone: StatusTone }> = {
  paid: { label: "Paid", tone: "success" },
  due: { label: "Coming up", tone: "info" },
  overdue: { label: "Late", tone: "danger" },
};

type Instalment = LoanView["instalments"][number];
const SCHEDULE_COLUMNS: ColumnDef<Instalment, unknown>[] = [
  { id: "number", header: "Payment", accessorFn: (i) => i.number, cell: ({ row }) => <span className="tabular-nums">Payment {row.original.number}</span> },
  { id: "due", header: "Due on", accessorFn: (i) => i.due_date, cell: ({ row }) => formatDay(row.original.due_date) },
  {
    id: "amount",
    header: "Amount",
    accessorFn: (i) => Number(i.amount),
    meta: { className: "text-right" },
    cell: ({ row }) => (
      <span className="font-semibold tabular-nums" data-money>
        {money(row.original.amount)}
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (i) => i.status,
    cell: ({ row }) => <StatusBadge {...(INSTALMENT[row.original.status] ?? { label: row.original.status, tone: "neutral" as const })} />,
  },
];

/**
 * A loan (staff): a deep-green card with what is still owed, the money that came and went, the
 * schedule, the payments timeline (method and number used) and the journal. Operations can send
 * held or failed money and ask the provider again about open payments; everyone else reads.
 */
export function LoanDetail({ loanId, embedded = false }: { loanId: string; embedded?: boolean }) {
  const me = useMe();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [command, setCommand] = useState<OpsCommand | null>(null);
  const [now] = useState(() => new Date());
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

  function onDone(outcome: OpsOutcome) {
    setCommand(null);
    if (outcome.detail) setLoad({ kind: "loaded", detail: outcome.detail });
    else void fetchLoan(true);
  }

  const back = embedded ? undefined : { href: "/loans", label: "All loans" };

  if (load.kind === "loading") {
    return (
      <DetailLayout back={back} title={`Loan ${loanId}`}>
        <div role="status" className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <span className="sr-only">Loading the loan</span>
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
        </div>
      </DetailLayout>
    );
  }
  if (load.kind === "error") {
    return (
      <DetailLayout back={back} title={`Loan ${loanId}`}>
        <ErrorState error={load.error} onRetry={() => void fetchLoan()} title="Couldn't load this loan" />
      </DetailLayout>
    );
  }

  const { loan } = load.detail;
  const payments = mergePayments(load.detail);
  const action = payoutAction(loan);
  const instalments = Array.isArray(loan.instalments) ? loan.instalments : [];
  const open = mayReconcile ? payments.filter((p) => isOpenPayment(p.status)) : [];
  const late = loan.days_overdue > 0;

  const overview = (
    <>
      {action && !mayRelease ? (
        <Alert variant="info" role="note">
          <Info aria-hidden="true" />
          <AlertDescription>{action === "retry" ? "The money did not reach the customer." : "The money is on hold."} Operations staff can send it.</AlertDescription>
        </Alert>
      ) : null}
      <section aria-labelledby="loan-figures" className="grid gap-4">
        <h2 id="loan-figures" className="sr-only">
          Loan figures
        </h2>
        <OwedCard balance={loan.balance} paid={loan.paid} total={loan.total_repayable} lent={loan.principal} />
        <ul className={embedded ? "grid gap-3 sm:grid-cols-2" : "grid gap-3 sm:grid-cols-2 xl:grid-cols-4"}>
          <Figure label="Money sent" value={money(loan.amount_received)} hint={loan.pay_to ? `To ${loan.pay_to}` : undefined} />
          <Figure label="Paid so far" value={money(loan.paid)} />
          <Figure label="Next payment" value={loan.next_due_date ? money(loan.next_due_amount) : "Nothing due"} hint={loan.next_due_date ? `Due ${formatDay(loan.next_due_date)}` : undefined} />
          <Figure
            label="Late"
            value={late ? money(loan.amount_overdue) : "Not late"}
            hint={late ? `${daysLabel(loan.days_overdue)} behind` : "Every payment on time so far"}
            tone={late ? "danger" : "default"}
          />
        </ul>
      </section>
      <DetailCard title="Terms and dates">
        <DetailList
          className="lg:grid-cols-3"
          items={[
            { label: "Fees", value: <span data-money>{money(loan.fees)}</span> },
            { label: "Total interest", value: <span data-money>{money(loan.total_interest)}</span> },
            { label: "Total to repay", value: <span data-money>{money(loan.total_repayable)}</span> },
            { label: "Late fee", value: loan.late_fee_percent && Number(loan.late_fee_percent) > 0 ? `${loan.late_fee_percent}% of a missed weekly payment` : "None" },
            { label: "Late fees charged", value: <span data-money>{money(loan.late_fees ?? "0")}</span> },
            { label: "Money sent to", value: <span className="font-mono">{loan.pay_to || "—"}</span> },
            { label: "Sending the money", value: <StatusBadge kind="payment" status={loan.payout_status} /> },
            { label: "Offer accepted", value: formatDateTime(loan.accepted_at) },
            { label: "Money received", value: formatDateTime(loan.activated_at) },
            { label: "Closed", value: formatDateTime(loan.closed_at) },
            { label: "Currency", value: loan.currency },
          ]}
        />
      </DetailCard>
    </>
  );

  const paymentsTab = (
    <>
      {open.length ? (
        <DetailCard title="Waiting on the provider" description="Ask again to record the provider's final answer. It never sends money twice.">
          <ul className="grid gap-3">
            {open.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="grid gap-1">
                  <span className="text-sm font-medium text-foreground">
                    {KIND_WORDS[p.kind]}: <span data-money>{money(p.amount)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <StatusBadge kind="payment" status={p.status} />
                    {paymentMethodLine(p, loan.pay_to)}
                  </span>
                </span>
                <Button variant="outline" size="sm" onClick={() => setCommand({ kind: "reconcile", loanId: loan.id, paymentId: p.id, paymentKind: p.kind, amount: p.amount })}>
                  <RefreshCw aria-hidden="true" />
                  Check with provider
                  <span className="sr-only">
                    {" "}
                    ({p.kind} {p.id})
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </DetailCard>
      ) : null}
      <DetailCard title="Payments" description="Newest first: the money sent to the customer and every repayment, with how it was paid.">
        {payments.length ? (
          <ActivityTimeline items={payments.map((p) => paymentActivity(p, loan.pay_to))} now={now} />
        ) : (
          <EmptyState icon={Banknote} title="No payments yet" description="The money sent and every repayment appear here." />
        )}
      </DetailCard>
    </>
  );

  const scheduleTab = instalments.length ? (
    <DataTable caption="Payment schedule" columns={SCHEDULE_COLUMNS} data={instalments} getRowId={(i) => String(i.number)} paging={{ mode: "client", pageSize: 24 }} />
  ) : (
    <EmptyState icon={CalendarCheck} title="No schedule" description="This loan has no payments planned on record." />
  );

  return (
    <>
      <DetailLayout
        back={back}
        title={<span title={loan.id}>Loan {shortId(loan.id)}</span>}
        status={<StatusBadge {...loanStatus(loan)} />}
        meta={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <BorrowerName id={loan.borrower_id} canOpen={canOpenCustomers} />
            <LoanTitle borrowerId={loan.borrower_id} enabled={canOpenCustomers} />
            <span aria-hidden="true">·</span>
            <span>{productName(loan.product_id)}</span>
            <span aria-hidden="true">·</span>
            <span>Accepted {formatDay(loan.accepted_at)}</span>
            {can(me.roles, "applications") ? (
              <>
                <span aria-hidden="true">·</span>
                <Link href={`/applications/${encodeURIComponent(loan.id)}`} className="font-medium text-foreground underline-offset-4 hover:underline">
                  Open the application
                </Link>
              </>
            ) : null}
          </span>
        }
        actions={
          action && mayRelease ? (
            <Button onClick={() => setCommand({ kind: "payout", mode: action, loanId: loan.id, amount: loan.amount_received, payTo: loan.pay_to })}>
              {action === "retry" ? <RotateCcw aria-hidden="true" /> : <Send aria-hidden="true" />}
              {action === "retry" ? "Send the money again" : "Send the money"}
            </Button>
          ) : undefined
        }
        tabs={[
          { value: "overview", label: "Overview", content: overview },
          { value: "payments", label: "Payments", count: payments.length, content: paymentsTab },
          { value: "schedule", label: "Schedule", count: instalments.length, content: scheduleTab },
          {
            value: "follow-up",
            label: "Follow-up",
            content: (
              <DetailCard title="Follow-up" description="Calls, SMS, visits and promises to pay. Who is chasing this loan.">
                <FollowUpPanel loanId={loan.id} currency={loan.currency} />
              </DetailCard>
            ),
          },
        ]}
      />
      <OperationsDialog command={command} onClose={() => setCommand(null)} onDone={onDone} />
    </>
  );
}

/** What is still owed, as one compact card with a bar for how much is paid back. */
function OwedCard({ balance, paid, total, lent }: { balance: string; paid: string; total: string; lent: string }) {
  const share = Number(total) > 0 ? Math.min(100, Math.round((Number(paid) / Number(total)) * 100)) : 0;
  return (
    <section aria-label="Still owed" className="grid gap-3 rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <p className="text-sm text-muted-foreground">Still owed</p>
          <p className="text-2xl font-bold tracking-tight text-foreground tabular-nums" data-money>
            {money(balance)}
          </p>
        </div>
        <dl className="flex gap-6 text-sm">
          <div>
            <dt className="text-muted-foreground">Lent</dt>
            <dd className="font-semibold text-foreground tabular-nums" data-money>
              {money(lent)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Total to repay</dt>
            <dd className="font-semibold text-foreground tabular-nums" data-money>
              {money(total)}
            </dd>
          </div>
        </dl>
      </div>
      <div role="img" aria-label={`${share}% paid back`} className="h-2 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
      </div>
      <p className="text-sm text-muted-foreground">
        {money(paid)} paid back of {money(total)}
      </p>
    </section>
  );
}

/** One figure: label on top (wraps, never cut off), value, and a short line under it. */
function Figure({ label, value, hint, tone = "default" }: { label: string; value: string; hint?: string; tone?: "default" | "danger" }) {
  return (
    <li className="grid content-start gap-1 rounded-xl border border-border bg-card p-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={tone === "danger" ? "text-lg font-bold text-status-danger tabular-nums" : "text-lg font-bold text-foreground tabular-nums"}>{value}</span>
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </li>
  );
}

/** Names the loan after its borrower in the header ("Sarah Namutebi's loan"). */
function LoanTitle({ borrowerId, enabled }: { borrowerId: string; enabled: boolean }) {
  const name = useBorrowerName(borrowerId, enabled);
  return <RecordTitle title={name ? `${name}'s loan` : null} />;
}
