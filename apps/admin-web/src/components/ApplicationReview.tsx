"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { fetchApplication, submitDecision, type ApiResult } from "@/lib/api-client";
import { REASON_MAX, REASON_MIN, resolveAttempt, validateReason, type DecisionAttempt } from "@/lib/decision";
import { formatMoney, outcomeLabel } from "@/lib/format";
import { isDecided, type ApiError, type ApplicationView, type DecisionOutcome } from "@/lib/types";
import { ApplicationDetails } from "./ApplicationDetails";
import { ConfirmDialog } from "./ConfirmDialog";
import { DecisionRecordView } from "./DecisionRecordView";

type Load =
  | { kind: "loading" }
  | { kind: "error"; status: number; error: ApiError }
  | { kind: "loaded"; app: ApplicationView };

type Notice = { tone: "info" | "success" | "warning" | "error"; text: string } | null;

function describeLoadError(status: number, error: ApiError): string {
  if (status === 401) return "You are not signed in. Use the dev sign-in page to continue.";
  if (status === 403) return "Your account is not permitted to view this application.";
  if (status === 404) return "No application exists with that id.";
  if (status === 0 || status >= 500) return "The lending service could not be reached. Try again shortly.";
  return error.detail || `Unexpected error (${error.error}).`;
}

function isTransient(status: number): boolean {
  return status === 0 || status >= 500;
}

interface Props {
  applicationId: string;
  actorId: string;
}

export function ApplicationReview({ applicationId, actorId }: Props) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<DecisionOutcome | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  // The in-flight / last failed attempt. Its Idempotency-Key is reused on retry.
  const [attempt, setAttempt] = useState<DecisionAttempt | null>(null);
  const [retryable, setRetryable] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const reasonId = useId();
  const reasonHintId = useId();
  const reasonErrorId = useId();

  const reload = useCallback(async (): Promise<ApiResult<ApplicationView>> => {
    const result = await fetchApplication(applicationId);
    setLoad(result.ok ? { kind: "loaded", app: result.data } : { kind: "error", status: result.status, error: result.error });
    return result;
  }, [applicationId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  function requestDecision(outcome: DecisionOutcome) {
    const error = validateReason(reason);
    setReasonError(error);
    if (error) {
      reasonRef.current?.focus();
      return;
    }
    setConfirming(outcome);
  }

  async function send(current: DecisionAttempt) {
    setSubmitting(true);
    setRetryable(false);
    setNotice({ tone: "info", text: `Recording decision: ${outcomeLabel(current.outcome)}…` });
    const result = await submitDecision(applicationId, { outcome: current.outcome, reason: current.reason }, current.idempotencyKey);

    if (result.ok) {
      setLoad({ kind: "loaded", app: result.data });
      setAttempt(null);
      setReason("");
      setNotice({ tone: "success", text: `Decision recorded: ${outcomeLabel(current.outcome)}.` });
    } else if (result.status === 409) {
      // Someone (possibly us, earlier) already decided. Show the authoritative record instead of an error.
      setAttempt(null);
      const fresh = await reload();
      if (fresh.ok && isDecided(fresh.data)) {
        const by = fresh.data.decision?.actor_id;
        setNotice({
          tone: "warning",
          text:
            by === actorId
              ? "This application already has a decision recorded by you. Showing the recorded decision."
              : `This application was already decided${by ? ` by ${by}` : ""}. Your decision was not recorded. Showing the existing decision.`,
        });
      } else {
        setNotice({
          tone: "error",
          text: result.error.detail || "The decision conflicted with another request. Review the application and try again.",
        });
      }
    } else if (isTransient(result.status)) {
      // Outcome unknown: keep the attempt so a retry reuses the same Idempotency-Key.
      setRetryable(true);
      setNotice({
        tone: "error",
        text: "The decision may not have been recorded because the service could not be reached. Retrying is safe: it will not record a second decision.",
      });
    } else {
      setAttempt(null);
      const text =
        result.status === 422
          ? `The decision was refused: ${result.error.detail || "a business rule prevents it."}`
          : result.status === 401
            ? "Your session has expired. Sign in again (dev) and retry."
            : result.status === 403
              ? "You are not permitted to decide this application."
              : result.error.detail || `The decision could not be recorded (${result.error.error}).`;
      setNotice({ tone: "error", text });
    }
    setSubmitting(false);
  }

  function confirm() {
    if (!confirming) return;
    const next = resolveAttempt(attempt, confirming, reason);
    setAttempt(next);
    setConfirming(null);
    void send(next);
  }

  function retry() {
    if (attempt) void send(attempt);
  }

  const noticeClass = notice
    ? {
        info: "border-sky-600 bg-sky-50 text-sky-950 dark:bg-sky-950/40 dark:text-sky-100",
        success: "border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100",
        warning: "border-amber-600 bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100",
        error: "border-red-600 bg-red-50 text-red-950 dark:bg-red-950/40 dark:text-red-100",
      }[notice.tone]
    : "";

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite" aria-atomic="true" className={notice ? `rounded-md border-l-4 p-3 text-sm ${noticeClass}` : "sr-only"}>
        {notice?.text ?? (load.kind === "loading" ? "Loading application…" : "")}
      </div>

      {load.kind === "loading" && <p className="text-slate-600 dark:text-slate-300">Loading application…</p>}

      {load.kind === "error" && (
        <div role="alert" className="card border-l-4 border-red-600">
          <h2 className="card-title">Could not load application</h2>
          <p>{describeLoadError(load.status, load.error)}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {load.status === 401 ? (
              <Link href="/dev/sign-in" className="btn btn-primary">Go to dev sign-in</Link>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={() => void reload()}>Try again</button>
            )}
            <Link href="/" className="btn btn-secondary">Look up another application</Link>
          </div>
        </div>
      )}

      {load.kind === "loaded" && (
        <>
          <ApplicationDetails app={load.app} />
          {isDecided(load.app) ? (
            load.app.decision ? (
              <DecisionRecordView decision={load.app.decision} />
            ) : (
              <section className="card">
                <h2 className="card-title">Decided</h2>
                <p>This application is {load.app.status}, but no decision record was returned.</p>
              </section>
            )
          ) : (
            <section aria-labelledby="decide-heading" className="card">
              <h2 id="decide-heading" className="card-title">Record a decision</h2>
              <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
                Decisions are <strong>final</strong>. Your officer id, the outcome and the reason are recorded permanently.
              </p>
              <label htmlFor={reasonId} className="block font-medium">
                Reason <span aria-hidden="true">(required)</span>
              </label>
              <p id={reasonHintId} className="mb-1 text-sm text-slate-600 dark:text-slate-300">
                At least {REASON_MIN} characters. Explain the basis for the decision.
              </p>
              <textarea
                id={reasonId}
                ref={reasonRef}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(validateReason(e.target.value));
                }}
                disabled={submitting}
                required
                maxLength={REASON_MAX}
                rows={4}
                aria-invalid={reasonError ? true : undefined}
                aria-describedby={reasonError ? `${reasonHintId} ${reasonErrorId}` : reasonHintId}
                className="w-full rounded-md border border-slate-400 bg-white p-2 text-slate-900 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100"
              />
              {reasonError && (
                <p id={reasonErrorId} className="mt-1 text-sm font-medium text-red-700 dark:text-red-400">
                  {reasonError}
                </p>
              )}
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <button type="button" className="btn btn-approve" disabled={submitting} onClick={() => requestDecision("approve")}>
                  Approve…
                </button>
                <button type="button" className="btn btn-reject" disabled={submitting} onClick={() => requestDecision("reject")}>
                  Reject…
                </button>
                {retryable && attempt && (
                  <button type="button" className="btn btn-secondary" disabled={submitting} onClick={retry}>
                    Retry recording decision
                  </button>
                )}
              </div>
              {submitting && <p className="mt-3 text-sm" aria-hidden="true">Submitting…</p>}
            </section>
          )}

          <ConfirmDialog
            open={confirming !== null}
            title={confirming === "reject" ? "Confirm rejection" : "Confirm approval"}
            confirmLabel={confirming === "reject" ? "Record rejection" : "Record approval"}
            confirmTone={confirming ?? "approve"}
            onConfirm={confirm}
            onCancel={() => setConfirming(null)}
          >
            <p className="mb-3">This decision is irreversible. The following will be recorded:</p>
            <dl className="space-y-2">
              <div>
                <dt className="font-medium">Application</dt>
                <dd className="font-mono break-all">
                  {load.app.id} ({formatMoney(load.app.amount, load.app.currency)})
                </dd>
              </div>
              <div>
                <dt className="font-medium">Decided by</dt>
                <dd className="font-mono">{actorId}</dd>
              </div>
              <div>
                <dt className="font-medium">Outcome</dt>
                <dd>{confirming ? outcomeLabel(confirming) : ""}</dd>
              </div>
              <div>
                <dt className="font-medium">Reason</dt>
                <dd className="whitespace-pre-wrap break-words">{reason.trim()}</dd>
              </div>
            </dl>
          </ConfirmDialog>
        </>
      )}
    </div>
  );
}
