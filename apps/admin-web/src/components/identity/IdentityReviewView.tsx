"use client";

import type { IdentityDecisionRequest, IdentityReview } from "@lendwise/api-types";
import Link from "next/link";
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";

import { decideIdentity, getIdentityReview, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatIsoDate, waitingLabel } from "@/lib/format";
import { CHECKLIST, REJECT_CODES, VERIFY_CODE, ageOn, reasonLabel, type ChecklistId } from "@/lib/identity";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { can } from "@/lib/roles";

import { IdentityStatusChip } from "../Chips";
import { ConfirmDialog } from "../ConfirmDialog";
import { Icon } from "../Icon";
import { Fields } from "../review/Fields";
import { useMe } from "../shell/MeContext";
import { ErrorState, LoadingState } from "../StateViews";
import { StatBlock, StatBlocks } from "../Stats";
import { DocumentImage } from "./DocumentImage";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; review: IdentityReview };
type Notice = { tone: "info" | "success" | "warning" | "error"; text: string } | null;
const NOTE_MAX = 1000;

/** Officer review of one identity (ADR 0006). Auditors get the details read-only and no images. */
export function IdentityReviewView({ accountId }: { accountId: string }) {
  const me = useMe();
  const canSeeImages = can(me.roles, "identityDocuments");
  const canDecide = can(me.roles, "decideIdentity");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [notice, setNotice] = useState<Notice>(null);

  const fetchReview = useCallback(async () => {
    const result = await getIdentityReview(accountId);
    setLoad(result.ok ? { kind: "loaded", review: result.data } : { kind: "error", error: result });
    return result;
  }, [accountId]);

  useEffect(() => {
    void fetchReview();
  }, [fetchReview]);

  if (load.kind === "loading") return <LoadingState label="Loading ID check…" rows={5} />;
  if (load.kind === "error") {
    return (
      <div className="space-y-4">
        <h1 className="page-title">ID check</h1>
        <ErrorState error={load.error} onRetry={() => void fetchReview()} title="Couldn't load this ID check" />
        <Link href="/id-checks" className="link inline-flex min-h-11 items-center">
          Back to ID checks
        </Link>
      </div>
    );
  }

  const r = load.review;
  const name = r.full_name ?? "this borrower";
  const age = ageOn(r.date_of_birth, new Date());
  const has = (kind: string) => r.documents.some((d) => d.kind === kind);
  const decided = r.status === "verified" || r.status === "rejected";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/id-checks" className="link mb-2 inline-flex min-h-11 items-center gap-1 text-sm">
          <Icon name="arrow-left" size={16} />
          ID checks
        </Link>
        <h1 className="page-title">{r.full_name ?? r.account_id}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <IdentityStatusChip status={r.status} />
          {r.submitted_at ? <span className="text-sm text-text-muted">Submitted {formatDateTime(r.submitted_at)}</span> : null}
        </div>
      </div>

      <StatBlocks label="ID check figures">
        <StatBlock colour="navy" icon="user" label="Age" value={age === null ? "—" : `${age} years`} />
        <StatBlock colour="green" icon="image" label="Photos uploaded" value={`${r.documents.length} of 3`} />
        <StatBlock colour="blue" icon="calendar-check" label="Submitted" value={r.submitted_at ? formatIsoDate(r.submitted_at.slice(0, 10)) : "—"} />
        <StatBlock colour="coral" icon="hourglass" label={decided ? "Decided" : "Waiting"} value={decided ? formatIsoDate(r.decided_at?.slice(0, 10) ?? null) : waitingLabel(r.submitted_at, new Date())} />
      </StatBlocks>

      <div role="status" className={notice ? { info: "notice-info", success: "alert-success", warning: "notice-warning", error: "alert-error" }[notice.tone] : "sr-only"}>
        {notice?.text}
      </div>

      <section aria-labelledby="details-heading" className="card">
        <h2 id="details-heading" className="card-title">
          Details
        </h2>
        <Fields
          columns={3}
          rows={[
            ["Full name (account)", r.full_name ?? "—"],
            ["Email", <span key="e" className="break-all">{r.email ?? "—"}</span>],
            ["Mobile Money number", <span key="m" className="font-mono">{r.mobile_money_number ?? "—"}</span>],
            ["NIN", <span key="n" className="font-mono">{r.nin ?? "—"}</span>],
            ["Card number", <span key="c" className="font-mono">{r.card_number ?? "—"}</span>],
            ["Date of birth", formatIsoDate(r.date_of_birth)],
            ["Age", age === null ? "—" : `${age} years`],
            ["Account id", <span key="a" className="font-mono text-xs">{r.account_id}</span>],
          ]}
        />
      </section>

      <section aria-labelledby="documents-heading" className="card">
        <h2 id="documents-heading" className="card-title">
          ID photos
        </h2>
        {canSeeImages ? (
          <div className="grid gap-4 sm:grid-cols-3">
            {(["id_front", "id_back", "selfie"] as const).map((kind) => (
              <DocumentImage key={kind} accountId={r.account_id} kind={kind} name={name} uploaded={has(kind)} />
            ))}
          </div>
        ) : (
          <p className="notice-info flex gap-2">
            <Icon name="lock" size={18} className="mt-0.5 shrink-0 text-info" />
            ID images are only shown to loan officers and credit managers. Auditors see the review record without the photos.
          </p>
        )}
      </section>

      {decided ? (
        <section aria-labelledby="outcome-heading" className={`card border-l-4 ${r.status === "verified" ? "border-l-brand-green-text" : "border-l-danger"}`}>
          <h2 id="outcome-heading" className="card-title flex items-center gap-2">
            <Icon name={r.status === "verified" ? "shield-check" : "circle-x"} size={22} className={r.status === "verified" ? "text-brand-green-text" : "text-danger"} />
            {r.status === "verified" ? "Identity verified" : "Identity rejected"}
          </h2>
          <Fields
            rows={[
              ["Decided by", <span key="b" className="font-mono">{r.decided_by ?? "—"}</span>],
              ["Decided at", formatDateTime(r.decided_at)],
              ["Reason", <span key="r"><span className="font-mono">{r.reason_code ?? "—"}</span> · {reasonLabel(r.reason_code)}</span>],
              ["Internal note", r.note ? <span key="n" className="whitespace-pre-wrap">{r.note}</span> : <span key="n" className="text-text-muted">No note</span>],
            ]}
          />
          {r.status === "rejected" ? <p className="mt-4 text-sm text-text-muted">The borrower can correct their details and submit again; it will come back to Pending.</p> : null}
        </section>
      ) : null}

      {r.status === "pending" && canDecide ? (
        <IdentityDecision
          review={r}
          canSeeImages={canSeeImages}
          onDone={(next, text) => {
            setLoad({ kind: "loaded", review: next });
            setNotice({ tone: "success", text });
          }}
          onConflict={async (detail) => {
            const fresh = await fetchReview();
            setNotice(
              fresh.ok && fresh.data.status !== "pending"
                ? { tone: "warning", text: `This ID check was already decided${fresh.data.decided_by ? ` by ${fresh.data.decided_by}` : ""}. Your decision was not recorded.` }
                : { tone: "error", text: detail ?? "This ID check is no longer pending." },
            );
          }}
          setNotice={setNotice}
        />
      ) : null}

      {r.status === "pending" && !canDecide ? (
        <p className="notice-info flex gap-2">
          <Icon name="eye" size={18} className="mt-0.5 shrink-0 text-info" />
          Read-only: your role can view ID checks but not decide them.
        </p>
      ) : null}

      {r.status === "in_progress" || r.status === "not_started" ? (
        <p className="notice-info">The borrower hasn&apos;t submitted their ID yet. It appears under Pending once they do.</p>
      ) : null}
    </div>
  );
}

function IdentityDecision({
  review,
  canSeeImages,
  onDone,
  onConflict,
  setNotice,
}: {
  review: IdentityReview;
  canSeeImages: boolean;
  onDone: (review: IdentityReview, text: string) => void;
  onConflict: (detail: string | null) => Promise<void>;
  setNotice: (n: Notice) => void;
}) {
  const me = useMe();
  const id = useId();
  const hasSelfie = review.documents.some((d) => d.kind === "selfie");
  const applicable = CHECKLIST.filter((c) => c.id !== "photo" || hasSelfie);
  const [checked, setChecked] = useState<Set<ChecklistId>>(new Set());
  const [outcome, setOutcome] = useState<"verify" | "reject" | null>(null);
  const [rejectCode, setRejectCode] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState<Attempt<IdentityDecisionRequest> | null>(null);
  const [retryable, setRetryable] = useState(false);

  const allChecked = applicable.every((c) => checked.has(c.id));
  const firstFailed = applicable.find((c) => !checked.has(c.id));

  const values: Record<ChecklistId, ReactNode> = {
    name: review.full_name ?? "—",
    numbers: (
      <span className="font-mono">
        NIN {review.nin ?? "—"}
        <br />
        Card {review.card_number ?? "—"}
      </span>
    ),
    dob: `${formatIsoDate(review.date_of_birth)}${ageOn(review.date_of_birth, new Date()) !== null ? ` (age ${ageOn(review.date_of_birth, new Date())})` : ""}`,
    photo: hasSelfie ? "Compare the ID photo with the selfie" : "No selfie uploaded",
    condition: "Look at both sides of the card",
  };

  function request() {
    if (!outcome) return setError("Choose Verify or Reject.");
    if (outcome === "verify" && !allChecked) return setError("Tick every check before verifying. If something doesn't match, reject instead.");
    if (outcome === "reject" && !rejectCode) return setError("Choose the reason for rejecting.");
    if (note.trim().length > NOTE_MAX) return setError(`Keep the note to ${NOTE_MAX} characters.`);
    setError(null);
    setConfirming(true);
  }

  async function send(current: Attempt<IdentityDecisionRequest>) {
    setSubmitting(true);
    setRetryable(false);
    setNotice({ tone: "info", text: "Recording ID decision…" });
    const result = await decideIdentity(review.account_id, current.payload, current.idempotencyKey);
    setSubmitting(false);
    if (result.ok) {
      setAttempt(null);
      onDone(result.data, result.data.status === "verified" ? "Identity verified. The borrower's applications can now be approved." : "Identity rejected. The borrower will see the reason and can resubmit.");
    } else if (result.status === 409) {
      setAttempt(null);
      await onConflict(result.detail);
    } else if (isTransient(result.status)) {
      setRetryable(true);
      setNotice({ tone: "error", text: "The decision may not have been recorded because the service could not be reached. Retrying is safe: it will not record a second decision." });
    } else {
      setAttempt(null);
      setNotice({
        tone: "error",
        text: result.status === 422 ? `The decision was refused: ${result.detail ?? "a rule prevents it."}` : result.status === 403 ? "Your role does not allow deciding ID checks." : result.message,
      });
    }
  }

  function confirm() {
    const payload: IdentityDecisionRequest = { outcome: outcome!, reason_code: outcome === "verify" ? VERIFY_CODE : rejectCode!, note: note.trim() };
    const next = resolveAttempt(attempt, payload, () => newIdempotencyKey("identity"));
    setAttempt(next);
    setConfirming(false);
    void send(next);
  }

  const toggle = (c: ChecklistId) =>
    setChecked((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });

  return (
    <>
      <section aria-labelledby={`${id}-check`} className="card">
        <h2 id={`${id}-check`} className="card-title">
          Checklist
        </h2>
        <p className="mb-4 text-sm text-text-muted">
          Compare what the borrower entered with {canSeeImages ? "the photos above" : "the ID"}. Tick each line that matches.
        </p>
        <table className="rtable w-full border-collapse text-sm">
          <caption className="sr-only">Identity checklist: account details against the ID</caption>
          <thead>
            <tr>
              <th scope="col" className="th">Check</th>
              <th scope="col" className="th">Borrower entered</th>
              <th scope="col" className="th w-36">On the ID</th>
            </tr>
          </thead>
          <tbody>
            {CHECKLIST.map((c) => {
              const na = c.id === "photo" && !hasSelfie;
              return (
                <tr key={c.id}>
                  <td className="td font-semibold" data-label="Check">
                    {c.label}
                  </td>
                  <td className="td" data-label="Borrower entered">
                    {values[c.id]}
                  </td>
                  <td className="td" data-label="On the ID">
                    {na ? (
                      <span className="text-text-muted">Not applicable</span>
                    ) : (
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked.has(c.id)}
                          onChange={() => toggle(c.id)}
                          disabled={submitting}
                          aria-label={`${c.label}: matches`}
                          className="size-5 accent-[var(--color-brand-green-text)]"
                        />
                        <span aria-hidden="true">Matches</span>
                      </label>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section aria-labelledby={`${id}-decide`} className="card">
        <h2 id={`${id}-decide`} className="card-title">
          Decision
        </h2>
        <fieldset>
          <legend className="label">Outcome</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-md">
            {(["verify", "reject"] as const).map((o) => (
              <label
                key={o}
                className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-button border-2 px-3 font-semibold ${
                  outcome === o ? (o === "verify" ? "border-brand-green-text bg-mint-wash" : "border-danger bg-danger-wash") : "border-line"
                }`}
              >
                <input
                  type="radio"
                  name={`${id}-outcome`}
                  checked={outcome === o}
                  disabled={submitting}
                  onChange={() => {
                    setOutcome(o);
                    setError(null);
                    if (o === "reject" && !rejectCode && firstFailed) setRejectCode(firstFailed.rejectCode);
                  }}
                  className="size-4 accent-[var(--color-brand-green-text)]"
                />
                <Icon name={o === "verify" ? "shield-check" : "circle-x"} size={18} />
                {o === "verify" ? "Verify" : "Reject"}
              </label>
            ))}
          </div>
        </fieldset>

        {outcome === "verify" ? (
          <p className="mt-4 text-sm">
            Reason code: <span className="font-mono font-semibold">{VERIFY_CODE}</span> · Identity confirmed.{" "}
            {!allChecked ? <span className="text-warning">{applicable.length - checked.size} check(s) still unticked.</span> : null}
          </p>
        ) : null}

        {outcome === "reject" ? (
          <fieldset className="mt-5">
            <legend className="label">Reason for rejecting</legend>
            <p className="hint">The borrower sees the matching message, never your note.</p>
            <ul className="mt-2 space-y-2">
              {REJECT_CODES.map((c) => (
                <li key={c.code}>
                  <label className={`flex min-h-11 cursor-pointer gap-3 rounded-button border px-3 py-2.5 ${rejectCode === c.code ? "border-danger bg-danger-wash" : "border-line"}`}>
                    <input
                      type="radio"
                      name={`${id}-reason`}
                      checked={rejectCode === c.code}
                      onChange={() => setRejectCode(c.code)}
                      disabled={submitting}
                      className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand-green-text)]"
                    />
                    <span className="text-sm">
                      <span className="font-semibold">
                        <span className="font-mono">{c.code}</span> · {c.label}
                      </span>
                      <span className="block text-text-muted">{c.hint}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}

        <div className="mt-5">
          <label htmlFor={`${id}-note`} className="label">
            Internal note — never shown to the borrower
          </label>
          <textarea id={`${id}-note`} className="input" rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} disabled={submitting} />
        </div>

        {error ? (
          <p role="alert" className="field-error">
            <Icon name="circle-alert" size={16} />
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button type="button" className={outcome === "reject" ? "btn-danger" : "btn-primary"} onClick={request} disabled={submitting}>
            {submitting ? "Recording…" : outcome === "reject" ? "Reject…" : outcome === "verify" ? "Verify…" : "Record decision…"}
          </button>
          {retryable && attempt ? (
            <button type="button" className="btn-secondary" onClick={() => void send(attempt)} disabled={submitting}>
              <Icon name="refresh-cw" size={18} />
              Retry recording decision
            </button>
          ) : null}
        </div>
      </section>

      <ConfirmDialog
        open={confirming}
        title={outcome === "reject" ? "Confirm ID rejection" : "Confirm ID verification"}
        confirmLabel={outcome === "reject" ? "Reject ID" : "Verify ID"}
        confirmTone={outcome === "reject" ? "danger" : "primary"}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      >
        <dl className="space-y-2">
          <div>
            <dt className="font-semibold">Borrower</dt>
            <dd>
              {review.full_name ?? review.account_id} <span className="font-mono text-text-muted">({review.nin ?? "no NIN"})</span>
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Outcome</dt>
            <dd>{outcome === "reject" ? "Reject" : "Verify"}</dd>
          </div>
          <div>
            <dt className="font-semibold">Reason code</dt>
            <dd>
              <span className="font-mono">{outcome === "reject" ? rejectCode : VERIFY_CODE}</span> · {reasonLabel(outcome === "reject" ? rejectCode : VERIFY_CODE)}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Decided by</dt>
            <dd>{me.display_name ?? me.email}</dd>
          </div>
          <div>
            <dt className="font-semibold">Internal note</dt>
            <dd className="whitespace-pre-wrap break-words">{note.trim() || "No note"}</dd>
          </div>
        </dl>
      </ConfirmDialog>
    </>
  );
}
