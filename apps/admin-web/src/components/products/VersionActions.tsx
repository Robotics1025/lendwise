"use client";

import { useId, useRef, useState } from "react";

import { publishVersion, retireVersion } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { MONTHLY_CAP, aboveMonthlyCap, type VersionView } from "@/lib/products";

import { ConfirmDialog } from "../ConfirmDialog";
import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { rateAboveCapMessage } from "./TermsForm";

/**
 * Maker-checker publication: the dialog shows the author(s) next to the approver (you) and blocks
 * confirmation when you edited the version. The backend enforces the same rule.
 */
export function PublishDialog({ version, open, onClose, onDone }: { version: VersionView; open: boolean; onClose: () => void; onDone: (v: VersionView) => void }) {
  const me = useMe();
  const id = useId();
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<{ reference: string }> | null>(null);
  const isAuthor = version.authors.includes(me.id);

  async function publish() {
    if (isAuthor || !reference.trim()) return;
    attempt.current = resolveAttempt(attempt.current, { reference: reference.trim() }, () => newIdempotencyKey("publish"));
    setBusy(true);
    setProblem(null);
    const result = await publishVersion(version.product_id, version.version, reference.trim(), attempt.current.idempotencyKey);
    setBusy(false);
    if (result.ok) {
      attempt.current = null;
      onDone(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(
      isTransient(result.status)
        ? "The service could not be reached. Publishing again is safe."
        : result.code === "rate_above_cap"
          ? rateAboveCapMessage(result.cap)
          : `Not published: ${result.detail ?? result.message}`,
    );
  }

  return (
    <ConfirmDialog
      open={open}
      title={`Publish ${version.product_id} v${version.version}`}
      confirmLabel="Publish version"
      confirmDisabled={isAuthor || !reference.trim()}
      busy={busy}
      onConfirm={() => void publish()}
      onCancel={onClose}
    >
      <p className="mb-3">Publishing opens this version for new applications and closes the previous one. Borrowers see these terms immediately.</p>
      <dl className="grid grid-cols-2 gap-3 rounded-button bg-surface-raised p-3">
        <div>
          <dt className="dl-label">Maker (author)</dt>
          <dd className="font-mono">{version.authors.join(", ")}</dd>
        </div>
        <div>
          <dt className="dl-label">Checker (you)</dt>
          <dd className="font-mono">{me.id}</dd>
        </div>
      </dl>
      {isAuthor ? (
        <p role="alert" className="alert-error mt-3 flex gap-2">
          <Icon name="lock" size={18} className="mt-0.5 shrink-0 text-danger" />
          Maker-checker: you edited this version, so a different product approver must publish it.
        </p>
      ) : (
        <div className="mt-3">
          <label htmlFor={`${id}-ref`} className="label">
            Approval reference
          </label>
          <p className="hint" id={`${id}-ref-hint`}>
            The credit committee or compliance sign-off for these terms.
          </p>
          <input id={`${id}-ref`} aria-describedby={`${id}-ref-hint`} className="input" value={reference} maxLength={200} onChange={(e) => setReference(e.target.value)} />
        </div>
      )}
      {aboveMonthlyCap(version.terms.monthly_interest_rate) && !isAuthor ? (
        <p className="notice-warning mt-3 flex gap-2" data-testid="publish-cap-warning">
          <Icon name="triangle-alert" size={18} className="mt-0.5 shrink-0 text-warning" />
          <span>
            {version.terms.monthly_interest_rate}% a month is above the {MONTHLY_CAP}% money-lender cap. The lending service
            will refuse to publish it.
          </span>
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="alert-error mt-3" data-testid="publish-problem">
          {problem}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}

export function RetireDialog({ version, open, onClose, onDone }: { version: VersionView; open: boolean; onClose: () => void; onDone: (v: VersionView) => void }) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<{ reason: string }> | null>(null);

  async function retire() {
    if (!reason.trim()) return;
    attempt.current = resolveAttempt(attempt.current, { reason: reason.trim() }, () => newIdempotencyKey("retire"));
    setBusy(true);
    setProblem(null);
    const result = await retireVersion(version.product_id, version.version, reason.trim(), attempt.current.idempotencyKey);
    setBusy(false);
    if (result.ok) {
      attempt.current = null;
      onDone(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(isTransient(result.status) ? "The service could not be reached. Retiring again is safe." : `Not retired: ${result.detail ?? result.message}`);
  }

  return (
    <ConfirmDialog
      open={open}
      title={`Retire ${version.product_id} v${version.version}`}
      confirmLabel="Retire version"
      confirmTone="danger"
      confirmDisabled={!reason.trim()}
      busy={busy}
      onConfirm={() => void retire()}
      onCancel={onClose}
    >
      <p className="mb-3">New applications stop at once. Existing applications and loans keep the terms they were given.</p>
      <label htmlFor={`${id}-reason`} className="label">
        Reason
      </label>
      <textarea id={`${id}-reason`} className="input" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      {problem ? (
        <p role="alert" className="alert-error mt-3">
          {problem}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
