"use client";

import type { LimitPolicyTerms, LimitPolicyView } from "@lendwise/api-types";
import { Plus, X } from "lucide-react";
import { useId, useRef, useState } from "react";

import { notify } from "@/components/app/notify";
import { describedBy, Field, FieldError, FormDialog, Problem } from "@/components/settings/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { draftLimitPolicy, reviseLimitPolicy } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { addLevel, draftFromPolicy, MONTHLY_CAP, removeLevel, validatePolicy, type PolicyDraft, type PolicyErrors } from "@/lib/limits";

export type PolicyEditorMode = { kind: "new"; from: LimitPolicyTerms | null } | { kind: "edit"; policy: LimitPolicyView };
type Payload = { terms: LimitPolicyTerms; version?: number };

/**
 * Draft of a limit policy: the levels (lowest first), the start level and the number of days late
 * after which a loan counts as defaulted. Saving is idempotent per payload.
 */
export function PolicyEditor({ mode, onClose, onSaved }: { mode: PolicyEditorMode; onClose: () => void; onSaved: (p: LimitPolicyView) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<PolicyDraft>(() => draftFromPolicy(mode.kind === "edit" ? mode.policy : mode.from));
  const [errors, setErrors] = useState<PolicyErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<Attempt<Payload> | null>(null);

  const setAt = (key: "levels" | "rates" | "fees" | "lateFees", i: number, value: string) => setDraft((d) => ({ ...d, [key]: d[key].map((l, j) => (j === i ? value : l)) }));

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
      notify.success(mode.kind === "edit" ? "Draft saved" : "Draft created", `Levels version ${result.data.version}. Another approver can now publish it.`);
      onSaved(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(
      isTransient(result.status)
        ? "The draft may not have been saved because the service could not be reached. Saving again is safe."
        : result.status === 403
          ? "Only the person who drafted these levels can change them."
          : `The draft was not saved: ${result.detail ?? result.message}`,
    );
  }

  return (
    <FormDialog
      wide
      onClose={onClose}
      title={mode.kind === "edit" ? `Change draft levels ${mode.policy.version}` : "New draft levels"}
      description="Set each level's limit and price. Drafts change nothing for customers until someone who did not draft them publishes them."
      submitLabel="Save draft"
      busy={busy}
      onSubmit={() => void save()}
    >
      <fieldset className="grid gap-2" aria-describedby={`${id}-levels-hint`}>
        <legend className="mb-1.5 text-sm font-medium">Levels</legend>
        <p className="text-xs text-muted-foreground" id={`${id}-levels-hint`}>
          Lowest first, each limit higher than the one before. Customers move up one level each time they repay a loan in full and on time. Interest is per month (at most {MONTHLY_CAP}%); the fee is a
          share of the amount, taken from the money sent. The late fee is a share of a weekly payment the customer misses, charged once for that week. Every level borrows for 1 to 4 weeks, one payment
          a week.
        </p>
        <div className="hidden grid-cols-[4.5rem_1fr_6rem_5rem_5rem_auto] gap-2 px-0.5 text-xs font-medium text-muted-foreground sm:grid" aria-hidden="true">
          <span />
          <span>Limit (UGX)</span>
          <span>Interest % / month</span>
          <span>Fee %</span>
          <span>Late fee %</span>
          <span className="w-9" />
        </div>
        <ol className="grid gap-2">
          {draft.levels.map((value, i) => (
            <li key={i} className="grid grid-cols-[4.5rem_1fr_auto] items-start gap-2 sm:grid-cols-[4.5rem_1fr_6rem_5rem_5rem_auto]">
              <span className="flex h-9 items-center text-sm font-medium">Level {i + 1}</span>
              <Cell
                id={`${id}-level-${i}`}
                label={`Level ${i + 1} limit (UGX)`}
                placeholder="e.g. 100000"
                inputMode="numeric"
                value={value}
                error={errors[`level-${i}`]}
                onChange={(v) => setAt("levels", i, v)}
              />
              <Cell
                id={`${id}-rate-${i}`}
                label={`Level ${i + 1} interest (% a month)`}
                placeholder="e.g. 2.5"
                inputMode="decimal"
                value={draft.rates[i] ?? ""}
                error={errors[`rate-${i}`]}
                onChange={(v) => setAt("rates", i, v)}
                className="col-start-2 sm:col-start-auto"
              />
              <Cell
                id={`${id}-fee-${i}`}
                label={`Level ${i + 1} fee (%)`}
                placeholder="e.g. 0"
                inputMode="decimal"
                value={draft.fees[i] ?? ""}
                error={errors[`fee-${i}`]}
                onChange={(v) => setAt("fees", i, v)}
                className="col-start-2 sm:col-start-auto"
              />
              <Cell
                id={`${id}-late-${i}`}
                label={`Level ${i + 1} late fee (% of a missed weekly payment)`}
                placeholder="e.g. 2"
                inputMode="decimal"
                value={draft.lateFees[i] ?? ""}
                error={errors[`late-${i}`]}
                onChange={(v) => setAt("lateFees", i, v)}
                className="col-start-2 sm:col-start-auto"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove level ${i + 1}`}
                disabled={draft.levels.length === 1}
                className="col-start-3 row-start-1 sm:col-start-auto"
                onClick={() => setDraft((d) => removeLevel(d, i))}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
        {errors.levels ? <FieldError>{errors.levels}</FieldError> : null}
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setDraft(addLevel)}>
          <Plus aria-hidden="true" />
          Add level
        </Button>
      </fieldset>

      <Field id={`${id}-min`} label="Smallest loan (UGX)" hint="Nobody can borrow less than this, at any level." error={errors.min_amount}>
        <Input
          id={`${id}-min`}
          className="tabular-nums sm:max-w-56"
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 50000"
          value={draft.min_amount}
          onChange={(e) => setDraft((d) => ({ ...d, min_amount: e.target.value }))}
          aria-invalid={errors.min_amount ? true : undefined}
          aria-describedby={describedBy(`${id}-min`, true, errors.min_amount)}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-start`} label="Start level" hint="Where new customers begin, and where a default drops them." error={errors.start_level}>
          <Select value={draft.start_level} onValueChange={(v) => setDraft((d) => ({ ...d, start_level: v }))}>
            <SelectTrigger id={`${id}-start`} className="w-full" aria-invalid={errors.start_level ? true : undefined} aria-describedby={describedBy(`${id}-start`, true, errors.start_level)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {draft.levels.map((_, i) => (
                <SelectItem key={i} value={String(i + 1)}>
                  Level {i + 1}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field
          id={`${id}-days`}
          label="Default after (days overdue)"
          hint="Later than this, a loan counts as defaulted: the customer drops to the start level and is frozen until they repay."
          error={errors.default_after_days}
        >
          <Input
            id={`${id}-days`}
            className="tabular-nums"
            inputMode="numeric"
            autoComplete="off"
            value={draft.default_after_days}
            onChange={(e) => setDraft((d) => ({ ...d, default_after_days: e.target.value }))}
            aria-invalid={errors.default_after_days ? true : undefined}
            aria-describedby={describedBy(`${id}-days`, true, errors.default_after_days)}
          />
        </Field>
      </div>
      {problem ? <Problem>{problem}</Problem> : null}
    </FormDialog>
  );
}

function Cell({
  id,
  label,
  value,
  error,
  placeholder,
  inputMode,
  onChange,
  className,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  placeholder: string;
  inputMode: "numeric" | "decimal";
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={`grid gap-1 ${className ?? ""}`}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input
        id={id}
        className="tabular-nums"
        inputMode={inputMode}
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </div>
  );
}
