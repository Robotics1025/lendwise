"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { cn } from "@/lib/utils";

import { DatePicker, inRange, type DateRange } from "./DatePicker";
import { Icon, type IconName } from "./Icon";
import { Button, Skeleton } from "./kit";
import { Modal } from "./Modal";

export interface Column<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Value to sort by; columns without one are not sortable. */
  sort?: (row: T) => string | number;
  className?: string;
}

export interface FilterOption {
  value: string;
  label: string;
  icon: IconName;
}

export interface TableFilter<T> {
  /** "Application status": the section title in the Filters dialog. */
  title: string;
  /** "Find the loan applications you're looking for." */
  description: string;
  options: FilterOption[];
  get: (row: T) => string;
  /** An extra on/off switch under the options (Figma "Delayed applications"). */
  toggle?: { label: string; hint: string; icon: IconName; test: (row: T) => boolean };
}

interface Props<T> {
  /** "applications": the count word under the tabs ("6 applications"). */
  noun: [one: string, many: string];
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: ApiFailure | null;
  onRetry?: () => void;
  tabs?: ReactNode;
  search?: { placeholder: string; text: (row: T) => string; value?: string; onChange?: (v: string) => void };
  dates?: { title: string; get: (row: T) => string | null | undefined };
  filter?: TableFilter<T>;
  rowHref?: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  empty: { icon: IconName; title: string; description: string };
  pageSize?: number;
  /** Extra count text: "6+" when more can load. */
  more?: boolean;
  footer?: ReactNode;
  label: string;
}

/**
 * The list card of every Figma list page: tabs, "N things" with search, All dates and Filters,
 * then the table (56 px header on the canvas tint, 80 px rows) and "Showing 1–6 of 6" with ‹ 1 ›.
 */
export function DataTable<T>(p: Props<T>) {
  const router = useRouter();
  const [ownQuery, setOwnQuery] = useState("");
  const query = p.search?.value ?? ownQuery;
  const setQuery = p.search?.onChange ?? setOwnQuery;
  const [range, setRange] = useState<DateRange | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [toggled, setToggled] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sort, setSort] = useState<{ id: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const size = p.pageSize ?? 10;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = p.rows.filter((r) => {
      if (q && p.search && !p.search.text(r).toLowerCase().includes(q)) return false;
      if (p.dates && !inRange(p.dates.get(r), range)) return false;
      if (p.filter && picked.length && !picked.includes(p.filter.get(r))) return false;
      if (p.filter?.toggle && toggled && !p.filter.toggle.test(r)) return false;
      return true;
    });
    const col = sort && p.columns.find((c) => c.id === sort.id);
    if (col?.sort) out = [...out].sort((a, b) => (col.sort!(a) < col.sort!(b) ? -sort!.dir : col.sort!(a) > col.sort!(b) ? sort!.dir : 0));
    return out;
  }, [p.rows, p.search, p.dates, p.filter, p.columns, query, range, picked, toggled, sort]);

  const pages = Math.max(1, Math.ceil(shown.length / size));
  const current = Math.min(page, pages - 1);
  const slice = shown.slice(current * size, current * size + size);
  const n = shown.length;
  const filtered = !!query.trim() || !!range || picked.length > 0 || toggled;
  const count = p.loading ? "" : `${n}${p.more && !filtered ? "+" : ""} ${n === 1 ? p.noun[0] : p.noun[1]}`;
  const open = (r: T) => (p.onRowClick ? p.onRowClick(r) : p.rowHref ? router.push(p.rowHref(r)) : undefined);
  const clickable = !!(p.onRowClick || p.rowHref);

  return (
    <section aria-label={p.label} className="lw-rise flex flex-col gap-4 rounded-3xl bg-surface p-4 sm:p-6">
      {p.tabs}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-ink-2" aria-live="polite">
          {count}
        </p>
        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          {p.search ? (
            <label className="flex h-12 w-full items-center gap-2 rounded-xl border border-line bg-surface px-4 focus-within:border-brand sm:w-80">
              <Icon name="search-normal" className="size-5 text-ink" />
              <input
                type="search"
                aria-label={p.search.placeholder.replace(/\.\.\.$/, "")}
                placeholder={p.search.placeholder}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value.slice(0, 100));
                  setPage(0);
                }}
                className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-2 focus:outline-none focus-visible:outline-none"
              />
            </label>
          ) : null}
          {p.dates ? (
            <DatePicker
              title={p.dates.title}
              value={range}
              onChange={(r) => {
                setRange(r);
                setPage(0);
              }}
            />
          ) : null}
          {p.filter ? (
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className={cn(
                "flex h-12 min-w-28 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium",
                picked.length || toggled ? "border-brand text-brand" : "border-line text-ink",
              )}
            >
              <Icon name="filter" className="size-5" />
              Filters{picked.length + (toggled ? 1 : 0) ? ` (${picked.length + (toggled ? 1 : 0)})` : ""}
            </button>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border-[0.5px] border-[#e7e5ed]">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <caption className="sr-only">{p.label}</caption>
          <thead>
            <tr>
              {p.columns.map((c) => {
                const dir = sort?.id === c.id ? sort.dir : 0;
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={dir === 1 ? "ascending" : dir === -1 ? "descending" : c.sort ? "none" : undefined}
                    className={cn("h-14 whitespace-nowrap border-b-[0.5px] border-line bg-canvas px-6 text-sm font-medium text-ink-2", c.className)}
                  >
                    {c.sort ? (
                      <button type="button" className="inline-flex items-center gap-3" onClick={() => setSort(dir === 1 ? { id: c.id, dir: -1 } : dir === -1 ? null : { id: c.id, dir: 1 })}>
                        {c.header}
                        <Icon name="arrow-down" className={cn("size-3 text-ink", dir === 1 && "rotate-180")} />
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {p.loading
              ? Array.from({ length: 4 }, (_, i) => (
                  <tr key={i}>
                    {p.columns.map((c) => (
                      <td key={c.id} className={cn("h-20 border-b-[0.5px] border-line px-6", c.className)}>
                        <Skeleton className="h-4 w-24" />
                      </td>
                    ))}
                  </tr>
                ))
              : slice.map((r) => (
                  <tr
                    key={p.rowKey(r)}
                    onClick={clickable ? (e) => !(e.target as HTMLElement).closest("a,button,input") && open(r) : undefined}
                    className={cn("bg-surface", clickable && "cursor-pointer transition-colors hover:bg-[#f5f4ff]")}
                  >
                    {p.columns.map((c, i) => (
                      <td key={c.id} className={cn("h-20 border-b-[0.5px] border-[#e7e5ed] px-6 text-sm text-ink", i > 0 && "border-l-[0.5px]", c.className)}>
                        {c.cell(r)}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
        {!p.loading && p.error ? (
          <div role="alert" className="grid justify-items-center gap-3 px-6 py-14 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-red-bg">
              <Icon name="warning-2" className="size-7 text-red" />
            </span>
            <p className="text-lg font-semibold text-ink">Couldn&apos;t load this list</p>
            <p className="text-xs text-ink-2">{p.error.message}</p>
            {p.onRetry ? (
              <Button variant="outline" className="h-10" onClick={p.onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        ) : null}
        {!p.loading && !p.error && n === 0 ? (
          <div className="grid justify-items-center gap-2 px-6 py-14 text-center">
            <span className="mb-2 flex size-16 items-center justify-center rounded-full bg-lavender-100">
              <Icon name={filtered ? "search-normal" : p.empty.icon} className="size-7 text-ink" />
            </span>
            <p className="text-lg font-semibold text-ink">{filtered ? "Nothing matches" : p.empty.title}</p>
            <p className="text-xs text-ink-2">{filtered ? "Try another search, date or filter." : p.empty.description}</p>
          </div>
        ) : null}
      </div>

      {!p.loading && n > 0 ? (
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-ink-2">
            Showing {current * size + 1}–{current * size + slice.length} of {n} {n === 1 ? p.noun[0] : p.noun[1]}
          </p>
          <nav aria-label="Pages" className="flex items-center gap-4 text-sm font-medium text-brand">
            <button type="button" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)} className="disabled:opacity-30">
              ‹
            </button>
            {Array.from({ length: pages }, (_, i) => i)
              .filter((i) => i === 0 || i === pages - 1 || Math.abs(i - current) <= 1)
              .map((i) => (
                <button key={i} type="button" aria-current={i === current ? "page" : undefined} onClick={() => setPage(i)} className={cn(i === current ? "text-brand" : "text-ink-2")}>
                  {i + 1}
                </button>
              ))}
            <button type="button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="disabled:opacity-30">
              ›
            </button>
          </nav>
        </div>
      ) : null}
      {p.footer}

      {filterOpen && p.filter ? (
        <FilterDialog
          filter={p.filter}
          picked={picked}
          toggled={toggled}
          onClose={() => setFilterOpen(false)}
          onApply={(next, on) => {
            setPicked(next);
            setToggled(on);
            setPage(0);
            setFilterOpen(false);
          }}
        />
      ) : null}
    </section>
  );
}

/** Figma "Loan applications / Filter overlay". */
function FilterDialog<T>({
  filter,
  picked,
  toggled,
  onClose,
  onApply,
}: {
  filter: TableFilter<T>;
  picked: string[];
  toggled: boolean;
  onClose: () => void;
  onApply: (v: string[], on: boolean) => void;
}) {
  const [draft, setDraft] = useState(picked);
  const [on, setOn] = useState(toggled);
  const flip = (v: string) => setDraft((d) => (d.includes(v) ? d.filter((x) => x !== v) : [...d, v]));
  return (
    <Modal
      title="Filters"
      description={filter.description}
      onClose={onClose}
      footer={
        <>
          <Button
            variant="outline"
            className="h-11"
            onClick={() => {
              setDraft([]);
              setOn(false);
            }}
          >
            Reset all
          </Button>
          <div className="flex gap-3 sm:ml-auto">
            <Button variant="outline" className="h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button className="h-11" onClick={() => onApply(draft, on)}>
              Apply filters
            </Button>
          </div>
        </>
      }
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-ink">{filter.title}</p>
        <button type="button" className="text-xs text-brand" onClick={() => setDraft(filter.options.map((o) => o.value))}>
          Select all
        </button>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {filter.options.map((o) => {
          const checked = draft.includes(o.value);
          return (
            <label key={o.value} className={cn("relative flex h-[72px] cursor-pointer flex-col justify-between rounded-xl border px-3 py-2", checked ? "border-brand bg-[#f5f4ff]" : "border-line")}>
              <span className="flex size-8 items-center justify-center rounded-lg bg-canvas">
                <Icon name={o.icon} className="size-5 text-ink" />
              </span>
              <span className="text-sm font-medium text-ink">{o.label}</span>
              <input type="checkbox" checked={checked} onChange={() => flip(o.value)} className="absolute right-3 top-3 size-[18px] accent-brand" />
            </label>
          );
        })}
      </div>
      {filter.toggle ? (
        <label className="mt-4 flex cursor-pointer items-center gap-4 border-t border-[#e7e5ed] pt-4">
          <Icon name={filter.toggle.icon} className="text-ink" />
          <span className="grid flex-1 gap-1">
            <span className="text-sm font-medium text-ink">{filter.toggle.label}</span>
            <span className="text-xs text-ink-2">{filter.toggle.hint}</span>
          </span>
          <input type="checkbox" role="switch" checked={on} onChange={(e) => setOn(e.target.checked)} className="peer sr-only" />
          <span aria-hidden="true" className={cn("relative h-6 w-10 rounded-full transition-colors", on ? "bg-brand" : "bg-[#dcdbe3]")}>
            <span className={cn("absolute top-1 size-4 rounded-full bg-white transition-[left]", on ? "left-5" : "left-1")} />
          </span>
        </label>
      ) : null}
    </Modal>
  );
}
