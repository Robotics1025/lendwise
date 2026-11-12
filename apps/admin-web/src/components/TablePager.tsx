"use client";

import { Icon } from "./Icon";

/** Rows of `page` (0-based) when showing `size` per page. */
export function pageSlice<T>(rows: readonly T[], page: number, size: number): T[] {
  return rows.slice(page * size, page * size + size);
}

/**
 * Previous / Next paging over rows already loaded in the browser (the loans endpoint has no
 * server paging). "Showing 26–50 of 120"; `note` adds context such as "newest 200 loaded".
 */
export function TablePager({ page, size, total, onPage, note }: { page: number; size: number; total: number; onPage: (page: number) => void; note?: string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const first = total === 0 ? 0 : page * size + 1;
  const last = Math.min(total, (page + 1) * size);
  return (
    <nav aria-label="Pages" className="flex flex-col gap-3 border-t border-line px-1 pt-4 sm:flex-row sm:items-center sm:justify-between md:px-4 md:pb-4">
      <p className="text-sm text-text-muted" aria-live="polite">
        Showing <strong className="text-text">{first}</strong>–<strong className="text-text">{last}</strong> of <strong className="text-text">{total}</strong>
        {note ? ` · ${note}` : ""}
      </p>
      {pages > 1 ? (
        <div className="flex items-center gap-2">
          <button type="button" className="btn-secondary btn-sm" disabled={page === 0} onClick={() => onPage(page - 1)}>
            <Icon name="arrow-left" size={16} />
            Previous
          </button>
          <span className="text-sm tabular-nums text-text-muted">
            Page {page + 1} of {pages}
          </span>
          <button type="button" className="btn-secondary btn-sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>
            Next
            <Icon name="arrow-right" size={16} />
          </button>
        </div>
      ) : null}
    </nav>
  );
}
