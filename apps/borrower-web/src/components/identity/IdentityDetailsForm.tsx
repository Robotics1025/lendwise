"use client";

import { useId, useRef, useState } from "react";

import type { IdentityDetailsRequest } from "@/lib/api-types";
import {
  cardNumberError,
  groupNin,
  ninError,
  normaliseCardNumber,
  normaliseNin,
  parseDateOfBirth,
  type DateParts,
} from "@/lib/identity";

import { AuthField } from "../auth/AuthField";
import { Icon } from "../Icon";
import { CardDiagram } from "./CardDiagram";

interface Errors {
  nin?: string;
  card?: string;
  dob?: string;
  dobField?: keyof DateParts;
}

/**
 * NIN, card number and date of birth. The NIN is shown in groups of four so it is easy to read
 * back against the card; the date of birth is three plain boxes, not a calendar picker.
 */
export function IdentityDetailsForm({
  pending,
  serverError,
  onSave,
  onCancel,
  now,
}: {
  pending: boolean;
  serverError: string | null;
  onSave: (details: IdentityDetailsRequest) => void;
  /** Shown when details were saved before and the borrower opened them to change. */
  onCancel?: () => void;
  now?: Date;
}) {
  const ids = useId();
  const [nin, setNin] = useState("");
  const [card, setCard] = useState("");
  const [dob, setDob] = useState<DateParts>({ day: "", month: "", year: "" });
  const [errors, setErrors] = useState<Errors>({});
  const ninRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLInputElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);
  const monthRef = useRef<HTMLInputElement>(null);
  const yearRef = useRef<HTMLInputElement>(null);
  const dobRefs = { day: dayRef, month: monthRef, year: yearRef };

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    const next: Errors = {};
    const nError = ninError(nin);
    if (nError) next.nin = nError;
    const cError = cardNumberError(card);
    if (cError) next.card = cError;
    const parsed = parseDateOfBirth(dob, now);
    if (!parsed.ok) {
      next.dob = parsed.error;
      next.dobField = parsed.field;
    }
    setErrors(next);
    if (next.nin) return ninRef.current?.focus();
    if (next.card) return cardRef.current?.focus();
    if (!parsed.ok) return dobRefs[parsed.field].current?.focus();
    onSave({ nin: normaliseNin(nin), card_number: normaliseCardNumber(card), date_of_birth: parsed.iso });
  }

  const dobErrorId = `${ids}-dob-error`;
  const dobBox = (field: keyof DateParts, label: string, width: string, maxLength: number, autoComplete: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${ids}-${field}`} className="text-sm font-medium">
        {label}
      </label>
      <input
        ref={dobRefs[field]}
        id={`${ids}-${field}`}
        name={`dob-${field}`}
        inputMode="numeric"
        autoComplete={autoComplete}
        maxLength={maxLength}
        value={dob[field]}
        onChange={(e) => setDob((d) => ({ ...d, [field]: e.target.value.replace(/\D/g, "").slice(0, maxLength) }))}
        aria-invalid={errors.dob && errors.dobField === field ? true : undefined}
        aria-describedby={`${ids}-dob-hint${errors.dob ? ` ${dobErrorId}` : ""}`}
        className={`auth-input text-center tabular-nums ${width}`}
      />
    </div>
  );

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5" aria-busy={pending}>
      <AuthField
        ref={ninRef}
        label="NIN (National Identification Number)"
        name="nin"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={17}
        value={groupNin(nin)}
        onChange={(e) => setNin(normaliseNin(e.target.value))}
        hint="14 letters and numbers on the front of your National ID, starting with CM or CF."
        error={errors.nin}
      />

      <div className="flex flex-col gap-2">
        <AuthField
          ref={cardRef}
          label="Card number"
          name="card_number"
          inputMode="numeric"
          autoComplete="off"
          maxLength={9}
          value={card}
          onChange={(e) => setCard(normaliseCardNumber(e.target.value))}
          hint="The 9 digits marked CARD NO. on your National ID. It is different from your NIN."
          error={errors.card}
        />
        <details className="group rounded-button border border-line bg-surface-raised">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-brand-green-text">
            <Icon name="id-card" size={18} />
            Where do I find these numbers?
            <Icon name="chevron-down" size={18} className="ml-auto transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-3 pb-3">
            <CardDiagram className="mx-auto w-full max-w-xs" />
            <p className="mt-2 text-xs text-text-muted">
              Both numbers are on the front of the card. The NIN is outlined in orange, the card number in green.
            </p>
          </div>
        </details>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold">Date of birth</legend>
        <p id={`${ids}-dob-hint`} className="mt-1 text-xs text-text-muted">
          As on your ID. For example 12 3 1994.
        </p>
        <div className="mt-2 flex gap-3">
          {dobBox("day", "Day", "w-16", 2, "bday-day")}
          {dobBox("month", "Month", "w-16", 2, "bday-month")}
          {dobBox("year", "Year", "w-24", 4, "bday-year")}
        </div>
        {errors.dob ? (
          <p id={dobErrorId} className="mt-1.5 flex items-center gap-1.5 text-sm text-danger">
            <Icon name="circle-alert" size={16} />
            {errors.dob}
          </p>
        ) : null}
      </fieldset>

      {serverError ? (
        <p role="alert" className="alert-error">
          {serverError}
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        {onCancel ? (
          <button type="button" className="btn btn-outline sm:w-40" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
        <button type="submit" className="btn-primary flex-1" disabled={pending}>
          {pending ? "Saving…" : "Save and continue"}
        </button>
      </div>
    </form>
  );
}
