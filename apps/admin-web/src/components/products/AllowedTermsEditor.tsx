"use client";

import type { TermUnit } from "@lendwise/api-types";
import { useId, useState } from "react";

import { formatTerm } from "@/lib/format";
import { addTerm, parseTerm } from "@/lib/products";

import { Icon } from "../Icon";

/**
 * Chips editor for a product's `allowed_terms` (ADR 0007): type a term and press Enter or Add; each chip
 * has its own remove button. The list stays unique and ascending.
 */
export function AllowedTermsEditor({
  unit,
  terms,
  onChange,
  error,
}: {
  unit: TermUnit;
  terms: number[];
  onChange: (terms: number[]) => void;
  error?: string;
}) {
  const id = useId();
  const [raw, setRaw] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const unitWord = unit === "day" ? "days" : "months";
  const shown = inputError ?? error ?? null;

  function add() {
    if (raw.trim() === "") return;
    const parsed = parseTerm(raw, unit);
    if ("error" in parsed) {
      setInputError(parsed.error);
      return;
    }
    setInputError(null);
    onChange(addTerm(terms, parsed.term));
    setRaw("");
  }

  return (
    <fieldset aria-describedby={`${id}-hint${shown ? ` ${id}-error` : ""}`}>
      <legend className="label">Allowed terms ({unitWord})</legend>
      <p id={`${id}-hint`} className="hint">
        Borrowers choose only from these, e.g. {unit === "day" ? "7, 14 and 30 days" : "1 to 12 months"}.
      </p>
      {terms.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Allowed terms" data-testid="allowed-terms">
          {terms.map((t) => (
            <li key={t}>
              <span className="inline-flex min-h-9 items-center gap-1 rounded-chip border border-brand-green-text bg-surface pl-3 text-sm font-semibold text-brand-green-text">
                {formatTerm(t, unit)}
                <button
                  type="button"
                  className="inline-flex size-9 items-center justify-center rounded-full text-text-muted hover:text-danger"
                  aria-label={`Remove ${formatTerm(t, unit)}`}
                  onClick={() => onChange(terms.filter((x) => x !== t))}
                >
                  <Icon name="x" size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-text-muted">No terms yet.</p>
      )}
      <div className="mt-2 flex gap-2">
        <label htmlFor={`${id}-add`} className="sr-only">
          Add a term in {unitWord}
        </label>
        <input
          id={`${id}-add`}
          className="input max-w-32 tabular-nums"
          inputMode="numeric"
          autoComplete="off"
          placeholder={unit === "day" ? "e.g. 14" : "e.g. 6"}
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value);
            setInputError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          aria-invalid={shown ? true : undefined}
          aria-describedby={shown ? `${id}-error` : undefined}
        />
        <button type="button" className="btn-secondary btn-sm" onClick={add}>
          <Icon name="plus" size={16} />
          Add term
        </button>
      </div>
      {shown ? (
        <p id={`${id}-error`} className="field-error">
          {shown}
        </p>
      ) : null}
    </fieldset>
  );
}
