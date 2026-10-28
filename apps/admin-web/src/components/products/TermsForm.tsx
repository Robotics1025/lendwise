"use client";

import { useId, useRef, useState } from "react";

import { draftProduct, reviseDraft } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { MONTHLY_CAP, PRODUCT_ID, aboveMonthlyCap, rulesFor, draftFromTerms, validateTerms, type TermsDraft, type TermsErrors, type TermsInput, type TermsView, type VersionView } from "@/lib/products";

import { AllowedTermsEditor } from "./AllowedTermsEditor";

import { Icon } from "../Icon";
import { Modal } from "../Modal";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: (version: VersionView) => void;
  /** New product (asks for an id), new version of `productId`, or revision of `revise`. */
  mode: { kind: "new-product" } | { kind: "new-version"; productId: string; from: TermsView | null } | { kind: "revise"; version: VersionView };
}

type Payload = { productId: string; terms: TermsInput; version?: number };

/**
 * Product terms form (product managers). Currency UGX; term unit, allowed terms and repayment style
 * per ADR 0007. The backend validates again and refuses to publish above the interest cap.
 */
export function TermsForm({ open, onClose, onSaved, mode }: Props) {
  const id = useId();
  const initial = mode.kind === "revise" ? draftFromTerms(mode.version.terms) : mode.kind === "new-version" ? draftFromTerms(mode.from) : draftFromTerms(null);
  const [draft, setDraft] = useState<TermsDraft>(initial);
  const [productId, setProductId] = useState(mode.kind === "new-version" ? mode.productId : mode.kind === "revise" ? mode.version.product_id : "");
  const [errors, setErrors] = useState<TermsErrors & { productId?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<Attempt<Payload> | null>(null);

  const title = mode.kind === "new-product" ? "New loan product" : mode.kind === "revise" ? `Revise draft v${mode.version.version}` : `New draft version of ${productId}`;
  const set = <K extends keyof TermsDraft>(key: K, value: TermsDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  async function save() {
    const { errors: found, terms } = validateTerms(draft);
    const idError = mode.kind === "new-product" && !PRODUCT_ID.test(productId.trim()) ? "Use 1-64 letters, digits, - or _ (e.g. salary-advance)." : undefined;
    setErrors({ ...found, productId: idError });
    if (!terms || idError) return;
    const payload: Payload = { productId: productId.trim(), terms, version: mode.kind === "revise" ? mode.version.version : undefined };
    attempt.current = resolveAttempt(attempt.current, payload, () => newIdempotencyKey("product"));
    setBusy(true);
    setProblem(null);
    const key = attempt.current.idempotencyKey;
    const result = payload.version ? await reviseDraft(payload.productId, payload.version, terms, key) : await draftProduct(payload.productId, terms, key);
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
          ? "Only product managers can draft product terms."
          : result.code === "rate_above_cap"
            ? rateAboveCapMessage(result.cap)
            : `The draft was not saved: ${result.detail ?? result.message}`,
    );
  }

  const field = (key: keyof TermsDraft, label: string, hint?: string, mode2: "numeric" | "decimal" = "numeric") => (
    <div>
      <label htmlFor={`${id}-${key}`} className="label">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-${key}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
      <input
        id={`${id}-${key}`}
        className="input tabular-nums"
        inputMode={mode2}
        autoComplete="off"
        value={draft[key] as string}
        onChange={(e) => set(key, e.target.value as never)}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={[hint ? `${id}-${key}-hint` : "", errors[key] ? `${id}-${key}-error` : ""].filter(Boolean).join(" ") || undefined}
      />
      {errors[key] ? (
        <p id={`${id}-${key}-error`} className="field-error">
          {errors[key]}
        </p>
      ) : null}
    </div>
  );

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
        <p className="notice-info">Drafts are not offered to borrowers. A product approver who did not edit the draft must publish it.</p>
        {mode.kind === "new-product" ? (
          <div>
            <label htmlFor={`${id}-pid`} className="label">
              Product id
            </label>
            <input
              id={`${id}-pid`}
              className="input font-mono"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={errors.productId ? true : undefined}
              aria-describedby={errors.productId ? `${id}-pid-error` : undefined}
            />
            {errors.productId ? (
              <p id={`${id}-pid-error`} className="field-error">
                {errors.productId}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("min_amount", "Smallest loan (UGX)", "Whole shillings, e.g. 100000")}
          {field("max_amount", "Largest loan (UGX)", "Whole shillings, e.g. 5000000")}
          <div>
            <label htmlFor={`${id}-unit`} className="label">
              Term unit
            </label>
            <select
              id={`${id}-unit`}
              className="input"
              value={draft.term_unit}
              onChange={(e) => {
                const unit = e.target.value as "day" | "month";
                // Terms in one unit mean nothing in the other; day products are always one payment.
                setDraft((d) => ({
                  ...d,
                  term_unit: unit,
                  allowed_terms: unit === d.term_unit ? d.allowed_terms : [],
                  repayment_style: rulesFor(unit).repayment_style,
                  interest_basis: unit === "day" ? "flat" : d.interest_basis,
                }));
              }}
            >
              <option value="month">Months</option>
              <option value="day">Days</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-style`} className="label">
              Repayment style
            </label>
            <select
              id={`${id}-style`}
              className="input"
              value={draft.repayment_style}
              onChange={(e) => set("repayment_style", e.target.value as "single" | "monthly_instalments")}
              aria-invalid={errors.repayment_style ? true : undefined}
              aria-describedby={errors.repayment_style ? `${id}-style-error` : undefined}
            >
              {draft.term_unit === "day" ? (
                <option value="single">One payment at the end</option>
              ) : (
                <option value="monthly_instalments">Monthly instalments</option>
              )}
            </select>
            <p className="hint">{draft.term_unit === "day" ? "Day products are always repaid in one payment." : "Month products are repaid in monthly instalments."}</p>
            {errors.repayment_style ? (
              <p id={`${id}-style-error`} className="field-error">
                {errors.repayment_style}
              </p>
            ) : null}
          </div>
          <div className="sm:col-span-2">
            <AllowedTermsEditor
              unit={draft.term_unit}
              terms={draft.allowed_terms}
              onChange={(t) => set("allowed_terms", t)}
              error={errors.allowed_terms}
            />
          </div>
          {field("monthly_interest_rate", "Monthly interest rate (%)", "e.g. 2.5 — the backend derives the annual rate", "decimal")}
          <div>
            <label htmlFor={`${id}-basis`} className="label">
              Interest basis
            </label>
            <select
              id={`${id}-basis`}
              className="input"
              value={draft.interest_basis}
              onChange={(e) => set("interest_basis", e.target.value as "reducing" | "flat")}
              aria-invalid={errors.interest_basis ? true : undefined}
              aria-describedby={errors.interest_basis ? `${id}-basis-error` : undefined}
            >
              {rulesFor(draft.term_unit).interest_bases.map((b) => (
                <option key={b} value={b}>
                  {b === "reducing" ? "Reducing balance" : "Flat"}
                </option>
              ))}
            </select>
            {errors.interest_basis ? (
              <p id={`${id}-basis-error`} className="field-error">
                {errors.interest_basis}
              </p>
            ) : null}
          </div>
        </div>
        {aboveMonthlyCap(draft.monthly_interest_rate) ? (
          <p className="notice-warning flex gap-2" data-testid="cap-warning">
            <Icon name="triangle-alert" size={18} className="mt-0.5 shrink-0 text-warning" />
            <span>
              Above the {MONTHLY_CAP}% monthly money-lender cap — you can save this draft, but it cannot be published
              until the rate is at or below the cap. Check with compliance.
            </span>
          </p>
        ) : null}

        <fieldset>
          <legend className="label">Fees</legend>
          {draft.fees.length === 0 ? <p className="hint">No fees. Every fee is shown to the borrower before they accept.</p> : null}
          <ul className="mt-2 space-y-3">
            {draft.fees.map((fee, i) => (
              <li key={i} className="grid gap-2 rounded-button border border-line p-3 sm:grid-cols-[1fr_9rem_8rem_auto] sm:items-end">
                <div>
                  <label className="label" htmlFor={`${id}-fee-${i}-name`}>
                    Fee name
                  </label>
                  <input id={`${id}-fee-${i}-name`} className="input" value={fee.name} onChange={(e) => set("fees", draft.fees.map((f, j) => (j === i ? { ...f, name: e.target.value } : f)))} />
                </div>
                <div>
                  <label className="label" htmlFor={`${id}-fee-${i}-kind`}>
                    Kind
                  </label>
                  <select id={`${id}-fee-${i}-kind`} className="input" value={fee.kind} onChange={(e) => set("fees", draft.fees.map((f, j) => (j === i ? { ...f, kind: e.target.value as "fixed" | "percentage" } : f)))}>
                    <option value="fixed">Fixed (UGX)</option>
                    <option value="percentage">Percentage</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor={`${id}-fee-${i}-value`}>
                    Value
                  </label>
                  <input id={`${id}-fee-${i}-value`} className="input tabular-nums" inputMode="decimal" value={fee.value} onChange={(e) => set("fees", draft.fees.map((f, j) => (j === i ? { ...f, value: e.target.value } : f)))} />
                </div>
                <button type="button" className="btn-ghost btn-sm" onClick={() => set("fees", draft.fees.filter((_, j) => j !== i))} aria-label={`Remove fee ${i + 1}`}>
                  <Icon name="x" size={18} />
                </button>
                {errors[`fee-${i}`] ? <p className="field-error sm:col-span-4">{errors[`fee-${i}`]}</p> : null}
              </li>
            ))}
          </ul>
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => set("fees", [...draft.fees, { name: "", kind: "fixed", value: "" }])}>
            <Icon name="plus" size={16} />
            Add fee
          </button>
        </fieldset>
        <p className="text-sm text-text-muted">
          Currency UGX ·{" "}
          {draft.term_unit === "day" ? "day products charge flat interest: principal × monthly rate × days ÷ 30." : "monthly terms."}
        </p>
        {problem ? (
          <p role="alert" className="alert-error">
            {problem}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** The blocking `422 rate_above_cap` message, quoting the cap the backend reported. */
export function rateAboveCapMessage(cap: string | undefined): string {
  return `Blocked: the monthly interest rate is above the legal cap of ${cap ?? MONTHLY_CAP}% a month. Lower the rate in a new draft before publishing.`;
}
