"use client";

import type { TermUnit } from "@lendwise/api-types";
import { Plus, X } from "lucide-react";
import { useId, useState } from "react";

import { FieldError } from "@/components/settings/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatTerm } from "@/lib/format";
import { addTerm, parseTerm } from "@/lib/products";

/**
 * The terms a borrower may choose (ADR 0007): type a term and press Enter or Add; each chip has its
 * own remove button. The list stays unique and ascending.
 */
export function AllowedTermsEditor({ unit, terms, onChange, error }: { unit: TermUnit; terms: number[]; onChange: (terms: number[]) => void; error?: string }) {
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
    <fieldset className="grid gap-2" aria-describedby={`${id}-hint${shown ? ` ${id}-error` : ""}`}>
      <legend className="mb-1.5 text-sm font-medium">Terms customers can choose ({unitWord})</legend>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        For example {unit === "day" ? "7, 14 and 30 days" : "1 to 12 months"}.
      </p>
      {terms.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Allowed terms" data-testid="allowed-terms">
          {terms.map((t) => (
            <li key={t} className="inline-flex h-8 items-center gap-0.5 rounded-full bg-accent pl-3 text-sm font-medium text-accent-foreground">
              {formatTerm(t, unit)}
              <Button type="button" variant="ghost" size="icon-sm" className="rounded-full" aria-label={`Remove ${formatTerm(t, unit)}`} onClick={() => onChange(terms.filter((x) => x !== t))}>
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No terms yet.</p>
      )}
      <div className="flex gap-2">
        <label htmlFor={`${id}-add`} className="sr-only">
          Add a term in {unitWord}
        </label>
        <Input
          id={`${id}-add`}
          className="max-w-32 tabular-nums"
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
        <Button type="button" variant="outline" onClick={add}>
          <Plus aria-hidden="true" />
          Add term
        </Button>
      </div>
      {shown ? <FieldError id={`${id}-error`}>{shown}</FieldError> : null}
    </fieldset>
  );
}
