"use client";

/**
 * The shadcn/ui data-table parts (the "Tasks" example and the dashboard-01 block), in our tokens:
 * a column header with a sort menu, a dashed faceted filter button, the "View" column toggle and
 * the "Rows per page · Page x of y · first/prev/next/last" pagination. Used by DataTable.
 */
import type { Column, Table as TanTable } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ChevronsUpDown, EyeOff, PlusCircle, Settings2, X } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

/** A column's name for menus: `meta.label`, else a string header, else the id. */
export function columnLabel<T>(column: Column<T, unknown>): string {
  const header = column.columnDef.header;
  return column.columnDef.meta?.label ?? (typeof header === "string" ? header : column.id);
}

/** shadcn DataTableColumnHeader: the title as a ghost button opening Ascending / Descending / Hide. */
export function ColumnHeader<T>({ column, title }: { column: Column<T, unknown>; title: ReactNode }) {
  const sorted = column.getIsSorted();
  const label = columnLabel(column);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="-ml-2.5 h-8 gap-1.5 px-2.5 font-medium text-muted-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground">
          {title}
          {sorted === "desc" ? (
            <ArrowDown aria-hidden="true" className="size-3.5 text-foreground" />
          ) : sorted === "asc" ? (
            <ArrowUp aria-hidden="true" className="size-3.5 text-foreground" />
          ) : (
            <ChevronsUpDown aria-hidden="true" className="size-3.5 opacity-60" />
          )}
          <span className="sr-only">, sort or hide {label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => column.toggleSorting(false)}>
          <ArrowUp aria-hidden="true" className="text-muted-foreground" />
          Ascending
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => column.toggleSorting(true)}>
          <ArrowDown aria-hidden="true" className="text-muted-foreground" />
          Descending
        </DropdownMenuItem>
        {sorted ? (
          <DropdownMenuItem onSelect={() => column.clearSorting()}>
            <X aria-hidden="true" className="text-muted-foreground" />
            Clear sort
          </DropdownMenuItem>
        ) : null}
        {column.getCanHide() ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => column.toggleVisibility(false)}>
              <EyeOff aria-hidden="true" className="text-muted-foreground" />
              Hide column
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * shadcn DataTableFacetedFilter: a small dashed button named after the filter; the picked option
 * shows as a badge on it. One option at a time (our filters are single-valued, also on the server).
 */
export function FacetedFilter({
  label,
  options,
  value,
  allLabel,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  allLabel?: string;
  onChange: (value: string) => void;
}) {
  const picked = options.find((o) => o.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 border-dashed bg-card shadow-none" aria-label={picked ? `${label}: ${picked.label}` : label}>
          <PlusCircle aria-hidden="true" />
          {label}
          {picked ? (
            <>
              <Separator orientation="vertical" className="mx-0.5 h-4" />
              <Badge variant="secondary" className="rounded-sm px-1.5 font-normal">
                {picked.label}
              </Badge>
            </>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">{label}</DropdownMenuLabel>
        {options.map((o) => (
          <DropdownMenuItem key={o.value} onSelect={() => onChange(o.value === value ? "" : o.value)} aria-checked={o.value === value} role="menuitemradio">
            <span className={cn("grid size-4 place-items-center rounded-sm border border-input", o.value === value && "border-primary bg-primary text-primary-foreground")}>
              {o.value === value ? <Check aria-hidden="true" className="size-3" /> : null}
            </span>
            {o.label}
          </DropdownMenuItem>
        ))}
        {picked ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange("")} className="justify-center text-center">
              {allLabel ? `Show ${allLabel.toLowerCase()}` : "Clear filter"}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** shadcn DataTableViewOptions: "View" opens a checklist of the columns that can be hidden. */
export function ViewOptions<T>({ table }: { table: TanTable<T> }) {
  // Only columns with a plain name: a column without one would show its internal id.
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide() && (typeof c.columnDef.header === "string" || !!c.columnDef.meta?.label));
  if (hideable.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="ml-auto hidden h-9 bg-card shadow-none lg:flex">
          <Settings2 aria-hidden="true" />
          View
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Show columns</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {hideable.map((column) => (
          <DropdownMenuCheckboxItem key={column.id} checked={column.getIsVisible()} onCheckedChange={(v) => column.toggleVisibility(!!v)} onSelect={(e) => e.preventDefault()}>
            {columnLabel(column)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const PAGE_SIZES = [10, 20, 30, 50];

/**
 * shadcn DataTablePagination: what is shown or selected on the left; rows per page, "Page x of y"
 * and first / previous / next / last on the right. First and last hide on small screens; last also
 * hides when the backend does not say how many pages there are.
 */
export function Pagination({
  left,
  pageIndex,
  pageCount,
  canPrev,
  canNext,
  go,
  pageSize,
  onPageSize,
}: {
  left: ReactNode;
  pageIndex: number;
  /** null when unknown (cursor paging without a total). */
  pageCount: number | null;
  canPrev: boolean;
  canNext: boolean;
  go: (index: number) => void;
  pageSize?: number;
  onPageSize?: (size: number) => void;
}) {
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1">
      <p className="flex-1 text-sm text-muted-foreground tabular-nums" aria-live="polite">
        {left}
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {onPageSize && pageSize ? (
          <div className="hidden items-center gap-2 sm:flex">
            <span className="text-sm font-medium" id="rows-per-page">
              Rows per page
            </span>
            <Select value={String(pageSize)} onValueChange={(v) => onPageSize(Number(v))}>
              <SelectTrigger aria-labelledby="rows-per-page" size="sm" className="h-8 w-[4.5rem] bg-card shadow-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent side="top">
                {PAGE_SIZES.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <span className="text-sm font-medium tabular-nums">
          Page {pageIndex + 1}
          {pageCount !== null ? ` of ${Math.max(1, pageCount)}` : ""}
        </span>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" className="hidden size-8 bg-card shadow-none lg:inline-flex" onClick={() => go(0)} disabled={!canPrev} aria-label="Go to first page">
            <ChevronsLeft aria-hidden="true" />
          </Button>
          <Button variant="outline" size="icon" className="size-8 bg-card shadow-none" onClick={() => go(pageIndex - 1)} disabled={!canPrev} aria-label="Go to previous page">
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button variant="outline" size="icon" className="size-8 bg-card shadow-none" onClick={() => go(pageIndex + 1)} disabled={!canNext} aria-label="Go to next page">
            <ChevronRight aria-hidden="true" />
          </Button>
          {pageCount !== null ? (
            <Button variant="outline" size="icon" className="hidden size-8 bg-card shadow-none lg:inline-flex" onClick={() => go(pageCount - 1)} disabled={!canNext} aria-label="Go to last page">
              <ChevronsRight aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>
    </nav>
  );
}
