"use client";

import { useRef, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { money } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { PAYMENT_KIND_LABELS, shortId, type LoanDetailView, type PaymentKind } from "@/lib/servicing";
import { reconcilePayment, releasePayout } from "@/lib/servicing-api";

import { ConfirmDialog } from "../ConfirmDialog";
import { Icon } from "../Icon";

/** An operations command waiting for confirmation (both are `operations`-only in the backend). */
export type OpsCommand =
  | { kind: "payout"; mode: "release" | "retry"; loanId: string; amount: string; payTo: string }
  | { kind: "reconcile"; loanId: string; paymentId: string; paymentKind: PaymentKind; amount: string };

export type OpsOutcome = { command: OpsCommand; message: string; detail: LoanDetailView | null };

function key(command: OpsCommand) {
  return command.kind === "payout" ? { action: "payout", loan: command.loanId } : { action: "reconcile", loan: command.loanId, payment: command.paymentId };
}

/** Staff wording for a refused command. */
export function opsProblem(command: OpsCommand, error: ApiFailure): string {
  if (isTransient(error.status)) {
    return "The lending service could not be reached, so we don't know whether this went through. Confirming again is safe: it reuses the same request.";
  }
  if (error.status === 403) return "Only operations staff can do this.";
  if (command.kind === "payout" && error.status === 422) {
    return `The payout was not sent: payouts are switched off until a person approves enabling them.${error.detail ? ` (${error.detail})` : ""}`;
  }
  if (command.kind === "payout" && error.status === 409) return `This loan's payout can't be sent now: it may already be paid out. Reload the loan.${error.detail ? ` (${error.detail})` : ""}`;
  if (error.status === 404) return "That loan or payment no longer exists.";
  return `Nothing changed: ${error.detail ?? error.message}`;
}

/**
 * Confirmation for an operations command. One Idempotency-Key per command, reused when the call
 * fails in transit so the backend acts once; any final answer clears it.
 */
export function OperationsDialog({ command, onClose, onDone }: { command: OpsCommand | null; onClose: () => void; onDone: (outcome: OpsOutcome) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<ReturnType<typeof key>> | null>(null);

  function close() {
    setProblem(null);
    onClose();
  }

  async function confirm() {
    if (!command) return;
    const prefix = command.kind === "payout" ? "payout" : "reconcile";
    attempt.current = resolveAttempt(attempt.current, key(command), () => newIdempotencyKey(prefix));
    setBusy(true);
    setProblem(null);
    const idem = attempt.current.idempotencyKey;
    const result = command.kind === "payout" ? await releasePayout(command.loanId, idem) : await reconcilePayment(command.loanId, command.paymentId, idem);
    setBusy(false);
    if (!result.ok) {
      if (!isTransient(result.status)) attempt.current = null;
      setProblem(opsProblem(command, result));
      return;
    }
    attempt.current = null;
    setProblem(null);
    if (command.kind === "payout") {
      onDone({ command, detail: null, message: command.mode === "retry" ? "Payout sent again with a new reference. Its status updates when the provider answers." : "Payout released. Its status updates when the provider answers." });
    } else {
      const detail = result.data as LoanDetailView;
      const after = detail.payments?.find((p) => p.id === command.paymentId);
      onDone({ command, detail, message: after ? `Checked with the provider: the ${PAYMENT_KIND_LABELS[command.paymentKind].toLowerCase()} is now ${after.status}.` : "Checked with the provider." });
    }
  }

  const title =
    command?.kind === "payout" ? (command.mode === "retry" ? "Retry the failed payout?" : "Release the payout?") : "Check this payment with the provider?";
  const confirmLabel = command?.kind === "payout" ? (command.mode === "retry" ? "Retry payout" : "Release payout") : "Check again";

  return (
    <ConfirmDialog open={command !== null} title={title} confirmLabel={confirmLabel} busy={busy} onConfirm={() => void confirm()} onCancel={close}>
      {command?.kind === "payout" ? (
        <div className="space-y-3 text-sm">
          <p>
            Sends <strong data-money>{money(command.amount)}</strong> to mobile money number <strong className="font-mono">{command.payTo}</strong> for loan{" "}
            <span className="font-mono">{shortId(command.loanId)}</span>.
          </p>
          <p className="text-text-muted">
            {command.mode === "retry"
              ? "The provider said the last attempt failed, so this one goes under a new reference. Money cannot move twice for the failed attempt."
              : "The payout was held while payouts were switched off. Releasing it asks the provider to send the money now."}
          </p>
        </div>
      ) : command ? (
        <div className="space-y-3 text-sm">
          <p>
            Asks the provider again about the {PAYMENT_KIND_LABELS[command.paymentKind].toLowerCase()} of <strong data-money>{money(command.amount)}</strong> on loan{" "}
            <span className="font-mono">{shortId(command.loanId)}</span>, and records any final answer.
          </p>
          <p className="text-text-muted">It never sends a new reference: a request the provider never saw is resent under the same reference, so money cannot move twice.</p>
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="alert-error mt-3 flex gap-2">
          <Icon name="circle-alert" size={18} className="mt-0.5 shrink-0 text-danger" />
          {problem}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
