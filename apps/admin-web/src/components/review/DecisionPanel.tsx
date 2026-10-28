"use client";

import type { ApplicationView, IdentityStatus, ReasonCode } from "@lendwise/api-types";
import Link from "next/link";
import { useId, useRef, useState } from "react";

import { submitDecision, type ApiResult, type DecisionBody } from "@/lib/client-api";
import { money } from "@/lib/format";
import { IDENTITY_STATUS_LABELS } from "@/lib/identity";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";

import { ConfirmDialog } from "../ConfirmDialog";
import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { MAX_CODES, ReasonCodePicker } from "./ReasonCodePicker";

export const NOTE_MAX = 1000;

export type Notice = { tone: "info" | "success" | "warning" | "error" | "identity"; text: string; borrowerId?: string } | null;

const NOTICE_CLASS = { info: "notice-info", success: "alert-success", warning: "notice-warning", error: "alert-error", identity: "alert-error" } as const;

/**
 * The decision's live status. Rendered by the review page, not the panel, so it survives the panel
 * being replaced by the read-only record once a decision lands.
 */
export function DecisionNotice({ notice }: { notice: Notice }) {
  return (
    <div role="status" className={notice ? NOTICE_CLASS[notice.tone] : "sr-only"}>
      {notice?.tone === "identity" ? (
        <>
          <p className="flex items-start gap-2 font-semibold">
            <Icon name="shield-check" size={18} className="mt-0.5 shrink-0 text-danger" />
            Approval refused: identity not verified
          </p>
          <p className="mt-1">{notice.text}</p>
          <Link href={`/id-checks/${encodeURIComponent(notice.borrowerId ?? "")}`} className="link mt-2 inline-flex min-h-11 items-center gap-1">
            Open this borrower&apos;s ID check
            <Icon name="arrow-right" size={16} />
          </Link>
        </>
      ) : (
        notice?.text
      )}
    </div>
  );
}

interface Props {
  app: ApplicationView;
  codes: ReasonCode[];
  identity: IdentityStatus | null;
  /** The backend's answer after a successful decision. */
  onDecided: (app: ApplicationView) => void;
  /** Re-fetches the application (after a 409) and shows whatever is current. */
  refetch: () => Promise<ApiResult<ApplicationView>>;
  /** The backend said identity is not verified: refresh the identity chip. */
  onIdentityStale: () => void;
  /** Publishes the decision's status to the page's live region. */
  notify: (notice: Notice) => void;
}

export function validateDecision(outcome: "approve" | "reject" | null, codes: string[], note: string) {
  return {
    outcome: outcome ? null : "Choose Approve or Reject.",
    codes: codes.length === 0 ? "Choose at least one reason code." : codes.length > MAX_CODES ? `Choose at most ${MAX_CODES} reason codes.` : null,
    note: note.trim().length > NOTE_MAX ? `Keep the note to ${NOTE_MAX} characters.` : null,
  };
}

/**
 * Records a decision. The tested logic of the original review page is kept: one Idempotency-Key per
 * confirmed payload, reused on retry after a network error or 5xx; a changed payload gets a new key;
 * a 409 re-fetches and shows the current state; a 422 shows the backend's reason. New: approving a
 * borrower whose identity is not verified gets the backend's 409 `identity_not_verified`, shown with a
 * link to that borrower's ID check.
 */
export function DecisionPanel({ app, codes, identity, onDecided, refetch, onIdentityStale, notify }: Props) {
  const me = useMe();
  const [outcome, setOutcome] = useState<"approve" | "reject" | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<ReturnType<typeof validateDecision> | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState<Attempt<DecisionBody> | null>(null);
  const [retryable, setRetryable] = useState(false);
  const noteId = useId();
  const firstOutcomeRef = useRef<HTMLInputElement>(null);

  function chooseOutcome(next: "approve" | "reject") {
    // Codes belong to one outcome; switching clears them so a reject code never rides on an approval.
    if (next !== outcome) setSelected([]);
    setOutcome(next);
    setErrors(null);
  }

  function request() {
    const found = validateDecision(outcome, selected, note);
    const invalid = found.outcome || found.codes || found.note;
    setErrors(invalid ? found : null);
    if (invalid) {
      if (found.outcome) firstOutcomeRef.current?.focus();
      return;
    }
    setConfirming(true);
  }

  const payload = (): DecisionBody => ({ outcome: outcome!, reason_codes: [...selected].sort(), note: note.trim() });

  async function send(current: Attempt<DecisionBody>) {
    setSubmitting(true);
    setRetryable(false);
    notify({ tone: "info", text: `Recording ${current.payload.outcome === "approve" ? "approval" : "rejection"}…` });
    const result = await submitDecision(app.id, current.payload, current.idempotencyKey);

    if (result.ok) {
      setAttempt(null);
      notify({ tone: "success", text: `Decision recorded: ${result.data.status === "rejected" ? "Rejected" : "Approved"}.` });
      onDecided(result.data);
      return;
    }
    if (result.status === 409 && result.code === "identity_not_verified") {
      setAttempt(null);
      onIdentityStale();
      notify({
        tone: "identity",
        borrowerId: app.borrower_id,
        text: result.detail ?? "The borrower's identity has not been verified, so this application cannot be approved yet.",
      });
    } else if (result.status === 409) {
      // Someone (possibly us, earlier) already decided. Show the authoritative record, not an error.
      setAttempt(null);
      const fresh = await refetch();
      if (fresh.ok && fresh.data.decision) {
        const by = fresh.data.decision.actor_id;
        notify({
          tone: "warning",
          text: by === me.id ? "You already recorded a decision on this application. Showing it." : `This application was already decided${by ? ` by ${by}` : ""}. Your decision was not recorded.`,
        });
        return;
      }
      notify({ tone: "error", text: result.detail ?? "The decision conflicted with the application's current state. Review it and try again." });
    } else if (isTransient(result.status)) {
      // Outcome unknown: keep the attempt so a retry reuses the same Idempotency-Key.
      setRetryable(true);
      notify({ tone: "error", text: "The decision may not have been recorded because the service could not be reached. Retrying is safe: it will not record a second decision." });
    } else {
      setAttempt(null);
      notify({
        tone: "error",
        text:
          result.status === 422
            ? `The decision was refused: ${result.detail ?? "a business rule prevents it."}`
            : result.status === 401
              ? "Your session has ended. Sign in again, then retry."
              : result.status === 403
                ? "Your role does not allow deciding this application."
                : (result.detail ?? `The decision could not be recorded (${result.code}).`),
      });
    }
    setSubmitting(false);
  }

  function confirm() {
    const next = resolveAttempt(attempt, payload(), () => newIdempotencyKey("decision"));
    setAttempt(next);
    setConfirming(false);
    void send(next);
  }

  const notVerified = identity !== null && identity !== "verified";

  return (
    <section aria-labelledby="decide-heading" className="card">
      <h2 id="decide-heading" className="card-title">
        Record a decision
      </h2>
      <p className="mb-4 text-sm text-text-muted">Decisions are final. Your name, the outcome, the codes and your note are recorded.</p>

      <fieldset>
        <legend className="label">Outcome</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["approve", "reject"] as const).map((o, i) => (
            <label
              key={o}
              className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-button border-2 px-3 font-semibold ${
                outcome === o ? (o === "approve" ? "border-brand-green-text bg-mint-wash" : "border-danger bg-danger-wash") : "border-line"
              }`}
            >
              <input
                ref={i === 0 ? firstOutcomeRef : undefined}
                type="radio"
                name={`outcome-${app.id}`}
                value={o}
                checked={outcome === o}
                disabled={submitting}
                onChange={() => chooseOutcome(o)}
                className="size-4 accent-[var(--color-brand-green-text)]"
              />
              <Icon name={o === "approve" ? "circle-check" : "circle-x"} size={18} />
              {o === "approve" ? "Approve" : "Reject"}
            </label>
          ))}
        </div>
        {errors?.outcome ? <p className="field-error">{errors.outcome}</p> : null}
      </fieldset>

      {outcome === "approve" && notVerified ? (
        <div className="notice-warning mt-4 flex gap-2">
          <Icon name="triangle-alert" size={18} className="mt-0.5 shrink-0 text-warning" />
          <p>
            Identity is <strong>{IDENTITY_STATUS_LABELS[identity!].replace(/^ID (check )?/, "").toLowerCase()}</strong>. The lending service refuses approval until the ID check is verified.{" "}
            <Link href={`/id-checks/${encodeURIComponent(app.borrower_id)}`} className="link">
              Open ID check
            </Link>
          </p>
        </div>
      ) : null}

      {outcome ? (
        <div className="mt-5">
          <ReasonCodePicker codes={codes} outcome={outcome} value={selected} onChange={setSelected} disabled={submitting} error={errors?.codes} />
        </div>
      ) : null}

      <div className="mt-5">
        <label htmlFor={noteId} className="label">
          Internal note — never shown to the borrower
        </label>
        <p id={`${noteId}-hint`} className="hint">
          Optional. What you checked and why, for the audit trail. Up to {NOTE_MAX} characters.
        </p>
        <textarea
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={submitting}
          maxLength={NOTE_MAX}
          rows={4}
          aria-invalid={errors?.note ? true : undefined}
          aria-describedby={`${noteId}-hint`}
          className="input"
        />
        {errors?.note ? <p className="field-error">{errors.note}</p> : null}
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="button" className={outcome === "reject" ? "btn-danger" : "btn-primary"} disabled={submitting} onClick={request}>
          {submitting ? "Recording…" : outcome === "reject" ? "Reject…" : outcome === "approve" ? "Approve…" : "Record decision…"}
        </button>
        {retryable && attempt ? (
          <button type="button" className="btn-secondary" disabled={submitting} onClick={() => void send(attempt)}>
            <Icon name="refresh-cw" size={18} />
            Retry recording decision
          </button>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirming}
        title={outcome === "reject" ? "Confirm rejection" : "Confirm approval"}
        confirmLabel={outcome === "reject" ? "Record rejection" : "Record approval"}
        confirmTone={outcome === "reject" ? "danger" : "primary"}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      >
        <p className="mb-3">This decision is final. The following will be recorded:</p>
        <dl className="space-y-2">
          <div>
            <dt className="font-semibold">Application</dt>
            <dd className="break-all">
              <span className="font-mono">{app.id}</span> ({money(app.amount)})
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Decided by</dt>
            <dd>
              {me.display_name ?? me.email} <span className="font-mono text-text-muted">({me.id})</span>
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Outcome</dt>
            <dd>{outcome === "reject" ? "Rejected" : "Approved"}</dd>
          </div>
          <div>
            <dt className="font-semibold">Reason codes</dt>
            <dd className="font-mono">{[...selected].sort().join(", ")}</dd>
          </div>
          <div>
            <dt className="font-semibold">Internal note</dt>
            <dd className="whitespace-pre-wrap break-words">{note.trim() || "No note"}</dd>
          </div>
        </dl>
      </ConfirmDialog>
    </section>
  );
}
