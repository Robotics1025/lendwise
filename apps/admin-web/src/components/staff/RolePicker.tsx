"use client";

import type { StaffRole } from "@lendwise/api-types";
import { useId } from "react";

import { ROLE_HINTS, ROLE_LABELS, STAFF_ROLES } from "@/lib/roles";

export function RolePicker({ value, onChange, error, disabled }: { value: StaffRole[]; onChange: (next: StaffRole[]) => void; error?: string | null; disabled?: boolean }) {
  const id = useId();
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="label">Roles</legend>
      <p className="hint">Choose at least one. Roles take effect at the member&apos;s next request.</p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {STAFF_ROLES.map((role) => {
          const checked = value.includes(role);
          return (
            <li key={role}>
              <label className={`flex min-h-11 cursor-pointer gap-3 rounded-button border px-3 py-2 ${checked ? "border-brand-green-text bg-mint-wash" : "border-line"}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => onChange(checked ? value.filter((r) => r !== role) : STAFF_ROLES.filter((r) => r === role || value.includes(r)))}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand-green-text)]"
                />
                <span className="text-sm">
                  <span className="font-semibold">{ROLE_LABELS[role]}</span>
                  <span className="block text-text-muted">{ROLE_HINTS[role]}</span>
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
