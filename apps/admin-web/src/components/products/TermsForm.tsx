"use client";

import { Info, Plus, TriangleAlert, X } from "lucide-react";
import { useId, useRef, useState } from "react";

import { notify } from "@/components/app/notify";
import { describedBy, Field, FieldError, FormDialog, Problem } from "@/components/settings/FormDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { draftProduct, reviseDraft } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { MONTHLY_CAP, PRODUCT_ID, aboveMonthlyCap, draftFromTerms, rulesFor, validateTerms, type TermsDraft, type TermsErrors, type TermsInput, type TermsView, type VersionView } from "@/lib/products";

import { AllowedTermsEditor } from "./AllowedTermsEditor";
import type { RepaymentStyle } from "@lendwise/api-types";

export type TermsFormMode = { kind: "new-product" } | { kind: "new-version"; productId: string; from: TermsView | null } | { kind: "revise"; version: VersionView };
type Payload = { productId: string; terms: TermsInput; version?: number };

/** The blocking `422 rate_above_cap` message, quoting the cap the backend reported. */
export function rateAboveCapMessage(cap: string | undefined): string {
  return `Blocked: the monthly interest rate is above the legal cap of ${cap ?? MONTHLY_CAP}% a month. Lower the rate in a new draft before publishing.`;
}

/**
 * Product terms (product managers). Currency UGX; term unit, allowed terms and repayment style per
 * ADR 0007. Saving is idempotent per payload; the backend validates again and refuses to publish
 * above the interest cap.
 */
export function TermsForm({ mode, onClose, onSaved }: { mode: TermsFormMode; onClose: () => void; onSaved: (version: VersionView) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<TermsDraft>(() => draftFromTerms(mode.kind === "revise" ? mode.version.terms : mode.kind === "new-version" ? mode.from : null));
  const [productId, setProductId] = useState(mode.kind === "new-version" ? mode.productId : mode.kind === "revise" ? mode.version.product_id : "");
  const [errors, setErrors] = useState<TermsErrors & { productId?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<Attempt<Payload> | null>(null);

  const title = mode.kind === "new-product" ? "New loan product" : mode.kind === "revise" ? `Change draft version ${mode.version.version}` : `New draft version of ${productId}`;
  const set = <K extends keyof TermsDraft>(key: K, value: TermsDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setFee = (i: number, change: Partial<TermsDraft["fees"][number]>) => set("fees", draft.fees.map((f, j) => (j === i ? { ...f, ...change } : f)));

  async function save() {
    const { errors: found, terms } = validateTerms(draft);
    const idError = mode.kind === "new-product" && !PRODUCT_ID.test(productId.trim()) ? "Use 1 to 64 letters, digits, - or _ (for example salary-advance)." : undefined;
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
      notify.success(mode.kind === "revise" ? "Draft saved" : "Draft created", `Version ${result.data.version} of ${result.data.product_id}. A product approver can now publish it.`);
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

  const text = (key: "min_amount" | "max_amount" | "monthly_interest_rate", label: string, hint: string, inputMode: "numeric" | "decimal" = "numeric") => (
    <Field id={`${id}-${key}`} label={label} hint={hint} error={errors[key]}>
      <Input
        id={`${id}-${key}`}
        className="tabular-nums"
        inputMode={inputMode}
        autoComplete="off"
        value={draft[key]}
        onChange={(e) => set(key, e.target.value)}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={describedBy(`${id}-${key}`, hint, errors[key])}
      />
    </Field>
  );

  return (
    <FormDialog
      wide
      onClose={onClose}
      title={title}
      description="Drafts are not offered to customers. A product approver who did not edit the draft must publish it."
      submitLabel="Save draft"
      busy={busy}
      onSubmit={() => void save()}
    >
      {mode.kind === "new-product" ? (
        <Field id={`${id}-pid`} label="Product id" hint="Letters, digits, - or _, for example salary-advance. It can't be changed later." error={errors.productId}>
          <Input
            id={`${id}-pid`}
            className="font-mono"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={errors.productId ? true : undefined}
            aria-describedby={describedBy(`${id}-pid`, true, errors.productId)}
          />
        </Field>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {text("min_amount", "Smallest loan (UGX)", "Whole shillings, e.g. 100000")}
        {text("max_amount", "Largest loan (UGX)", "Whole shillings, e.g. 5000000")}
        <Field id={`${id}-unit`} label="Term unit">
          <Select
            value={draft.term_unit}
            onValueChange={(value) => {
              const unit = value as "day" | "month";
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
            <SelectTrigger id={`${id}-unit`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="month">Months</SelectItem>
              <SelectItem value="day">Days</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field
          id={`${id}-style`}
          label="Repayment"
          hint={draft.term_unit === "day" ? "Day products are always repaid in one payment." : "Month products are repaid every month."}
          error={errors.repayment_style}
        >
          <Select value={draft.repayment_style} onValueChange={(v) => set("repayment_style", v as RepaymentStyle)}>
            <SelectTrigger id={`${id}-style`} className="w-full" aria-describedby={describedBy(`${id}-style`, true, errors.repayment_style)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {draft.term_unit === "day" ? (
                <>
                  <SelectItem value="weekly_instalments">Weekly payments</SelectItem>
                  <SelectItem value="single">One payment at the end</SelectItem>
                </>
              ) : (
                <SelectItem value="monthly_instalments">Monthly payments</SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <AllowedTermsEditor unit={draft.term_unit} terms={draft.allowed_terms} onChange={(t) => set("allowed_terms", t)} error={errors.allowed_terms} />

      <div className="grid gap-4 sm:grid-cols-2">
        {text("monthly_interest_rate", "Monthly interest rate (%)", "e.g. 2.5. The annual rate is worked out for you.", "decimal")}
        <Field id={`${id}-basis`} label="Interest worked out on" error={errors.interest_basis}>
          <Select value={draft.interest_basis} onValueChange={(v) => set("interest_basis", v as "reducing" | "flat")}>
            <SelectTrigger id={`${id}-basis`} className="w-full" aria-describedby={describedBy(`${id}-basis`, false, errors.interest_basis)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {rulesFor(draft.term_unit).interest_bases.map((b) => (
                <SelectItem key={b} value={b}>
                  {b === "reducing" ? "What is still owed (reducing)" : "The amount lent (flat)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      {aboveMonthlyCap(draft.monthly_interest_rate) ? (
        <Alert variant="warning" data-testid="cap-warning">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>
            Above the {MONTHLY_CAP}% monthly money-lender cap: you can save this draft, but it cannot be published until the rate is at or below the cap. Check with compliance.
          </AlertDescription>
        </Alert>
      ) : null}

      <fieldset className="grid gap-3">
        <legend className="mb-1.5 text-sm font-medium">Fees</legend>
        {draft.fees.length === 0 ? <p className="text-xs text-muted-foreground">No fees. Every fee is shown to the customer before they accept.</p> : null}
        {draft.fees.length ? (
          <ul className="grid gap-3">
            {draft.fees.map((fee, i) => (
              <li key={i} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-[1fr_9rem_8rem_auto] sm:items-end">
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-fee-${i}-name`}>Fee name</Label>
                  <Input id={`${id}-fee-${i}-name`} value={fee.name} onChange={(e) => setFee(i, { name: e.target.value })} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-fee-${i}-kind`}>Kind</Label>
                  <Select value={fee.kind} onValueChange={(v) => setFee(i, { kind: v as "fixed" | "percentage" })}>
                    <SelectTrigger id={`${id}-fee-${i}-kind`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="fixed">Fixed (UGX)</SelectItem>
                      <SelectItem value="percentage">Percentage</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-fee-${i}-value`}>Value</Label>
                  <Input id={`${id}-fee-${i}-value`} className="tabular-nums" inputMode="decimal" value={fee.value} onChange={(e) => setFee(i, { value: e.target.value })} />
                </div>
                <Button type="button" variant="ghost" size="icon" onClick={() => set("fees", draft.fees.filter((_, j) => j !== i))} aria-label={`Remove fee ${i + 1}`}>
                  <X aria-hidden="true" />
                </Button>
                {errors[`fee-${i}`] ? (
                  <div className="sm:col-span-4">
                    <FieldError>{errors[`fee-${i}`]}</FieldError>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => set("fees", [...draft.fees, { name: "", kind: "fixed", value: "" }])}>
          <Plus aria-hidden="true" />
          Add fee
        </Button>
      </fieldset>

      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {draft.term_unit === "day" ? "In UGX. Day products charge flat interest: amount lent × monthly rate × days ÷ 30." : "In UGX, with monthly terms."}
      </p>
      {problem ? <Problem>{problem}</Problem> : null}
    </FormDialog>
  );
}
