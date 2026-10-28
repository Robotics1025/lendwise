"use client";

import { useId, useState, type ReactNode } from "react";

import type { ApiFailure } from "@/lib/client-api";

import { Icon } from "./Icon";
import { ErrorState } from "./StateViews";

/** Text search with an attached mint search button (top right of a list). */
export function SearchBox({ label, placeholder, onSearch, inputMode }: { label: string; placeholder: string; onSearch: (value: string) => void; inputMode?: "text" | "search" }) {
  const id = useId();
  const [value, setValue] = useState("");
  return (
    <form
      role="search"
      aria-label={label}
      className="flex min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(value.trim());
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        inputMode={inputMode}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (!e.target.value) onSearch("");
        }}
        placeholder={placeholder}
        autoComplete="off"
        className="min-h-11 w-full min-w-0 rounded-l-[6px] border border-r-0 border-text-muted/50 bg-surface px-3 text-text placeholder:text-text-muted"
      />
      <button type="submit" className="inline-flex min-h-11 w-12 shrink-0 items-center justify-center rounded-r-[6px] bg-brand-mint text-brand-navy hover:bg-brand-mint-hover">
        <Icon name="search" size={18} />
        <span className="sr-only">Search</span>
      </button>
    </form>
  );
}

export interface DateRange {
  from: string;
  to: string;
}

/** "Start date – End date" filter: two native date inputs (keyboard and screen-reader friendly). */
export function DateRangeFilter({ value, onChange, label = "Submitted between" }: { value: DateRange; onChange: (v: DateRange) => void; label?: string }) {
  const id = useId();
  return (
    <fieldset className="flex min-w-0 items-center rounded-[6px] border border-text-muted/50 bg-surface pl-3">
      <legend className="sr-only">{label}</legend>
      <Icon name="calendar-check" size={18} className="shrink-0 text-text-muted" />
      <label htmlFor={`${id}-from`} className="sr-only">
        Start date
      </label>
      <input id={`${id}-from`} type="date" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} className="min-h-11 min-w-0 flex-1 bg-transparent px-2 text-sm text-text" />
      <span aria-hidden="true" className="text-text-muted">
        –
      </span>
      <label htmlFor={`${id}-to`} className="sr-only">
        End date
      </label>
      <input id={`${id}-to`} type="date" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} className="min-h-11 min-w-0 flex-1 bg-transparent px-2 text-sm text-text" />
    </fieldset>
  );
}

const kampalaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" });

/** Whether an instant's Kampala calendar date falls inside the (inclusive) range. */
export function inRange(iso: string | null, range: DateRange): boolean {
  if (!range.from && !range.to) return true;
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const day = kampalaDay.format(d);
  return (!range.from || day >= range.from) && (!range.to || day <= range.to);
}

/** Page header row: title on the left, filters on the right (they wrap under the title on phones). */
export function ListHeader({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {lead ? <p className="page-lead text-sm">{lead}</p> : null}
      </div>
      {children ? <div className="flex w-full flex-col gap-2 sm:flex-row xl:w-auto xl:min-w-[36rem]">{children}</div> : null}
    </div>
  );
}

/**
 * "Showing 1 to N" plus cursor paging. The contract pages by cursor, so there is no total and no
 * numbered pages: "Load more" fetches the next page and appends it.
 */
export function ListFooter({ shown, loaded, hasMore, busy, error, onMore }: { shown: number; loaded: number; hasMore: boolean; busy: boolean; error: ApiFailure | null; onMore: () => void }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line px-1 pt-4 sm:flex-row sm:items-center sm:justify-between md:px-4 md:pb-4">
      <p className="text-sm text-text-muted" aria-live="polite">
        Showing <strong className="text-text">1</strong> to <strong className="text-text">{shown}</strong>
        {shown !== loaded ? ` (filtered from ${loaded} loaded)` : hasMore ? " of more" : ` of ${loaded} results`}
      </p>
      {error ? <ErrorState error={error} onRetry={onMore} title="Couldn't load more" /> : null}
      {hasMore ? (
        <button type="button" className="btn-primary btn-sm" onClick={onMore} disabled={busy}>
          {busy ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </div>
  );
}
