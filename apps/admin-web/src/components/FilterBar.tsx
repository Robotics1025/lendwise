"use client";

import { useId, type ReactNode } from "react";

/** A labelled native select for list filters (keyboard and screen-reader friendly). */
export function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col">
      <label htmlFor={id} className="text-xs font-semibold text-text-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="mt-1 min-h-11 min-w-0 rounded-[6px] border border-text-muted/50 bg-surface px-3 text-sm text-text"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Pill toggles for one filter (e.g. loan status). Buttons with `aria-pressed`; the chosen pill is
 * solid mint. `counts` adds a small figure to a pill when known.
 */
export function FilterPills<T extends string>({
  label,
  value,
  options,
  onChange,
  counts,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  counts?: Partial<Record<T, number>>;
}) {
  return (
    <div role="group" aria-label={label} className="-mx-1 overflow-x-auto pb-1">
      <ul className="flex min-w-max gap-2 px-1">
        {options.map((o) => {
          const active = o.value === value;
          const count = counts?.[o.value];
          return (
            <li key={o.value}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onChange(o.value)}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[6px] px-4 text-sm font-semibold transition-colors duration-150 ${
                  active ? "bg-brand-mint text-brand-navy" : "bg-surface text-text ring-1 ring-line hover:bg-surface-raised"
                }`}
              >
                {o.label}
                {count !== undefined ? (
                  <span className={`rounded-chip px-2 text-xs tabular-nums ${active ? "bg-brand-navy text-white" : "bg-surface-raised text-text ring-1 ring-line"}`}>{count}</span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A card that holds a list's filters in one wrapping row. */
export function FilterBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex flex-col gap-3 rounded-[6px] border border-line bg-surface p-3 sm:flex-row sm:flex-wrap sm:items-end">
      {children}
    </section>
  );
}
