"use client";

import type { BorrowingLimit } from "@lendwise/api-types";
import { useId, useRef, useState } from "react";

import { adjustBorrowerLimit } from "@/lib/client-api";
import { money } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { REASON_MAX, REASON_MIN, validateAdjustment, type AdjustmentErrors } from "@/lib/limits";

import { Icon } from "../Icon";
import { Modal } from "../Modal";

type Body = { limit: string; reason: string };

/**
 * Manual limit adjustment (credit managers; ADR 0007 §4): a new limit and a reason, then a confirmation
 * step showing the change before anything is sent. One Idempotency-Key per confirmed payload, reused on
 * retry. The backend audits it and rejects limits above the highest product maximum.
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
    <Modal
      open={open}
      onClose={close}
      title={confirming ? "Confirm the new limit" : "Adjust borrowing limit"}
      footer={
        confirming ? (
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirming(null)} disabled={busy}>
              Back
            </button>
            <button type="button" className="btn-primary" onClick={() => void confirm()} disabled={busy}>
              {busy ? "Saving…" : "Confirm adjustment"}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn-secondary" onClick={close}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={review}>
              Review change
            </button>
          </>
        )
      }
    >
      {confirming ? (
        <div className="space-y-3" data-testid="adjust-confirm">
          <dl className="grid grid-cols-2 gap-3 rounded-button bg-surface-raised p-3">
            <div>
              <dt className="dl-label">Current limit</dt>
              <dd className="font-semibold tabular-nums">{money(current.limit)}</dd>
            </div>
            <div>
              <dt className="dl-label">New limit</dt>
              <dd className="font-semibold tabular-nums">{money(confirming.limit)}</dd>
            </div>
            <div className="col-span-2">
              <dt className="dl-label">Reason</dt>
              <dd className="break-words">{confirming.reason}</dd>
            </div>
          </dl>
          <p className="notice-warning flex gap-2">
            <Icon name="triangle-alert" size={18} className="mt-0.5 shrink-0 text-warning" />
            This overrides the policy ladder until the borrower&apos;s next repayment event and is recorded in the audit log.
          </p>
          {problem ? (
            <p role="alert" className="alert-error">
              {problem}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <p>
            Current limit: <strong className="tabular-nums">{money(current.limit)}</strong>
          </p>
          <div>
            <label htmlFor={`${id}-limit`} className="label">
              New limit (UGX)
            </label>
            <p className="hint" id={`${id}-limit-hint`}>
              Whole shillings, 0 or more. It cannot exceed the highest product maximum.
            </p>
            <input
              id={`${id}-limit`}
              className="input tabular-nums"
              inputMode="numeric"
              autoComplete="off"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              aria-invalid={errors.limit ? true : undefined}
              aria-describedby={[`${id}-limit-hint`, errors.limit ? `${id}-limit-error` : ""].filter(Boolean).join(" ")}
            />
            {errors.limit ? (
              <p id={`${id}-limit-error`} className="field-error">
                {errors.limit}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor={`${id}-reason`} className="label">
              Reason
            </label>
            <p className="hint" id={`${id}-reason-hint`}>
              {REASON_MIN}–{REASON_MAX} characters. Kept in the audit log and shown in the limit history.
            </p>
            <textarea
              id={`${id}-reason`}
              className="input"
              rows={3}
              maxLength={REASON_MAX}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={errors.reason ? true : undefined}
              aria-describedby={[`${id}-reason-hint`, `${id}-reason-count`, errors.reason ? `${id}-reason-error` : ""].filter(Boolean).join(" ")}
            />
            <p id={`${id}-reason-count`} className="hint text-right tabular-nums">
              {reasonLength}/{REASON_MAX}
            </p>
            {errors.reason ? (
              <p id={`${id}-reason-error`} className="field-error">
                {errors.reason}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </Modal>
  );
}
