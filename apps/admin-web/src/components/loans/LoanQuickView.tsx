"use client";

import { ArrowRight, CalendarDays, CircleAlert, Clock, MessageSquare, Phone, RotateCcw, Send, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ErrorState } from "@/components/app/ErrorState";
import { dialable, PaidBar, QuickFooter, QuickHeader, QuickRows, QuickSection, shareOf } from "@/components/app/QuickView";
import { StatusBadge, statusStyle } from "@/components/app/StatusBadge";
import { BorrowerName } from "@/components/BorrowerName";
import { useMe } from "@/components/shell/MeContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
import { KIND_WORDS, loanStatus, paymentMethodLine, productName } from "@/lib/loans";
import { canReadCustomers, canReleasePayouts, daysLabel, payoutAction, shortId, type LoanDetailView } from "@/lib/servicing";
import { getCustomer, getLoan } from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

import { PersonAvatar } from "../requests/parts";

import { FollowUpPanel } from "./FollowUpPanel";
import { mergePayments } from "./LoanDetail";
import { OperationsDialog, type OpsCommand, type OpsOutcome } from "./OperationsDialog";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; detail: LoanDetailView };

/**
 * The loan side panel (Figma "Quick view · Loan"): reference and status, who and when, what is
 * still owed with a paid-back bar, next payment and late, the last three payments, and one action
 * for what to do now (send held or failed money for Operations; call when late and the number is
 * visible). Terms, the full payment list, the schedule and provider checks are on the full page.
 */
export function LoanQuickView({ loanId }: { loanId: string }) {
  const me = useMe();
  const mayRelease = canReleasePayouts(me.roles);
  const canOpenCustomers = canReadCustomers(me.roles);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [command, setCommand] = useState<OpsCommand | null>(null);

  const fetchLoan = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoad({ kind: "loading" });
      const r = await getLoan(loanId);
      setLoad(r.ok ? { kind: "loaded", detail: r.data } : { kind: "error", error: r });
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

  if (load.kind === "loading") {
    return (
      <>
        <QuickHeader label="Loan" />
        <div role="status" className="grid gap-3 p-5">
          <span className="sr-only">Loading the loan</span>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </>
    );
  }
  if (load.kind === "error") {
    return (
      <>
        <QuickHeader label="Loan" />
        <div className="p-5">
          <ErrorState error={load.error} onRetry={() => void fetchLoan()} title="Couldn't load this loan" />
        </div>
      </>
    );
  }

  const { loan } = load.detail;
  const payments = mergePayments(load.detail).slice(0, 3);
  const late = loan.days_overdue > 0;
  const action = mayRelease ? payoutAction(loan) : null;
  const share = shareOf(loan.paid, loan.total_repayable);
  const plan = Array.isArray(loan.instalments) ? loan.instalments : [];
  const weeksPaid = plan.filter((i) => i.status === "paid").length;
  const tel = dialable(loan.pay_to) ? loan.pay_to.replace(/\s+/g, "") : null;

  return (
    <div className="flex min-h-full flex-col">
      <QuickHeader label="Loan" />
      <div className="grid justify-items-center gap-2 bg-gradient-to-b from-accent/60 to-card px-5 pt-5 pb-4 text-center">
        <BorrowerPhoto id={loan.borrower_id} enabled={canOpenCustomers} />
        <h2 className="text-xl font-bold tracking-tight text-foreground" title={loan.id}>
          {shortId(loan.id)} · <BorrowerName id={loan.borrower_id} canOpen={false} />
        </h2>
        <p className="text-sm text-muted-foreground">
          {productName(loan.product_id)} · accepted {formatDay(loan.accepted_at)}
        </p>
        <StatusBadge {...loanStatus(loan)} />
        <span className="mt-1 flex flex-wrap justify-center gap-2">
          {tel ? (
            <>
              <Button asChild size="sm" className="rounded-xl">
                <a href={`tel:${tel}`}>
                  <Phone aria-hidden="true" />
                  Call
                </a>
              </Button>
              <Button asChild size="sm" variant="outline" className="rounded-xl bg-card">
                <a href={`sms:${tel}`}>
                  <MessageSquare aria-hidden="true" />
                  SMS
                </a>
              </Button>
            </>
          ) : null}
          {canOpenCustomers ? (
            <Button asChild size="sm" variant="outline" className="rounded-xl bg-card">
              <Link href={`/customers/${encodeURIComponent(loan.borrower_id)}`}>
                <UserRound aria-hidden="true" />
                Customer
              </Link>
            </Button>
          ) : null}
        </span>
      </div>

      <QuickSection title="Loan">
        <QuickRows
          rows={[
            { icon: <Wallet />, label: "Amount", value: money(loan.principal) },
            ...(plan[0] ? [{ icon: <CalendarDays />, label: "Per week", value: money(plan[0].amount) }] : []),
            { icon: <Clock />, label: "Paid", value: plan.length ? `${weeksPaid} of ${plan.length} weeks · ${money(loan.paid)}` : money(loan.paid) },
            { icon: <Send />, label: "Money sent to", value: loan.pay_to || "—" },
          ]}
        />
      </QuickSection>

      <QuickSection title="Next payment">
        <QuickRows
          rows={[
            { icon: <CalendarDays />, label: "Due", value: loan.next_due_date ? `${formatDay(loan.next_due_date)} · ${money(loan.next_due_amount)}` : "Nothing due" },
            late
              ? { icon: <CircleAlert />, label: "Late", value: `${daysLabel(loan.days_overdue)} · ${money(loan.amount_overdue)} behind`, danger: true }
              : { icon: <CircleAlert />, label: "Late", value: "Not late" },
            ...(Number(loan.late_fees ?? 0) > 0 ? [{ icon: <CircleAlert />, label: "Late fees", value: money(loan.late_fees), danger: true }] : []),
            { icon: <Wallet />, label: "Left to pay", value: money(loan.balance) },
          ]}
        />
        <PaidBar share={share} danger={late} />
      </QuickSection>

      {late ? (
        <QuickSection title="Follow-up">
          <FollowUpPanel loanId={loan.id} currency={loan.currency} limit={3} />
        </QuickSection>
      ) : null}

      <QuickSection title="Payments">
        {payments.length ? (
          <ul className="grid gap-2.5">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5 text-sm">
                <span
                  aria-hidden="true"
                  className={cn("size-2 shrink-0 rounded-full", p.status === "succeeded" ? "bg-status-success" : p.status === "failed" ? "bg-status-danger" : "bg-status-warning")}
                />
                <span className="min-w-0 flex-1 text-foreground">
                  {KIND_WORDS[p.kind]} · <span data-money>{money(p.amount)}</span> · {paymentMethodLine(p, loan.pay_to)}
                  <span className="sr-only">, {statusStyle("payment", p.status).label}</span>
                </span>
                <time dateTime={p.created_at} className="shrink-0 text-xs text-muted-foreground">
                  {formatDay(p.created_at)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No payments yet.</p>
        )}
      </QuickSection>

      <QuickFooter>
        {action ? (
          <Button className="h-11 rounded-xl" onClick={() => setCommand({ kind: "payout", mode: action, loanId: loan.id, amount: loan.amount_received, payTo: loan.pay_to })}>
            {action === "retry" ? <RotateCcw aria-hidden="true" /> : <Send aria-hidden="true" />}
            {action === "retry" ? "Send the money again" : "Send the money"}
          </Button>
        ) : null}
        <Button asChild variant="outline" className="h-11 rounded-xl bg-card">
          <Link href={`/loans/${encodeURIComponent(loan.id)}`}>
            Open full loan
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </QuickFooter>
      <OperationsDialog command={command} onClose={() => setCommand(null)} onDone={onDone} />
    </div>
  );
}

/** The borrower's photo (or initials) for the panel header; needs customer access. */
function BorrowerPhoto({ id, enabled }: { id: string; enabled: boolean }) {
  const [c, setC] = useState<{ name: string | null; avatar: number | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void getCustomer(id).then((r) => live && r.ok && setC({ name: r.data.full_name, avatar: r.data.avatar_version ?? null }));
    return () => {
      live = false;
    };
  }, [id, enabled]);
  return <PersonAvatar name={c?.name ?? null} size="xl" accountId={c ? id : undefined} avatarVersion={c?.avatar ?? null} className="size-16 ring-4 ring-card" />;
}
