"use client";

import type { LimitPolicyView } from "@lendwise/api-types";
import { useId, useRef, useState } from "react";

import { draftLimitPolicy, reviseLimitPolicy } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { draftFromPolicy, validatePolicy, type PolicyDraft, type PolicyErrors } from "@/lib/limits";
import type { LimitPolicyTerms } from "@lendwise/api-types";

import { Icon } from "../Icon";
import { Modal } from "../Modal";

type Mode = { kind: "new"; from: LimitPolicyTerms | null } | { kind: "edit"; policy: LimitPolicyView };
type Payload = { terms: LimitPolicyTerms; version?: number };

/**
 * Draft editor for a limit policy: the levels table (in ascending order), the start level and the
 * number of days overdue after which a loan counts as defaulted. Saving is idempotent per payload.
 */
export function PolicyEditor({ open, mode, onClose, onSaved }: { open: boolean; mode: Mode; onClose: () => void; onSaved: (p: LimitPolicyView) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<PolicyDraft>(() => draftFromPolicy(mode.kind === "edit" ? mode.policy : mode.from));
  const [errors, setErrors] = useState<PolicyErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<Attempt<Payload> | null>(null);
  const title = mode.kind === "edit" ? `Edit draft policy v${mode.policy.version}` : "New draft limit policy";

  const setLevel = (i: number, value: string) => setDraft((d) => ({ ...d, levels: d.levels.map((l, j) => (j === i ? value : l)) }));

  async function save() {
    const { errors: found, terms } = validatePolicy(draft);
    setErrors(found);
    if (!terms) return;
    const payload: Payload = { terms, version: mode.kind === "edit" ? mode.policy.version : undefined };
    attempt.current = resolveAttempt(attempt.current, payload, () => newIdempotencyKey("limit-policy"));
    setBusy(true);
    setProblem(null);
    const key = attempt.current.idempotencyKey;
    const result = payload.version ? await reviseLimitPolicy(payload.version, terms, key) : await draftLimitPolicy(terms, key);
    setBusy(false);
    if (result.ok) {
      attempt.current = null;
      onSaved(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(
      isTransient(result.status)
        ? "The draft may not have been saved because the service could not be reached. Saving again is safe."
        : result.status === 403
          ? "Only the product manager who drafted this policy can edit it."
          : `The draft was not saved: ${result.detail ?? result.message}`,
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving…" : "Save draft"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="notice-info">Drafts do not change any borrower&apos;s limit. A product approver who did not draft it must publish it.</p>
        <fieldset>
          <legend className="label">Levels</legend>
          <p className="hint" id={`${id}-levels-hint`}>
            Lowest first. Each level must be higher than the one before. Borrowers move up one level per on-time repayment.
          </p>
          <ol className="mt-2 space-y-2">
            {draft.levels.map((value, i) => (
              <li key={i} className="grid grid-cols-[4.5rem_1fr_auto] items-start gap-2">
                <span className="flex min-h-11 items-center text-sm font-semibold">Level {i + 1}</span>
                <div>
                  <label htmlFor={`${id}-level-${i}`} className="sr-only">
                    Level {i + 1} limit (UGX)
                  </label>
                  <input
                    id={`${id}-level-${i}`}
                    className="input tabular-nums"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="e.g. 100000"
                    value={value}
                    onChange={(e) => setLevel(i, e.target.value)}
                    aria-invalid={errors[`level-${i}`] ? true : undefined}
                    aria-describedby={errors[`level-${i}`] ? `${id}-level-${i}-error` : `${id}-levels-hint`}
                  />
                  {errors[`level-${i}`] ? (
                    <p id={`${id}-level-${i}-error`} className="field-error">
                      {errors[`level-${i}`]}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn-ghost btn-sm min-h-11"
                  aria-label={`Remove level ${i + 1}`}
                  disabled={draft.levels.length === 1}
                  onClick={() => setDraft((d) => ({ ...d, levels: d.levels.filter((_, j) => j !== i) }))}
                >
                  <Icon name="x" size={18} />
                </button>
              </li>
            ))}
          </ol>
          {errors.levels ? <p className="field-error">{errors.levels}</p> : null}
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => setDraft((d) => ({ ...d, levels: [...d.levels, ""] }))}>
            <Icon name="plus" size={16} />
            Add level
          </button>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-start`} className="label">
              Start level
            </label>
            <p className="hint" id={`${id}-start-hint`}>
              Where new borrowers begin, and where a default drops them.
            </p>
            <select
              id={`${id}-start`}
              className="input"
              value={draft.start_level}
              onChange={(e) => setDraft((d) => ({ ...d, start_level: e.target.value }))}
              aria-invalid={errors.start_level ? true : undefined}
              aria-describedby={[`${id}-start-hint`, errors.start_level ? `${id}-start-error` : ""].filter(Boolean).join(" ")}
            >
              {draft.levels.map((_, i) => (
                <option key={i} value={String(i + 1)}>
                  Level {i + 1}
                </option>
              ))}
            </select>
            {errors.start_level ? (
              <p id={`${id}-start-error`} className="field-error">
                {errors.start_level}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor={`${id}-days`} className="label">
              Default after (days overdue)
            </label>
            <p className="hint" id={`${id}-days-hint`}>
              Beyond this a loan counts as defaulted: the borrower drops to the start level and is frozen until repaid.
            </p>
            <input
              id={`${id}-days`}
              className="input tabular-nums"
              inputMode="numeric"
              autoComplete="off"
              value={draft.default_after_days}
              onChange={(e) => setDraft((d) => ({ ...d, default_after_days: e.target.value }))}
              aria-invalid={errors.default_after_days ? true : undefined}
              aria-describedby={[`${id}-days-hint`, errors.default_after_days ? `${id}-days-error` : ""].filter(Boolean).join(" ")}
            />
            {errors.default_after_days ? (
              <p id={`${id}-days-error`} className="field-error">
                {errors.default_after_days}
              </p>
            ) : null}
          </div>
        </div>
        {problem ? (
          <p role="alert" className="alert-error">
            {problem}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
