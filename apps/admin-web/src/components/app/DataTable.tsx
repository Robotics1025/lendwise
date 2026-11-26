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
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Eye, ListFilter, Search, type LucideIcon } from "lucide-react";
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
  /** Names the dropdown for screen readers and in the Filter menu ("Status"). */
  label: string;
  /** What the dropdown says when nothing is picked; defaults to "All <label>" ("All status"). */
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
  /** The table pages the rows it was given. */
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
  /**
   * How filters show: `inline` as compact text dropdowns at the right of the toolbar, `menu`
   * behind an outlined "Filter" button with a count badge. `auto` (default): inline for up to
   * two filters, the menu for more.
   */
  filterStyle?: "auto" | "inline" | "menu";
  paging?: DataTablePaging;
  /**
   * Makes the whole row open this link on click and adds a trailing "Details >" link, the
   * row's keyboard and screen-reader way in.
   */
  rowHref?: (row: T) => string;
  /** Opens the row in place (a side drawer) instead of going to `rowHref`: row click and the eye button call it. */
  onOpen?: (row: T) => void;
  /** Who or what the "Details" link opens, for screen readers ("Sarah Namutebi"); defaults to the row id. */
  rowLabel?: (row: T) => string;
  /** `false` keeps rowHref's click-to-open but leaves out the "Details >" column. */
  details?: boolean;
  empty?: {
    title: string;
    description?: ReactNode;
    icon?: LucideIcon;
    action?: ReactNode;
  };
  /** Extra controls at the right of the toolbar (export, a bulk action). */
  toolbar?: ReactNode;
  /** The card's title ("Customers"). Without one the card starts at the toolbar. */
  title?: ReactNode;
  /** Shown muted after the title: "Customers (1,810)". Numbers are grouped; strings ("200+") as given. */
  count?: number | string | null;
  /** The title's heading level: h1 when the card is the page, h2 under a page title (default). */
  titleAs?: "h1" | "h2";
  /** One muted sentence under the title. */
  description?: ReactNode;
  /** The card's primary action, at the right of the title ("+ New product"). */
  actions?: ReactNode;
  /** Between the title and the toolbar: saved views, a notice. */
  subheader?: ReactNode;
  /** Inside the card under the pager: "Load more", a note on what is loaded. */
  footer?: ReactNode;
  className?: string;
  /**
   * The reference admin list layout (skill: admin-console-patterns, "List page"): the title block
   * sits on the page, the search and filters get their own card (wide search, outlined dropdowns),
   * then the table card with UPPERCASE headers, an ACTIONS column with an eye icon per row, and a
   * pager with Previous / Next and the current page filled in the brand colour.
   */
  split?: boolean;
}

const ALL = "__all__";
const DETAILS = "__details__";

export function formatCount(count: number | string): string {
  return typeof count === "number" ? count.toLocaleString("en-US") : count;
}

/**
 * The one list pattern (shadcn Table + TanStack Table; docs: lendwise-console-design, "Tables
 * and list pages"): ONE white card holding a header (title, muted count, primary action), a
 * toolbar (a wide grey search on the left; compact dropdown filters or a Filter button on the
 * right), small muted sortable column headers between hairlines, rows with thin dividers and a
 * light hover, a trailing "Details >" link, and a "Showing 1–10 of N" footer with a pager.
 * Right-align amounts with `meta: { className: "text-right" }` (or AmountCell), show people with
 * PersonCell, statuses with statusColumn or `<StatusBadge variant="dot">`.
 *
 * Client mode: pass every loaded row; search, filters, sorting and paging run in the browser.
 * Server mode: pass one page; search and filters are controlled (`value`/`onChange`) and the
 * caller fetches. Below 768 px the table scrolls sideways inside its card; hide minor columns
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
  filterStyle = "auto",
  paging = { mode: "client" },
  rowHref,
  onOpen,
  rowLabel,
  details = true,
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
}: DataTableProps<T>) {
  const router = useRouter();
  const searchId = useId();
  const server = paging.mode === "server";
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: paging.mode === "client" ? (paging.pageSize ?? 10) : paging.pageSize,
  });

  const withDetails: ColumnDef<T, unknown>[] =
    (rowHref || onOpen) && details
      ? [
          ...columns,
          {
            id: DETAILS,
            enableSorting: false,
            enableGlobalFilter: false,
            header: () => (split ? "Actions" : <span className="sr-only">Open</span>),
            meta: { className: "w-px text-right" },
            cell: ({ row }) =>
              onOpen ? (
                <button
                  type="button"
                  onClick={() => onOpen(row.original)}
                  className={cn(
                    split
                      ? "inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      : "inline-flex min-h-6 items-center gap-0.5 whitespace-nowrap rounded-md text-sm font-medium text-link underline-offset-4 hover:underline",
                    "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
                  )}
                >
                  {split ? <Eye aria-hidden="true" className="size-[18px]" /> : "Details "}
                  <span className="sr-only">Details for {rowLabel ? rowLabel(row.original) : row.id}</span>
                  {split ? null : <ChevronRight aria-hidden="true" className="size-4" />}
                </button>
              ) : split ? (
                <Link
                  href={rowHref!(row.original)}
                  className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <Eye aria-hidden="true" className="size-[18px]" />
                  <span className="sr-only">Details for {rowLabel ? rowLabel(row.original) : row.id}</span>
                </Link>
              ) : (
                <Link href={rowHref!(row.original)} className="inline-flex min-h-6 items-center gap-0.5 whitespace-nowrap rounded-md text-sm font-medium text-link underline-offset-4 hover:underline">
                  Details <span className="sr-only">for {rowLabel ? rowLabel(row.original) : row.id}</span>
                  <ChevronRight aria-hidden="true" className="size-4" />
                </Link>
              ),
          },
        ]
      : columns;

  const table = useReactTable({
    data: data as T[],
    columns: withDetails,
    getRowId: getRowId ? (row) => getRowId(row) : undefined,
    state: server ? { sorting } : { sorting, globalFilter, columnFilters, pagination },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onPaginationChange: setPagination,
    globalFilterFn: "includesString",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(server
      ? { manualPagination: true, manualFiltering: true }
      : {
          getFilteredRowModel: getFilteredRowModel(),
          getPaginationRowModel: getPaginationRowModel(),
        }),
  });

  const rows = table.getRowModel().rows;
  const columnCount = table.getVisibleLeafColumns().length;
  // In client mode a search or filter with its own onChange is the caller's to apply.
  const outsideSearch = server || search?.onChange !== undefined;
  const outside = (f: DataTableFilter) => server || f.onChange !== undefined;
  const filtered = !server && (globalFilter !== "" || columnFilters.length > 0 || (outsideSearch && !!search?.value) || filters.some((f) => outside(f) && !!f.value));
  function filterValue(f: DataTableFilter): string {
    if (outside(f)) return f.value ?? "";
    return (table.getColumn(f.id)?.getFilterValue() as string | undefined) ?? "";
  }
  const activeFilters = filters.filter((f) => filterValue(f) !== "").length;
  function setFilter(f: DataTableFilter, value: string) {
    if (outside(f)) f.onChange?.(value);
    else table.getColumn(f.id)?.setFilterValue(value || undefined);
  }
  const inline = filterStyle === "inline" || (filterStyle === "auto" && filters.length <= 2);

  function openRow(event: React.MouseEvent, row: Row<T>) {
    if (!rowHref && !onOpen) return;
    // Let links, buttons and inputs inside the row do their own thing.
    if ((event.target as HTMLElement).closest("a, button, input, select, textarea, [role=menuitem], [role=checkbox]")) return;
    if (onOpen) onOpen(row.original);
    else if (rowHref) router.push(rowHref(row.original));
  }

  const hasHeader = title !== undefined || actions !== undefined;
  const hasToolbar = !!search || filters.length > 0 || !!toolbar;
  const pad = "px-4 sm:px-6";

  const tableEl = (
    <Table aria-busy={loading || undefined}>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader className="[&_tr]:border-y [&_tr]:border-border">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id} className="hover:bg-transparent">
            {group.headers.map((header) => {
              const sortable = header.column.getCanSort() && !header.isPlaceholder;
              const sorted = header.column.getIsSorted();
              return (
                <TableHead
                  key={header.id}
                  aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : sortable ? "none" : undefined}
                  className={cn(
                    split
                      ? "h-14 px-4 text-[11px] font-bold tracking-wider text-muted-foreground uppercase sm:first:pl-6 sm:last:pr-6"
                      : "h-11 bg-muted/40 px-4 text-[11px] font-bold tracking-wider text-muted-foreground uppercase sm:first:pl-6 sm:last:pr-6",
                    header.column.columnDef.meta?.className,
                  )}
                >
                  {header.isPlaceholder ? null : sortable ? (
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className="-mx-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {sorted === "asc" ? (
                        <ArrowUp aria-hidden="true" className="size-3.5 text-foreground" />
                      ) : sorted === "desc" ? (
                        <ArrowDown aria-hidden="true" className="size-3.5 text-foreground" />
                      ) : (
                        <ChevronsUpDown aria-hidden="true" className="size-3.5 opacity-60" />
                      )}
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
            <TableRow key={`skeleton-${i}`} className="border-border hover:bg-transparent">
              {table.getVisibleLeafColumns().map((column) => (
                <TableCell key={column.id} className={cn("h-16 px-4 sm:first:pl-6 sm:last:pr-6", column.columnDef.meta?.className)}>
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
            <TableRow key={row.id} onClick={rowHref || onOpen ? (e) => openRow(e, row) : undefined} className={cn("border-border hover:bg-muted/50", (rowHref || onOpen) && "cursor-pointer")}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} className={cn(split ? "h-20 px-4 py-4 sm:first:pl-6 sm:last:pr-6" : "h-16 px-4 py-3 sm:first:pl-6 sm:last:pr-6", cell.column.columnDef.meta?.className)}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );

  const searchBox = search ? (
    <div className={cn("relative min-w-0", split ? "sm:flex-1" : "sm:max-w-md sm:flex-1")}>
      <label htmlFor={searchId} className="sr-only">
        {search.label ?? search.placeholder}
      </label>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        id={searchId}
        type="search"
        placeholder={search.placeholder}
        value={outsideSearch ? (search.value ?? "") : globalFilter}
        onChange={(e) => (outsideSearch ? search.onChange?.(e.target.value) : table.setGlobalFilter(e.target.value))}
        className={cn("h-10 pl-9 shadow-none", split ? "rounded-xl border-border bg-card dark:bg-card" : "border-transparent bg-muted focus-visible:bg-card dark:bg-muted dark:focus-visible:bg-card")}
      />
    </div>
  ) : null;

  if (split) {
    const TitleBig = TitleTag;
    return (
      <div data-slot="data-table" className={cn("grid min-w-0 gap-5", className)}>
        {hasHeader ? (
          <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              {title !== undefined ? (
                <TitleBig className={cn("font-bold tracking-tight text-foreground", TitleTag === "h1" ? "text-[1.875rem] leading-tight" : "text-xl")}>
                  {title}
                  {count !== undefined && count !== null ? (
                    <>
                      {" "}
                      <span className="font-normal text-muted-foreground tabular-nums">({formatCount(count)})</span>
                    </>
                  ) : null}
                </TitleBig>
              ) : null}
              {description ? <p className="mt-1.5 max-w-prose text-[0.9375rem] text-muted-foreground">{description}</p> : null}
            </div>
            {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
          </header>
        ) : null}
        {subheader}
        {hasToolbar ? (
          <div
            role="search"
            aria-label={`Search and filter ${caption.toLowerCase()}`}
            className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft sm:flex-row sm:flex-wrap sm:items-center"
          >
            {searchBox}
            {filters.map((f) => (
              <Select key={f.id} value={filterValue(f) || ALL} onValueChange={(v) => setFilter(f, v === ALL ? "" : v)}>
                <SelectTrigger aria-label={f.label} className="h-10 min-w-36 rounded-xl bg-card px-3.5 font-medium text-foreground shadow-none dark:bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  <SelectItem value={ALL}>{f.allLabel ?? `All ${f.label.toLowerCase()}`}</SelectItem>
                  {f.options.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}
            {toolbar ? <div className="flex flex-wrap items-center gap-2">{toolbar}</div> : null}
          </div>
        ) : null}
        <section aria-label={caption} className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-soft">
          {error ? (
            <div className="p-5">
              <ErrorState error={error} onRetry={onRetry} title={`Couldn't load ${caption.toLowerCase()}`} />
            </div>
          ) : (
            <>
              {tableEl}
              {!loading && rows.length > 0 ? <Pager table={table} paging={paging} shown={rows.length} split /> : null}
            </>
          )}
          {footer ? <div className="border-t border-border px-6 py-3">{footer}</div> : null}
        </section>
      </div>
    );
  }

  return (
    <section data-slot="data-table" aria-label={hasHeader ? undefined : caption} className={cn("min-w-0 overflow-hidden rounded-2xl border border-border bg-card text-card-foreground", className)}>
      {hasHeader ? (
        <header className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-3 pt-5", pad)}>
          <div className="min-w-0">
            {title !== undefined ? (
              <TitleTag className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                {title}
                {count !== undefined && count !== null ? (
                  <>
                    {" "}
                    <span className="font-normal text-muted-foreground tabular-nums">({formatCount(count)})</span>
                  </>
                ) : null}
              </TitleTag>
            ) : null}
            {description ? <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}

      {subheader ? <div className={cn(pad, hasHeader ? "pt-4" : "pt-5")}>{subheader}</div> : null}

      {hasToolbar ? (
        <div className={cn("flex flex-col gap-2 pb-4 sm:flex-row sm:flex-wrap sm:items-center", pad, hasHeader || subheader ? "pt-4" : "pt-5")}>
          {searchBox}
          {filters.length || toolbar ? (
            <div className="flex flex-wrap items-center gap-1 sm:ml-auto">
              {inline
                ? filters.map((f) => (
                    <Select key={f.id} value={filterValue(f) || ALL} onValueChange={(v) => setFilter(f, v === ALL ? "" : v)}>
                      <SelectTrigger
                        aria-label={f.label}
                        className="h-9 border-transparent bg-transparent px-2.5 font-medium text-foreground shadow-none hover:bg-muted data-[state=open]:bg-muted dark:bg-transparent dark:hover:bg-muted"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper" align="end">
                        <SelectItem value={ALL}>{f.allLabel ?? `All ${f.label.toLowerCase()}`}</SelectItem>
                        {f.options.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ))
                : null}
              {!inline && filters.length ? (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className="h-9 bg-card shadow-none">
                      <ListFilter aria-hidden="true" />
                      Filter{" "}
                      {activeFilters > 0 ? (
                        <span className="grid min-w-5 place-items-center rounded-full bg-foreground px-1 text-xs font-semibold text-background tabular-nums">
                          {activeFilters} <span className="sr-only">active</span>
                        </span>
                      ) : null}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="grid w-72 gap-4">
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
                            <SelectItem value={ALL}>{f.allLabel ?? "All"}</SelectItem>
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
              {toolbar ? <div className="flex flex-wrap items-center gap-2 sm:pl-1">{toolbar}</div> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className={cn("pb-5", pad, hasHeader || hasToolbar || subheader ? "" : "pt-5")}>
          <ErrorState error={error} onRetry={onRetry} title={`Couldn't load ${caption.toLowerCase()}`} />
        </div>
      ) : (
        <>
          {tableEl}
          {!loading && rows.length > 0 ? <Pager table={table} paging={paging} shown={rows.length} /> : null}
        </>
      )}
      {footer ? <div className={cn("border-t border-border py-3", pad)}>{footer}</div> : null}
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

function Pager<T>({ table, paging, shown, split = false }: { table: ReturnType<typeof useReactTable<T>>; paging: DataTablePaging; shown: number; split?: boolean }) {
  let summary: string;
  let current: number;
  let pages: number;
  let canPrev: boolean;
  let canNext: boolean;
  let go: (index: number) => void;
  if (paging.mode === "server") {
    const start = paging.pageIndex * paging.pageSize + 1;
    summary = `Showing ${start}–${start + shown - 1}${paging.total !== undefined ? ` of ${formatCount(paging.total)}` : ""}`;
    current = paging.pageIndex;
    // Without a total, offer the pages seen so far and the next one.
    pages = paging.total !== undefined ? Math.max(1, Math.ceil(paging.total / paging.pageSize)) : Math.max(paging.knownPages ?? 0, paging.pageIndex + (paging.hasNextPage ? 2 : 1));
    canPrev = paging.pageIndex > 0;
    canNext = paging.hasNextPage;
    go = (index) => paging.onPageChange(index);
  } else {
    const { pageIndex, pageSize } = table.getState().pagination;
    const total = table.getFilteredRowModel().rows.length;
    const start = pageIndex * pageSize + 1;
    summary = `Showing ${start}–${start + shown - 1} of ${formatCount(total)}`;
    current = pageIndex;
    pages = table.getPageCount();
    canPrev = table.getCanPreviousPage();
    canNext = table.getCanNextPage();
    go = (index) => table.setPageIndex(index);
  }
  const single = !canPrev && !canNext;
  if (split) {
    return (
      <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-border px-4 py-4 sm:px-6">
        <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {summary}
        </p>
        {single ? null : (
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" className="h-9 rounded-lg bg-card px-3 shadow-none" onClick={() => go(current - 1)} disabled={!canPrev} aria-label="Previous">
              Previous
            </Button>
            <ul className="hidden items-center gap-1 sm:flex">
              {pageList(current, pages).map((p, i) =>
                p === "gap" ? (
                  <li key={`gap-${i}`} aria-hidden="true" className="w-6 text-center text-sm text-muted-foreground">
                    …
                  </li>
                ) : (
                  <li key={p}>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Page ${p + 1}`}
                      aria-current={p === current ? "page" : undefined}
                      onClick={() => go(p)}
                      className={cn(
                        "size-9 rounded-lg text-sm tabular-nums",
                        p === current ? "bg-primary font-semibold text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : "text-foreground",
                      )}
                    >
                      {p + 1}
                    </Button>
                  </li>
                ),
              )}
            </ul>
            <Button variant="outline" size="sm" className="h-9 rounded-lg bg-card px-3 shadow-none" onClick={() => go(current + 1)} disabled={!canNext} aria-label="Next">
              Next
            </Button>
          </div>
        )}
      </nav>
    );
  }
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-4 py-3 sm:px-6">
      <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
        {summary}
      </p>
      {single ? null : (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="size-9" onClick={() => go(current - 1)} disabled={!canPrev} aria-label="Previous">
            <ChevronLeft aria-hidden="true" />
          </Button>
          <ul className="hidden items-center gap-1 sm:flex">
            {pageList(current, pages).map((p, i) =>
              p === "gap" ? (
                <li key={`gap-${i}`} aria-hidden="true" className="w-6 text-center text-sm text-muted-foreground">
                  …
                </li>
              ) : (
                <li key={p}>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Page ${p + 1}`}
                    aria-current={p === current ? "page" : undefined}
                    onClick={() => go(p)}
                    className={cn("size-9 text-sm tabular-nums", p === current ? "bg-muted font-semibold text-foreground" : "text-muted-foreground")}
                  >
                    {p + 1}
                  </Button>
                </li>
              ),
            )}
          </ul>
          <Button variant="ghost" size="icon" className="size-9" onClick={() => go(current + 1)} disabled={!canNext} aria-label="Next">
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      )}
    </nav>
  );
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
const AVATAR_TINTS = [
  "bg-status-success-bg text-status-success",
  "bg-status-info-bg text-status-info",
  "bg-status-warning-bg text-status-warning",
  "bg-status-neutral-bg text-status-neutral",
  "bg-accent text-accent-foreground",
];

function tintFor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TINTS[h % AVATAR_TINTS.length]!;
}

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
      <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold", tintFor(name))}>
        {initialsOf(name) || "?"}
      </span>
      <span className="grid min-w-0">
        <span className="flex min-w-0 items-center gap-2">
          {href ? (
            <Link href={href} className="block min-w-0 truncate text-sm leading-6 font-semibold text-foreground underline-offset-4 hover:underline">
              {name}
            </Link>
          ) : (
            <span className="truncate text-sm font-semibold text-foreground">{name}</span>
          )}
          {badge}
        </span>
        {detail ? <span className="truncate text-[13px] text-muted-foreground">{detail}</span> : null}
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
