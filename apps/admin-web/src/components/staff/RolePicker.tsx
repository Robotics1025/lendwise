"use client";

import type { StaffRole } from "@lendwise/api-types";
import { useId } from "react";

import { FieldError } from "@/components/settings/FormDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ROLE_HINTS, ROLE_LABELS, STAFF_ROLES } from "@/lib/roles";
import { cn } from "@/lib/utils";

/** Pick a staff member's roles: one card per role with what it lets them do. */
export function RolePicker({ value, onChange, error, disabled }: { value: StaffRole[]; onChange: (next: StaffRole[]) => void; error?: string | null; disabled?: boolean }) {
  const id = useId();
  return (
    <fieldset className="grid gap-2" aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}>
      <legend className="mb-1.5 text-sm font-medium">Roles</legend>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Choose at least one. Changes apply from the member&apos;s next click.
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {STAFF_ROLES.map((role) => {
          const checked = value.includes(role);
          return (
            <li key={role}>
              <label
                htmlFor={`${id}-${role}`}
                className={cn("flex min-h-11 cursor-pointer gap-3 rounded-xl border px-3 py-2.5 transition-colors", checked ? "border-primary bg-accent" : "border-border hover:bg-muted")}
              >
                <Checkbox
                  id={`${id}-${role}`}
                  checked={checked}
                  disabled={disabled}
                  aria-describedby={`${id}-${role}-hint`}
                  onCheckedChange={() => onChange(checked ? value.filter((r) => r !== role) : STAFF_ROLES.filter((r) => r === role || value.includes(r)))}
                  className="mt-0.5"
                />
                <span className="text-sm">
                  <span className="font-medium text-foreground">{ROLE_LABELS[role]}</span>
                  <span id={`${id}-${role}-hint`} className="block text-muted-foreground">
                    {ROLE_HINTS[role]}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </fieldset>
  );
}
