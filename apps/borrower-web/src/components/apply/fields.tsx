"use client";

import { forwardRef, useId } from "react";

import { formatAmountInput } from "@/lib/money";

import { Icon, type IconName } from "../Icon";

export function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
      <Icon name="circle-alert" size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** "Why we ask" hint: one short sentence under the label. */
export function WhyWeAsk({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="mt-1 flex items-start gap-1.5 text-xs text-text-muted">
      <Icon name="info" size={14} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

interface MoneyFieldProps {
  label: string;
  why?: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  name: string;
  disabled?: boolean;
  large?: boolean;
}

/** UGX amount input: digits only, grouped while typing ("1,250,000"), sent as a plain string. */
export const MoneyField = forwardRef<HTMLInputElement, MoneyFieldProps>(function MoneyField(
  { label, why, hint, value, onChange, error, name, disabled, large },
  ref,
) {
  const id = useId();
  const describedBy = [why ? `${id}-why` : null, hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {why ? <WhyWeAsk id={`${id}-why`}>{why}</WhyWeAsk> : null}
      <div className="relative mt-2">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-sm font-semibold text-text-muted"
        >
          UGX
        </span>
        <input
          ref={ref}
          id={id}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(formatAmountInput(e.target.value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          disabled={disabled}
          className={`auth-input pl-14 tabular-nums ${large ? "min-h-14 text-2xl font-bold" : ""}`}
        />
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-text-muted">
          {hint}
        </p>
      ) : null}
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </div>
  );
});

export interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
  icon?: IconName;
}

/**
 * A radio group drawn as cards or chips. Real radio inputs underneath, so arrow keys, labels and
 * screen readers work as usual; each option is at least 44 px tall.
 */
export function ChoiceGroup<T extends string>({
  legend,
  why,
  name,
  options,
  value,
  onChange,
  error,
  firstRef,
  variant = "cards",
  columns = "sm:grid-cols-2",
}: {
  legend: string;
  why?: string;
  name: string;
  options: Choice<T>[];
  value: T | "" | null;
  onChange: (value: T) => void;
  error?: string;
  firstRef?: React.Ref<HTMLInputElement>;
  variant?: "cards" | "chips" | "buttons";
  columns?: string;
}) {
  const id = useId();
  const describedBy = [why ? `${id}-why` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  const layout =
    variant === "cards" ? `grid gap-2 ${columns}` : variant === "buttons" ? "flex flex-wrap gap-2" : "flex flex-wrap gap-2";
  return (
    <fieldset aria-describedby={describedBy || undefined} aria-invalid={error ? true : undefined}>
      <legend className="text-sm font-semibold">{legend}</legend>
      {why ? <WhyWeAsk id={`${id}-why`}>{why}</WhyWeAsk> : null}
      <div className={`mt-2 ${layout}`}>
        {options.map((option, index) => {
          const checked = value === option.value;
          const base =
            variant === "cards"
              ? "flex min-h-14 items-center gap-3 rounded-button border px-3 py-2.5 text-left"
              : variant === "buttons"
                ? "flex min-h-11 min-w-12 items-center justify-center rounded-button border px-3 font-semibold tabular-nums"
                : "flex min-h-11 items-center rounded-chip border px-4 text-sm font-medium";
          const tone = checked
            ? "border-brand-green-text bg-mint-wash ring-1 ring-brand-green-text"
            : "border-line bg-surface hover:border-text-muted";
          return (
            <label
              key={option.value}
              className={`${base} ${tone} cursor-pointer transition-colors duration-150 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)] motion-reduce:transition-none`}
            >
              <input
                ref={index === 0 ? firstRef : undefined}
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {option.icon ? (
                <span
                  className={`flex size-9 shrink-0 items-center justify-center rounded-full ${checked ? "bg-brand-mint text-brand-navy" : "bg-surface-raised text-brand-green-text"}`}
                >
                  <Icon name={option.icon} size={18} />
                </span>
              ) : null}
              <span className="min-w-0">
                <span className="block">{option.label}</span>
                {option.hint ? <span className="block text-xs text-text-muted">{option.hint}</span> : null}
              </span>
              {checked && variant === "cards" ? (
                <Icon name="circle-check" size={20} className="ml-auto shrink-0 text-brand-green-text" />
              ) : null}
            </label>
          );
        })}
      </div>
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </fieldset>
  );
}
