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
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";

import { Icon } from "@/components/lw/Icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ApiFailure } from "@/lib/client-api";
import { cn } from "@/lib/utils";

import { ColumnHeader, FacetedFilter, Pagination, ViewOptions } from "./DataTableParts";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { STATUS_LABELS, StatusBadge, statusStyle, type StatusKind } from "./StatusBadge";

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Classes for this column's <th> and <td>, e.g. "hidden md:table-cell" or "text-right". */
    className?: string;
    /** The column's name in the "View" menu and sort menus when the header is not plain text. */
    label?: string;
  }
}

/** A filter over one column (client paging) or one query parameter (server paging). */
export interface DataTableFilter {
  /** The column id (client mode) or your own key (server mode). */
  id: string;
  /** Names the filter button ("Status"). */
  label: string;
  /** What "show everything" is called ("All events"); used in the filter's clear item. */
  allLabel?: string;
  options: { value: string; label: string }[];
  /**
   * Server mode, or a client-mode filter the caller applies itself (e.g. a backend query
   * parameter): the current value ("" for all) and what to do on change.
   */
  value?: string;
  onChange?: (value: string) => void;
}

export type DataTablePaging =
  /** The table pages the rows it was given; staff choose 10, 20, 30 or 50 rows per page. */
  | { mode: "client"; pageSize?: number }
  /**
   * The backend pages: you load one page at a time. Cursor APIs know only whether there is a next
   * page (`hasNextPage`); give `total` when the API returns one, and `knownPages` when you can
   * jump back to pages you have seen (their cursors are kept).
   */
  | {
      mode: "server";
      pageIndex: number;
      pageSize: number;
      hasNextPage: boolean;
      total?: number;
      knownPages?: number;
      onPageChange: (pageIndex: number) => void;
    };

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
  /** Kept for older callers; every filter is now a shadcn faceted filter button. */
  filterStyle?: "auto" | "inline" | "menu";
  paging?: DataTablePaging;
  /** Makes the whole row open this link on click, with "Open details" in the row's ⋯ menu. */
  rowHref?: (row: T) => string;
  /** Opens the row in place (a side drawer) instead of going to `rowHref`: row click and the ⋯ menu call it. */
  onOpen?: (row: T) => void;
  /** Who or what the row is, for screen readers ("Sarah Namutebi"); defaults to the row id. */
  rowLabel?: (row: T) => string;
  /** `false` keeps rowHref's click-to-open but leaves out the ⋯ column (the caller has its own). */
  details?: boolean;
  /**
   * shadcn row selection: a checkbox on each row and in the header, and "2 of 40 row(s) selected"
   * under the table. `onSelectionChange` gets the selected rows (for an export or bulk action).
   */
  selectable?: boolean;
  onSelectionChange?: (rows: T[]) => void;
  /** Show the "View" button to hide and show columns (default true). */
  viewOptions?: boolean;
  /** Show the pagination row (default true). Short fixed lists (the levels) turn it off. */
  pagination?: boolean;
  empty?: {
    title: string;
    description?: ReactNode;
    icon?: LucideIcon;
    action?: ReactNode;
  };
  /** "All dates" filter (Figma): the row's date; options Today, Last 7 days, Last 30 days. */
  dates?: { get: (row: T) => string | null | undefined };
  /** Extra controls at the right of the toolbar (export, a bulk action). */
  toolbar?: ReactNode;
  /** The title above the table ("Customers"). */
  title?: ReactNode;
  /** Shown muted after the title: "Customers (1,810)". Numbers are grouped; strings ("200+") as given. */
  count?: number | string | null;
  /** The title's heading level: h1 when the table is the page, h2 under a page title (default). */
  titleAs?: "h1" | "h2";
  /** One muted sentence under the title. */
  description?: ReactNode;
  /** The primary action, at the right of the title ("+ New level"). */
  actions?: ReactNode;
  /** Between the title and the toolbar: tabs, saved views, a notice. */
  subheader?: ReactNode;
  /** Under the pagination: "Load more", a note on what is loaded. */
  footer?: ReactNode;
  className?: string;
  /** A page-level list: a bigger title. Everything else is the same shadcn table. */
  split?: boolean;
}

const DETAILS = "__details__";
const SELECT = "__select__";

export function formatCount(count: number | string): string {
  return typeof count === "number" ? count.toLocaleString("en-US") : count;
}

/**
 * The one list pattern, built like the shadcn/ui data table (the "Tasks" example and the
 * dashboard-01 block) on TanStack Table: a toolbar (search, dashed filter buttons, Reset, the
 * caller's extras and "View" to hide columns), a bordered table with a muted header row whose
 * titles open a sort menu, optional row checkboxes, a ⋯ menu per row, and the pagination row
 * ("Rows per page", "Page x of y", first / previous / next / last).
 *
 * Client mode: pass every loaded row; search, filters, sorting and paging run in the browser.
 * Server mode: pass one page; search and filters are controlled (`value`/`onChange`) and the
 * caller fetches. Below 768 px the table scrolls sideways inside its border; hide minor columns
 * with `meta: { className: "hidden md:table-cell" }`.
 */
export function DataTable<T>({
  caption,
  columns,
  data,
  getRowId,
  loading = false,
  error,
  onRetry,
  search,
  filters = [],
  paging = { mode: "client" },
  rowHref,
  onOpen,
  rowLabel,
  details = true,
  selectable = false,
  onSelectionChange,
  viewOptions = false,
  pagination: showPagination = true,
  empty,
  toolbar,
  title,
  count,
  titleAs: TitleTag = "h2",
  description,
  actions,
  subheader,
  footer,
  className,
  split = false,
  dates,
}: DataTableProps<T>) {
  const router = useRouter();
  const [range, setRange] = useState<DateRange>("all");
  const rangeData = useMemo(() => (dates && range !== "all" ? data.filter((row) => inRange(dates.get(row), range)) : data), [data, dates, range]);
  const searchId = useId();
  const server = paging.mode === "server";
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: paging.mode === "client" ? (paging.pageSize ?? 10) : paging.pageSize,
  });
  const nameOf = (row: Row<T>) => (rowLabel ? rowLabel(row.original) : row.id);

  const selectColumn: ColumnDef<T, unknown> = {
    id: SELECT,
    enableSorting: false,
    enableHiding: false,
    enableGlobalFilter: false,
    meta: { className: "w-px pr-0" },
    header: ({ table }) => (
      <Checkbox
        checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")}
        onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
        aria-label="Select all rows on this page"
      />
    ),
    cell: ({ row }) => <Checkbox checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(!!v)} aria-label={`Select ${nameOf(row)}`} />,
  };

  const detailsColumn: ColumnDef<T, unknown> = {
    id: DETAILS,
    enableSorting: false,
    enableHiding: false,
    enableGlobalFilter: false,
    header: () => <span className="sr-only">Actions</span>,
    meta: { className: "w-px text-right" },
    cell: ({ row }) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground data-[state=open]:bg-muted">
            <Icon name="more" className="size-5 text-foreground" />
            <span className="sr-only">Open menu for {nameOf(row)}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {onOpen ? (
            <DropdownMenuItem onSelect={() => onOpen(row.original)}>Details for {nameOf(row)}</DropdownMenuItem>
          ) : (
            <DropdownMenuItem asChild>
              <Link href={rowHref!(row.original)}>Details for {nameOf(row)}</Link>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  };

  const allColumns: ColumnDef<T, unknown>[] = [...(selectable ? [selectColumn] : []), ...columns, ...((rowHref || onOpen) && details ? [detailsColumn] : [])];

  const table = useReactTable({
    data: rangeData as T[],
    columns: allColumns,
    getRowId: getRowId ? (row) => getRowId(row) : undefined,
    state: server ? { sorting, columnVisibility, rowSelection } : { sorting, globalFilter, columnFilters, pagination, columnVisibility, rowSelection },
    enableRowSelection: selectable,
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onPaginationChange: setPagination,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    globalFilterFn: "includesString",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(server
      ? { manualPagination: true, manualFiltering: true }
      : {
          getFilteredRowModel: getFilteredRowModel(),
          ...(showPagination ? { getPaginationRowModel: getPaginationRowModel() } : {}),
        }),
  });

  const selectedRows = selectable ? table.getSelectedRowModel().rows : [];
  const selectedKey = selectedRows.map((r) => r.id).join("|");
  useEffect(() => {
    if (onSelectionChange) onSelectionChange(table.getSelectedRowModel().rows.map((r) => r.original));
    // Only when the selection itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  const rows = table.getRowModel().rows;
  const columnCount = table.getVisibleLeafColumns().length;
  // In client mode a search or filter with its own onChange is the caller's to apply.
  const outsideSearch = server || search?.onChange !== undefined;
  const outside = (f: DataTableFilter) => server || f.onChange !== undefined;
  function filterValue(f: DataTableFilter): string {
    if (outside(f)) return f.value ?? "";
    return (table.getColumn(f.id)?.getFilterValue() as string | undefined) ?? "";
  }
  function setFilter(f: DataTableFilter, value: string) {
    if (outside(f)) f.onChange?.(value);
    else table.getColumn(f.id)?.setFilterValue(value || undefined);
  }
  const searchValue = outsideSearch ? (search?.value ?? "") : globalFilter;
  const narrowed = searchValue !== "" || filters.some((f) => filterValue(f) !== "");
  const filtered = !server ? narrowed : false;
  function resetAll() {
    if (outsideSearch) {
      if (search?.value) search.onChange?.("");
    } else table.setGlobalFilter("");
    filters.forEach((f) => filterValue(f) !== "" && setFilter(f, ""));
  }

  function openRow(event: React.MouseEvent, row: Row<T>) {
    if (!rowHref && !onOpen) return;
    // Let links, buttons, checkboxes and menus inside the row do their own thing.
    if ((event.target as HTMLElement).closest("a, button, input, select, textarea, [role=menuitem], [role=checkbox], [role=menu]")) return;
    if (onOpen) onOpen(row.original);
    else if (rowHref) router.push(rowHref(row.original));
  }

  const hasHeader = title !== undefined || actions !== undefined || description !== undefined;
  const hasToolbar = !!search || filters.length > 0 || !!toolbar || viewOptions || !!dates;

  // Pagination numbers for both modes.
  let pageIndex: number;
  let pageCount: number | null;
  let canPrev: boolean;
  let canNext: boolean;
  let go: (index: number) => void;
  let shownText: string;
  if (paging.mode === "server") {
    pageIndex = paging.pageIndex;
    pageCount = paging.total !== undefined ? Math.max(1, Math.ceil(paging.total / paging.pageSize)) : null;
    canPrev = paging.pageIndex > 0;
    canNext = paging.hasNextPage;
    go = (i) => paging.onPageChange(Math.max(0, i));
    const start = paging.pageIndex * paging.pageSize + 1;
    shownText = `Showing ${start}–${start + rows.length - 1}${paging.total !== undefined ? ` of ${formatCount(paging.total)}` : ""}`;
  } else {
    const state = table.getState().pagination;
    pageIndex = state.pageIndex;
    pageCount = table.getPageCount();
    canPrev = table.getCanPreviousPage();
    canNext = table.getCanNextPage();
    go = (i) => table.setPageIndex(i);
    const total = table.getFilteredRowModel().rows.length;
    const start = state.pageIndex * state.pageSize + 1;
    shownText = `Showing ${start}–${start + rows.length - 1} of ${formatCount(total)}`;
  }
  const left = shownText;

  const tableEl = (
    <Table aria-busy={loading || undefined}>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader className="bg-background">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id} className="hover:bg-transparent">
            {group.headers.map((header) => {
              const sortable = header.column.getCanSort() && !header.isPlaceholder;
              const sorted = header.column.getIsSorted();
              return (
                <TableHead
                  key={header.id}
                  aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : sortable ? "none" : undefined}
                  className={cn("h-[52px] px-4 text-sm font-semibold text-muted-foreground first:pl-6 last:pr-6", header.column.columnDef.meta?.className)}
                >
                  {header.isPlaceholder ? null : sortable ? (
                    <ColumnHeader column={header.column} title={flexRender(header.column.columnDef.header, header.getContext())} />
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
                <TableCell key={column.id} className={cn("h-14 px-3 first:pl-4 last:pr-4", column.columnDef.meta?.className)}>
                  <Skeleton className="h-4 w-full max-w-32" />
                </TableCell>
              ))}
            </TableRow>
          ))
        ) : rows.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={columnCount} className="whitespace-normal p-6">
              <EmptyState
                className="border-0 bg-transparent"
                icon={empty?.icon}
                title={filtered ? "Nothing matches" : (empty?.title ?? "Nothing here yet")}
                description={filtered ? "Try another search or clear the filters." : empty?.description}
                action={
                  filtered ? (
                    <Button variant="outline" onClick={resetAll}>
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
            <TableRow
              key={row.id}
              data-state={row.getIsSelected() ? "selected" : undefined}
              onClick={rowHref || onOpen ? (e) => openRow(e, row) : undefined}
              className={cn((rowHref || onOpen) && "cursor-pointer")}
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} className={cn("h-20 px-4 py-3 first:pl-6 last:pr-6", cell.column.columnDef.meta?.className)}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );

  return (
    <section data-slot="data-table" aria-label={hasHeader ? undefined : caption} className={cn("grid min-w-0 gap-5 rounded-2xl bg-card p-4 sm:p-6", className)}>
      {hasHeader && (description !== undefined || actions !== undefined) ? (
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">{description ? <p className="max-w-prose text-sm text-muted-foreground">{description}</p> : null}</div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}

      {subheader}

      <div role={hasToolbar ? "search" : undefined} aria-label={hasToolbar ? `Search and filter ${caption.toLowerCase()}` : undefined} className="flex flex-wrap items-center gap-4">
        {title !== undefined ? (
          <TitleTag className={cn("mr-auto text-foreground", split || TitleTag === "h1" ? "text-2xl font-bold" : "text-sm font-medium")}>
            {title}
            {count !== undefined && count !== null ? (
              <>
                {" "}
                <span className="font-normal text-muted-foreground tabular-nums">({formatCount(count)})</span>
              </>
            ) : null}
          </TitleTag>
        ) : (
          <span className="mr-auto" />
        )}
        {search ? (
          <div className="relative w-full min-w-0 sm:w-80">
            <label htmlFor={searchId} className="sr-only">
              {search.label ?? search.placeholder}
            </label>
            <Icon name="search-normal" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-foreground" />
            <Input
              id={searchId}
              type="search"
              placeholder={search.placeholder}
              value={searchValue}
              onChange={(e) => (outsideSearch ? search.onChange?.(e.target.value) : table.setGlobalFilter(e.target.value))}
              className="h-12 rounded-lg border-input bg-card pl-11 text-sm shadow-none"
            />
          </div>
        ) : null}
        {dates ? <DatesFilter value={range} onChange={setRange} /> : null}
        {filters.map((f) => (
          <FacetedFilter key={f.id} label={f.label} allLabel={f.allLabel} options={f.options} value={filterValue(f)} onChange={(v) => setFilter(f, v)} />
        ))}
        {toolbar}
        {viewOptions ? <ViewOptions table={table} /> : null}
      </div>

      {error ? (
        <ErrorState error={error} onRetry={onRetry} title={`Couldn't load ${caption.toLowerCase()}`} />
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground">{tableEl}</div>
          {showPagination && !loading && rows.length > 0 ? (
            <Pagination
              left={left}
              pageIndex={pageIndex}
              pageCount={pageCount}
              canPrev={canPrev}
              canNext={canNext}
              go={go}
              pageSize={server ? undefined : table.getState().pagination.pageSize}
              onPageSize={server ? undefined : (n) => table.setPageSize(n)}
            />
          ) : null}
        </>
      )}
      {footer ? <div>{footer}</div> : null}
    </section>
  );
}

/** Page numbers to show: all of them up to 7, else the first, the last and the current ± 1. */
export function pageList(current: number, count: number): (number | "gap")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const keep = new Set([0, count - 1, current - 1, current, current + 1].filter((i) => i >= 0 && i < count));
  if (current <= 2) [1, 2, 3].forEach((i) => keep.add(i));
  if (current >= count - 3) [count - 4, count - 3, count - 2].forEach((i) => keep.add(i));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1]! > 1) out.push("gap");
    out.push(n);
  });
  return out;
}

/**
 * A status column: a dot and a plain-language label, filterable by the raw status (pair with a
 * `DataTableFilter` whose options come from `statusOptions(kind)`), sorted by its label.
 */
export function statusColumn<T>(opts: { id: string; header: string; kind: StatusKind; get: (row: T) => string; sub?: (row: T) => ReactNode }): ColumnDef<T, unknown> {
  return {
    id: opts.id,
    header: opts.header,
    accessorFn: (row) => opts.get(row),
    cell: ({ getValue, row }) => <StatusBadge variant="dot" kind={opts.kind} status={String(getValue())} sub={opts.sub?.(row.original)} />,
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

// Initials circles: a soft tint per person, picked from the name so a person keeps their colour.

export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

/**
 * A person in a table row: a coloured initials circle, the name, and one muted line under it (a
 * phone number, a reference, "Joined 11 Mar"). Pass `href` to make the name the row's link and
 * `badge` for a small chip after the name ("You").
 */
export function PersonCell({ name, detail, href, badge }: { name: string; detail?: ReactNode; href?: string; badge?: ReactNode }) {
  return (
    <span className="flex min-w-44 max-w-72 items-center gap-3">
      <span aria-hidden="true" className="size-9 shrink-0 rounded-full bg-[#bebbff]" />
      <span className="grid min-w-0">
        <span className="flex min-w-0 items-center gap-2">
          {href ? (
            <Link href={href} className="block min-w-0 truncate text-sm leading-6 font-medium text-foreground underline-offset-4 hover:underline">
              {name}
            </Link>
          ) : (
            <span className="truncate text-sm font-medium text-foreground">{name}</span>
          )}
          {badge}
        </span>
        {detail ? <span className="truncate text-xs text-muted-foreground">{detail}</span> : null}
      </span>
    </span>
  );
}

/** An amount for a right-aligned column: tabular figures, an optional muted line under it. */
export function AmountCell({ amount, detail, tone = "default" }: { amount: ReactNode; detail?: ReactNode; tone?: "default" | "danger" }) {
  return (
    <span className="grid justify-items-end tabular-nums">
      <span className={cn("font-semibold", tone === "danger" ? "text-status-danger" : "text-foreground")} data-money>
        {amount}
      </span>
      {detail ? (
        <span className="text-xs text-muted-foreground" data-money>
          {detail}
        </span>
      ) : null}
    </span>
  );
}

/** A muted date (or date and time) in a table row, with an optional line under it. */
export function DateCell({ iso, text, detail }: { iso: string; text: string; detail?: ReactNode }) {
  return (
    <span className="grid justify-items-start gap-1">
      <time dateTime={iso} className="whitespace-nowrap text-sm text-muted-foreground">
        {text}
      </time>
      {detail}
    </span>
  );
}

type DateRange = "all" | "today" | "7" | "30";
const RANGES: { value: DateRange; label: string }[] = [
  { value: "all", label: "All dates" },
  { value: "today", label: "Today" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
];

function inRange(iso: string | null | undefined, range: DateRange): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  const now = new Date();
  if (range === "today") return new Date(iso).toDateString() === now.toDateString();
  return now.getTime() - t <= Number(range) * 86_400_000;
}

/** Figma "All dates" dropdown: a calendar icon, the range and a down arrow. */
function DatesFilter({ value, onChange }: { value: DateRange; onChange: (v: DateRange) => void }) {
  const picked = RANGES.find((r) => r.value === value) ?? RANGES[0]!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-12 gap-2 rounded-lg border-input bg-card px-5 text-sm font-medium text-foreground shadow-none" aria-label={`Dates: ${picked.label}`}>
          <Icon name="calendar" className="size-5" />
          {picked.label}
          <Icon name="arrow-down" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {RANGES.map((r) => (
          <DropdownMenuItem key={r.value} role="menuitemradio" aria-checked={r.value === value} onSelect={() => onChange(r.value)}>
            {r.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
