"use client";

import { ArrowRight, Phone, RotateCcw, Send } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ErrorState } from "@/components/app/ErrorState";
import { dialable, PaidBar, QuickFigure, QuickFigures, QuickFooter, QuickHeader, QuickSection, shareOf } from "@/components/app/QuickView";
import { StatusBadge } from "@/components/app/StatusBadge";
import { BorrowerName } from "@/components/BorrowerName";
import { useMe } from "@/components/shell/MeContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
import { KIND_WORDS, loanStatus, paymentMethodLine, productName } from "@/lib/loans";
import { canReadCustomers, canReleasePayouts, daysLabel, payoutAction, shortId, type LoanDetailView } from "@/lib/servicing";
import { getLoan } from "@/lib/servicing-api";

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

  return (
    <div className="flex min-h-full flex-col">
      <QuickHeader label="Loan" />
      <div className="grid gap-2 bg-gradient-to-b from-accent/60 to-card px-5 pt-5 pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-xl font-bold tracking-tight text-foreground" title={loan.id}>
            Loan {shortId(loan.id)}
          </h2>
          <StatusBadge {...loanStatus(loan)} />
        </div>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
          <BorrowerName id={loan.borrower_id} canOpen={canOpenCustomers} />
          <span aria-hidden="true">·</span>
          {productName(loan.product_id)}
          <span aria-hidden="true">·</span>
          Accepted {formatDay(loan.accepted_at)}
        </p>
      </div>

      <QuickSection>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div>
            <p className="text-xs text-muted-foreground">Still owed</p>
            <p className="text-2xl font-bold tracking-tight text-foreground tabular-nums" data-money>
              {money(loan.balance)}
            </p>
          </div>
          <div className="text-right text-xs text-muted-foreground tabular-nums">
            <p>Lent {money(loan.principal)}</p>
            <p>To repay {money(loan.total_repayable)}</p>
          </div>
        </div>
        <PaidBar share={share} danger={late} />
        <p className="text-xs text-muted-foreground">
          {money(loan.paid)} paid back of {money(loan.total_repayable)} · {share}%
        </p>
      </QuickSection>

      <QuickSection>
        <h3 className="sr-only">Figures</h3>
        <QuickFigures>
          <QuickFigure label="Next payment" value={loan.next_due_date ? money(loan.next_due_amount) : "Nothing due"} hint={loan.next_due_date ? `Due ${formatDay(loan.next_due_date)}` : undefined} />
          <QuickFigure label="Late" value={late ? money(loan.amount_overdue) : "Not late"} hint={late ? `${daysLabel(loan.days_overdue)} behind` : "Every payment on time"} danger={late} />
        </QuickFigures>
      </QuickSection>

      <QuickSection title="Last payments">
        {payments.length ? (
          <ul className="divide-y divide-border">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5 first:pt-0">
                <span className="grid min-w-0 flex-1">
                  <span className="text-sm font-semibold text-foreground">
                    {KIND_WORDS[p.kind]} · <span data-money>{money(p.amount)}</span>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {paymentMethodLine(p, loan.pay_to)} · {formatDay(p.created_at)}
                  </span>
                </span>
                <StatusBadge kind="payment" status={p.status} />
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
        ) : late && dialable(loan.pay_to) ? (
          <Button asChild className="h-11 rounded-xl">
            <a href={`tel:${loan.pay_to.replace(/\s+/g, "")}`}>
              <Phone aria-hidden="true" />
              Call about the late payment
            </a>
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
