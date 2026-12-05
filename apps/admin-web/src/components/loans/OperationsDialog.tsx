"use client";

import { CircleAlert } from "lucide-react";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { notify } from "@/components/app/notify";
import { statusStyle } from "@/components/app/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { ApiFailure } from "@/lib/client-api";
import { money } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { KIND_WORDS } from "@/lib/loans";
import { shortId, type LoanDetailView, type PaymentKind } from "@/lib/servicing";
import { reconcilePayment, releasePayout } from "@/lib/servicing-api";
import { celebrate } from "@/components/app/SuccessOverlay";

/** An operations command waiting for confirmation (both are `operations`-only in the backend). */
export type OpsCommand =
  { kind: "payout"; mode: "release" | "retry"; loanId: string; amount: string; payTo: string } | { kind: "reconcile"; loanId: string; paymentId: string; paymentKind: PaymentKind; amount: string };

export type OpsOutcome = { command: OpsCommand; message: string; detail: LoanDetailView | null };

function key(command: OpsCommand) {
  return command.kind === "payout" ? { action: "payout", loan: command.loanId } : { action: "reconcile", loan: command.loanId, payment: command.paymentId };
}

/** Staff wording for a refused command. */
export function opsProblem(command: OpsCommand, error: ApiFailure): string {
  if (isTransient(error.status)) {
    return "The lending service could not be reached, so we don't know whether this went through. Confirming again is safe: it reuses the same request.";
  }
  if (error.status === 403) return "Only admins can do this.";
  if (command.kind === "payout" && error.status === 422) {
    return `The money was not sent: sending is switched off until a person approves turning it on.${error.detail ? ` (${error.detail})` : ""}`;
  }
  if (command.kind === "payout" && error.status === 409) return `The money for this loan can't be sent now: it may already have gone. Reload the loan.${error.detail ? ` (${error.detail})` : ""}`;
  if (error.status === 404) return "That loan or payment no longer exists.";
  return `Nothing changed: ${error.detail ?? error.message}`;
}

/**
 * Confirmation for an operations command, then a toast with the result. One Idempotency-Key per
 * command, reused when the call fails in transit so the backend acts once; any final answer clears
 * it. A refusal stays in the dialog so the person can read it and try again.
 */
export function OperationsDialog({ command, onClose, onDone }: { command: OpsCommand | null; onClose: () => void; onDone: (outcome: OpsOutcome) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<ReturnType<typeof key>> | null>(null);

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
    if (command.kind === "payout") {
      const message = command.mode === "retry" ? "Money sent again" : "Money on its way";
      celebrate({
        title: message,
        description: command.mode === "retry" ? "Sent under a new reference. The status updates when the provider answers." : "The status updates when the provider answers.",
      });
      onDone({ command, detail: null, message });
    } else {
      const detail = result.data as LoanDetailView;
      const after = detail.payments?.find((p) => p.id === command.paymentId);
      const message = after ? `${KIND_WORDS[command.paymentKind]} is now: ${statusStyle("payment", after.status).label}` : "Checked with the provider";
      notify.success("Checked with the provider", after ? message : undefined);
      onDone({ command, detail, message });
    }
  }

  const title = command?.kind === "payout" ? (command.mode === "retry" ? "Send the money again?" : "Send the money now?") : "Check this payment with the provider?";
  const confirmLabel = command?.kind === "payout" ? (command.mode === "retry" ? "Send again" : "Send money") : "Check now";

  return (
    <ConfirmDialog
      open={command !== null}
      onOpenChange={(open) => {
        if (open) return;
        setProblem(null);
        onClose();
      }}
      title={title}
      description={
        command?.kind === "payout" ? (
          <>
            Sends{" "}
            <strong className="text-foreground" data-money>
              {money(command.amount)}
            </strong>{" "}
            to mobile money number <strong className="font-mono text-foreground">{command.payTo}</strong> for loan <span className="font-mono">{shortId(command.loanId)}</span>.
          </>
        ) : command ? (
          <>
            Asks the provider again about the {KIND_WORDS[command.paymentKind].toLowerCase()} of{" "}
            <strong className="text-foreground" data-money>
              {money(command.amount)}
            </strong>{" "}
            on loan <span className="font-mono">{shortId(command.loanId)}</span>, and records any final answer.
          </>
        ) : undefined
      }
      confirmLabel={confirmLabel}
      busy={busy}
      onConfirm={confirm}
    >
      <p className="text-muted-foreground">
        {command?.kind === "payout"
          ? command.mode === "retry"
            ? "The provider said the last attempt failed, so this one goes under a new reference. Money cannot move twice for the failed attempt."
            : "The money was held while sending was switched off. This asks the provider to send it now."
          : "It never sends a new reference: a request the provider never saw is resent under the same reference, so money cannot move twice."}
      </p>
      {problem ? (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
    </ConfirmDialog>
  );
}
