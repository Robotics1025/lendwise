"use client";

import type { BorrowingLimit } from "@lendwise/api-types";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { DetailList } from "@/components/app/DetailLayout";
import { notify } from "@/components/app/notify";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { adjustBorrowerLimit } from "@/lib/client-api";
import { money } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { REASON_MAX, REASON_MIN, validateAdjustment, type AdjustmentErrors } from "@/lib/limits";

type Body = { limit: string; reason: string };

/**
 * Manual limit adjustment (credit managers; ADR 0007 §4): a new limit and a reason in a form, then
 * a confirmation showing the change before anything is sent. One Idempotency-Key per confirmed
 * payload, reused on retry. The backend audits it and refuses limits above the highest product
 * maximum.
 */
export function AdjustLimitDialog({
  open,
  borrowerId,
  current,
  onClose,
  onAdjusted,
}: {
  open: boolean;
  borrowerId: string;
  current: BorrowingLimit;
  onClose: () => void;
  onAdjusted: (next: BorrowingLimit) => void;
}) {
  const id = useId();
  const [limit, setLimit] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<AdjustmentErrors>({});
  const [confirming, setConfirming] = useState<Body | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<Body> | null>(null);

  function close() {
    setConfirming(null);
    setProblem(null);
    setErrors({});
    onClose();
  }

  function review() {
    const { errors: found, body } = validateAdjustment({ limit, reason });
    setErrors(found);
    if (body) {
      setProblem(null);
      setConfirming(body);
    }
  }

  async function confirm() {
    if (!confirming) return;
    attempt.current = resolveAttempt(attempt.current, confirming, () => newIdempotencyKey("limit-adjust"));
    setBusy(true);
    setProblem(null);
    const result = await adjustBorrowerLimit(borrowerId, confirming, attempt.current.idempotencyKey);
    setBusy(false);
    if (result.ok) {
      attempt.current = null;
      setLimit("");
      setReason("");
      notify.success("Limit changed", `Set to ${money(result.data.limit)}. The change is in the audit log.`);
      onAdjusted(result.data);
      close();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(
      isTransient(result.status)
        ? "The service could not be reached, so the change may not have been saved. Confirming again is safe."
        : result.status === 403
          ? `Not allowed. Only credit managers can adjust a limit, and a credit manager can't adjust their own.${result.detail ? ` (${result.detail})` : ""}`
          : `The limit was not changed: ${result.detail ?? result.message}`,
    );
  }

  const reasonLength = reason.trim().length;

  return (
    <>
      <Dialog open={open && !confirming} onOpenChange={(next) => (next ? undefined : close())}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">Adjust borrowing limit</DialogTitle>
            <DialogDescription>
              Current limit: <strong className="text-foreground tabular-nums">{money(current.limit)}</strong>
            </DialogDescription>
          </DialogHeader>
          <form
            id={`${id}-form`}
            className="grid gap-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              review();
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-limit`}>New limit (UGX)</Label>
              <Input
                id={`${id}-limit`}
                className="tabular-nums"
                inputMode="numeric"
                autoComplete="off"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                aria-invalid={errors.limit ? true : undefined}
                aria-describedby={[`${id}-limit-hint`, errors.limit ? `${id}-limit-error` : ""].filter(Boolean).join(" ")}
              />
              <p id={`${id}-limit-hint`} className="text-xs text-muted-foreground">
                Whole shillings, 0 or more. It can&apos;t be more than the highest product maximum.
              </p>
              {errors.limit ? (
                <p id={`${id}-limit-error`} className="text-sm text-destructive">
                  {errors.limit}
                </p>
              ) : null}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-reason`}>Reason</Label>
              <Textarea
                id={`${id}-reason`}
                rows={3}
                maxLength={REASON_MAX}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                aria-invalid={errors.reason ? true : undefined}
                aria-describedby={[`${id}-reason-hint`, errors.reason ? `${id}-reason-error` : ""].filter(Boolean).join(" ")}
              />
              <p id={`${id}-reason-hint`} className="flex justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {REASON_MIN}–{REASON_MAX} characters. Kept in the audit log and the limit history.
                </span>
                <span className="tabular-nums">
                  {reasonLength}/{REASON_MAX}
                </span>
              </p>
              {errors.reason ? (
                <p id={`${id}-reason-error`} className="text-sm text-destructive">
                  {errors.reason}
                </p>
              ) : null}
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" form={`${id}-form`}>
              Review change
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={open && confirming !== null}
        onOpenChange={(next) => (next ? undefined : setConfirming(null))}
        title="Confirm the new limit"
        description="This overrides the policy levels until the borrower's next repayment and is recorded in the audit log."
        cancelLabel="Back"
        confirmLabel="Confirm adjustment"
        busy={busy}
        onConfirm={confirm}
      >
        {confirming ? (
          <div data-testid="adjust-confirm" className="rounded-xl bg-muted p-4">
            <DetailList
              items={[
                { label: "Current limit", value: <span className="tabular-nums">{money(current.limit)}</span> },
                { label: "New limit", value: <span className="tabular-nums">{money(confirming.limit)}</span> },
                { label: "Reason", value: confirming.reason },
              ]}
            />
          </div>
        ) : null}
        {problem ? (
          <Alert variant="destructive">
            {problem.startsWith("The service") ? <TriangleAlert aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
