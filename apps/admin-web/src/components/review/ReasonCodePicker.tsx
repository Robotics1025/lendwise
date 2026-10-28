"use client";

import type { ReasonCode } from "@lendwise/api-types";
import { useId } from "react";

export const MAX_CODES = 4;

/** Checkboxes for the reason codes that match the chosen outcome; 1 to 4 must be picked. */
export function ReasonCodePicker({
  codes,
  outcome,
  value,
  onChange,
  disabled,
  error,
}: {
  codes: ReasonCode[];
  outcome: "approve" | "reject";
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  error?: string | null;
}) {
  const id = useId();
  const options = codes.filter((c) => c.outcome === outcome);
  const full = value.length >= MAX_CODES;
  return (
    <fieldset aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}>
      <legend className="label">Reason codes</legend>
      <p id={`${id}-hint`} className="hint">
        Choose 1 to {MAX_CODES}. The borrower sees the borrower wording, never your note.
      </p>
      <ul className="mt-2 space-y-2">
        {options.map((code) => {
          const checked = value.includes(code.code);
          return (
            <li key={code.code}>
              <label className={`flex min-h-11 cursor-pointer gap-3 rounded-button border px-3 py-2.5 ${checked ? "border-brand-green-text bg-mint-wash" : "border-line"}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled || (!checked && full)}
                  onChange={() => onChange(checked ? value.filter((c) => c !== code.code) : [...value, code.code])}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand-green-text)]"
                />
                <span className="min-w-0 text-sm">
                  <span className="font-semibold">
                    <span className="font-mono">{code.code}</span> · {code.label.replace(/_/g, " ")}
                  </span>
                  <span className="block text-text-muted">Borrower sees: “{code.borrower_text}”</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {error ? (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
