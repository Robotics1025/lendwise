"use client";

import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type Row,
  type RowData,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ListFilter, Search, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ApiFailure } from "@/lib/client-api";
import { cn } from "@/lib/utils";

import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { STATUS_LABELS, StatusBadge, statusStyle, type StatusKind } from "./StatusBadge";

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Classes for this column's <th> and <td>, e.g. "hidden md:table-cell" or "text-right". */
    className?: string;
  }
}

/** A dropdown filter over one column (client paging) or one query parameter (server paging). */
export interface DataTableFilter {
  /** The column id (client mode) or your own key (server mode). */
  id: string;
  label: string;
  options: { value: string; label: string }[];
  /**
   * Server mode, or a client-mode filter the caller applies itself (e.g. a backend query
   * parameter): the current value ("" for all) and what to do on change.
   */
  value?: string;
  onChange?: (value: string) => void;
}

export type DataTablePaging =
  /** The table pages the rows it was given. */
  | { mode: "client"; pageSize?: number }
  /**
   * The backend pages: you load one page at a time. Cursor APIs know only whether there is a next
   * page (`hasNextPage`); give `total` when the API returns one.
   */
  | { mode: "server"; pageIndex: number; pageSize: number; hasNextPage: boolean; total?: number; onPageChange: (pageIndex: number) => void };

export interface DataTableSearch {
  placeholder: string;
  /** Accessible name; defaults to the placeholder. */
  label?: string;
  /**
   * Server mode, or a client-mode search the caller runs itself (the rows it passes are already
   * matched): controlled value and change handler (debounce in the caller if needed).
   */
  value?: string;
  onChange?: (value: string) => void;
}

export interface DataTableProps<T> {
  /** Names the table for screen readers ("Applications"). */
  caption: string;
  columns: ColumnDef<T, unknown>[];
  data: readonly T[];
  getRowId?: (row: T) => string;
  loading?: boolean;
  error?: ApiFailure | null;
  onRetry?: () => void;
  search?: DataTableSearch;
  filters?: DataTableFilter[];
  paging?: DataTablePaging;
  /** Makes the whole row open this link on click; keep a real <Link> in the first cell for keyboards. */
  rowHref?: (row: T) => string;
  empty?: { title: string; description?: ReactNode; icon?: LucideIcon; action?: ReactNode };
  /** Extra controls at the right of the toolbar (export, a primary action). */
  toolbar?: ReactNode;
}

const ALL = "__all__";

/**
 * The one list pattern (shadcn Table + TanStack Table): search, a "Filter" button that opens the
 * dropdown filters, sortable headers, paging, and designed loading, empty and error states. Rows
 * have thin dividers and small grey headers; right-align amounts with
 * `meta: { className: "text-right" }` and show people with PersonCell.
 *
 * Client mode: pass every loaded row; search, filters, sorting and paging run in the browser.
 * Server mode: pass one page; search and filters are controlled (`value`/`onChange`) and the
 * caller fetches. Below 768 px the table scrolls sideways inside its card; hide minor columns
 * with `meta: { className: "hidden md:table-cell" }`.
 */
export function DataTable<T>({ caption, columns, data, getRowId, loading = false, error, onRetry, search, filters = [], paging = { mode: "client" }, rowHref, empty, toolbar }: DataTableProps<T>) {
  const router = useRouter();
  const searchId = useId();
  const server = paging.mode === "server";
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: paging.mode === "client" ? (paging.pageSize ?? 20) : paging.pageSize });

  const table = useReactTable({
    data: data as T[],
    columns,
    getRowId: getRowId ? (row) => getRowId(row) : undefined,
    state: server ? { sorting } : { sorting, globalFilter, columnFilters, pagination },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onPaginationChange: setPagination,
    globalFilterFn: "includesString",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(server ? { manualPagination: true, manualFiltering: true } : { getFilteredRowModel: getFilteredRowModel(), getPaginationRowModel: getPaginationRowModel() }),
  });

  const rows = table.getRowModel().rows;
  const columnCount = table.getVisibleLeafColumns().length;
  // In client mode a search or filter with its own onChange is the caller's to apply.
  const outsideSearch = server || search?.onChange !== undefined;
  const outside = (f: DataTableFilter) => server || f.onChange !== undefined;
  const filtered =
    !server && (globalFilter !== "" || columnFilters.length > 0 || (outsideSearch && !!search?.value) || filters.some((f) => outside(f) && !!f.value));
  function filterValue(f: DataTableFilter): string {
    if (outside(f)) return f.value ?? "";
    return (table.getColumn(f.id)?.getFilterValue() as string | undefined) ?? "";
  }
  const activeFilters = filters.filter((f) => filterValue(f) !== "").length;
  function setFilter(f: DataTableFilter, value: string) {
    if (outside(f)) f.onChange?.(value);
    else table.getColumn(f.id)?.setFilterValue(value || undefined);
  }

  function openRow(event: React.MouseEvent, row: Row<T>) {
    if (!rowHref) return;
    // Let links, buttons and inputs inside the row do their own thing.
    if ((event.target as HTMLElement).closest("a, button, input, select, textarea, [role=menuitem]")) return;
    router.push(rowHref(row.original));
  }

  return (
    <div className="grid gap-4" data-slot="data-table">
      {search || filters.length || toolbar ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {search ? (
            <div className="relative sm:w-72">
              <label htmlFor={searchId} className="sr-only">
                {search.label ?? search.placeholder}
              </label>
              <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id={searchId}
                type="search"
                placeholder={search.placeholder}
                value={outsideSearch ? (search.value ?? "") : globalFilter}
                onChange={(e) => (outsideSearch ? search.onChange?.(e.target.value) : table.setGlobalFilter(e.target.value))}
                className="bg-card pl-8"
              />
            </div>
          ) : null}
          {filters.length ? (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="bg-card sm:w-auto">
                  <ListFilter aria-hidden="true" />
                  Filter
                  {activeFilters > 0 ? (
                    <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
                      {activeFilters}
                      <span className="sr-only"> active</span>
                    </span>
                  ) : null}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="grid w-72 gap-4">
                {filters.map((f) => (
                  <div key={f.id} className="grid gap-1.5">
                    <Label htmlFor={`${searchId}-${f.id}`} className="text-xs text-muted-foreground">
                      {f.label}
                    </Label>
                    <Select value={filterValue(f) || ALL} onValueChange={(v) => setFilter(f, v === ALL ? "" : v)}>
                      <SelectTrigger id={`${searchId}-${f.id}`} aria-label={f.label} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>All</SelectItem>
                        {f.options.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
                {activeFilters > 0 ? (
                  <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => filters.forEach((f) => setFilter(f, ""))}>
                    Clear filters
                  </Button>
                ) : null}
              </PopoverContent>
            </Popover>
          ) : null}
          {toolbar ? <div className="flex flex-wrap items-center gap-2 sm:ml-auto">{toolbar}</div> : null}
        </div>
      ) : null}

      {error ? (
        <ErrorState error={error} onRetry={onRetry} title={`Couldn't load ${caption.toLowerCase()}`} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          <Table aria-busy={loading || undefined}>
            <TableCaption className="sr-only">{caption}</TableCaption>
            <TableHeader>
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id} className="hover:bg-transparent">
                  {group.headers.map((header) => {
                    const sortable = header.column.getCanSort() && !header.isPlaceholder;
                    const sorted = header.column.getIsSorted();
                    return (
                      <TableHead
                        key={header.id}
                        aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : sortable ? "none" : undefined}
                        className={cn("h-11 px-4 text-xs font-medium text-muted-foreground", header.column.columnDef.meta?.className)}
                      >
                        {header.isPlaceholder ? null : sortable ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className="-ml-2 inline-flex h-8 items-center gap-1 rounded-md px-2 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {sorted === "asc" ? <ArrowUp aria-hidden="true" className="size-3.5" /> : sorted === "desc" ? <ArrowDown aria-hidden="true" className="size-3.5" /> : <ArrowUpDown aria-hidden="true" className="size-3.5 opacity-50" />}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={`skeleton-${i}`} className="hover:bg-transparent">
                    {table.getVisibleLeafColumns().map((column) => (
                      <TableCell key={column.id} className={cn("h-14 px-4", column.columnDef.meta?.className)}>
                        <Skeleton className="h-4 w-full max-w-32" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columnCount} className="p-6">
                    <EmptyState
                      className="border-0 bg-transparent"
                      icon={empty?.icon}
                      title={filtered ? "Nothing matches" : (empty?.title ?? "Nothing here yet")}
                      description={filtered ? "Try another search or clear the filters." : empty?.description}
                      action={
                        filtered ? (
                          <Button
                            variant="outline"
                            onClick={() => {
                              table.setGlobalFilter("");
                              table.resetColumnFilters();
                              if (outsideSearch && search?.value) search.onChange?.("");
                              filters.forEach((f) => outside(f) && f.value && f.onChange?.(""));
                            }}
                          >
                            Clear search and filters
                          </Button>
                        ) : (
                          empty?.action
                        )
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id} onClick={rowHref ? (e) => openRow(e, row) : undefined} className={cn(rowHref && "cursor-pointer")}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className={cn("h-16 px-4", cell.column.columnDef.meta?.className)}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          {!loading && rows.length > 0 ? <Pager table={table} paging={paging} shown={rows.length} /> : null}
        </div>
      )}
    </div>
  );
}

function Pager<T>({ table, paging, shown }: { table: ReturnType<typeof useReactTable<T>>; paging: DataTablePaging; shown: number }) {
  let summary: string;
  let canPrev: boolean;
  let canNext: boolean;
  let prev: () => void;
  let next: () => void;
  if (paging.mode === "server") {
    const start = paging.pageIndex * paging.pageSize + 1;
    summary = `${start}–${start + shown - 1}${paging.total !== undefined ? ` of ${paging.total}` : ""}`;
    canPrev = paging.pageIndex > 0;
    canNext = paging.hasNextPage;
    prev = () => paging.onPageChange(paging.pageIndex - 1);
    next = () => paging.onPageChange(paging.pageIndex + 1);
  } else {
    const { pageIndex, pageSize } = table.getState().pagination;
    const total = table.getFilteredRowModel().rows.length;
    const start = pageIndex * pageSize + 1;
    summary = `${start}–${start + shown - 1} of ${total}`;
    canPrev = table.getCanPreviousPage();
    canNext = table.getCanNextPage();
    prev = () => table.previousPage();
    next = () => table.nextPage();
  }
  if (!canPrev && !canNext && paging.mode === "client") {
    return <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">{summary}</p>;
  }
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {summary}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={prev} disabled={!canPrev}>
          <ChevronLeft aria-hidden="true" />
          Previous
        </Button>
        <Button variant="outline" size="sm" onClick={next} disabled={!canNext}>
          Next
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}

/**
 * A status column: plain-language badge, filterable by the raw status (pair with a
 * `DataTableFilter` whose options come from `statusOptions(kind)`), sorted by its label.
 */
export function statusColumn<T>(opts: { id: string; header: string; kind: StatusKind; get: (row: T) => string }): ColumnDef<T, unknown> {
  return {
    id: opts.id,
    header: opts.header,
    accessorFn: (row) => opts.get(row),
    cell: ({ getValue }) => <StatusBadge kind={opts.kind} status={String(getValue())} />,
    filterFn: (row, columnId, value) => !value || row.getValue(columnId) === value,
    sortingFn: (a, b, columnId) => statusStyle(opts.kind, String(a.getValue(columnId))).label.localeCompare(statusStyle(opts.kind, String(b.getValue(columnId))).label),
  };
}

/** Filter options for a status kind, in the order the labels are defined. */
export function statusOptions(kind: StatusKind, only?: readonly string[]): { value: string; label: string }[] {
  return Object.keys(STATUS_LABELS[kind])
    .filter((value) => !only || only.includes(value))
    .map((value) => ({ value, label: statusStyle(kind, value).label }));
}

/**
 * A person in a table row: initials in a circle, the name, and a grey line under it (a phone
 * number, a reference). Pass `href` to make the name the row's link.
 */
export function PersonCell({ name, detail, href }: { name: string; detail?: string; href?: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
        {initials || "?"}
      </span>
      <span className="min-w-0">
        {href ? (
          <Link href={href} className="block truncate font-medium text-foreground hover:underline">
            {name}
          </Link>
        ) : (
          <span className="block truncate font-medium text-foreground">{name}</span>
        )}
        {detail ? <span className="block truncate text-xs text-muted-foreground">{detail}</span> : null}
      </span>
    </span>
  );
}
