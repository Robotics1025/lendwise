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
import { draftFromPolicy, validatePolicy, type PolicyDraft, type PolicyErrors } from "@/lib/limits";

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
      notify.success(mode.kind === "edit" ? "Draft saved" : "Draft created", `Limit policy version ${result.data.version}. A product approver can now publish it.`);
      onSaved(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(
      isTransient(result.status)
        ? "The draft may not have been saved because the service could not be reached. Saving again is safe."
        : result.status === 403
          ? "Only the product manager who drafted this policy can change it."
          : `The draft was not saved: ${result.detail ?? result.message}`,
    );
  }

  return (
    <FormDialog
      wide
      onClose={onClose}
      title={mode.kind === "edit" ? `Change draft limit policy ${mode.policy.version}` : "New draft limit policy"}
      description="Drafts do not change anyone's limit. A product approver who did not draft it must publish it."
      submitLabel="Save draft"
      busy={busy}
      onSubmit={() => void save()}
    >
      <fieldset className="grid gap-2" aria-describedby={`${id}-levels-hint`}>
        <legend className="mb-1.5 text-sm font-medium">Levels</legend>
        <p className="text-xs text-muted-foreground" id={`${id}-levels-hint`}>
          Lowest first, each higher than the one before. Customers move up one level each time they repay a loan in full and on time.
        </p>
        <ol className="grid gap-2">
          {draft.levels.map((value, i) => (
            <li key={i} className="grid grid-cols-[4.5rem_1fr_auto] items-start gap-2">
              <span className="flex h-9 items-center text-sm font-medium">Level {i + 1}</span>
              <div className="grid gap-1">
                <label htmlFor={`${id}-level-${i}`} className="sr-only">
                  Level {i + 1} limit (UGX)
                </label>
                <Input
                  id={`${id}-level-${i}`}
                  className="tabular-nums"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 100000"
                  value={value}
                  onChange={(e) => setLevel(i, e.target.value)}
                  aria-invalid={errors[`level-${i}`] ? true : undefined}
                  aria-describedby={errors[`level-${i}`] ? `${id}-level-${i}-error` : `${id}-levels-hint`}
                />
                {errors[`level-${i}`] ? <FieldError id={`${id}-level-${i}-error`}>{errors[`level-${i}`]}</FieldError> : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove level ${i + 1}`}
                disabled={draft.levels.length === 1}
                onClick={() => setDraft((d) => ({ ...d, levels: d.levels.filter((_, j) => j !== i) }))}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
        {errors.levels ? <FieldError>{errors.levels}</FieldError> : null}
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setDraft((d) => ({ ...d, levels: [...d.levels, ""] }))}>
          <Plus aria-hidden="true" />
          Add level
        </Button>
      </fieldset>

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
        <Field id={`${id}-days`} label="Default after (days overdue)" hint="Later than this, a loan counts as defaulted: the customer drops to the start level and is frozen until they repay." error={errors.default_after_days}>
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
