"use client";

import type { CustomerSummary, IdentityStatus, LoanStatus, Portfolio } from "@lendwise/api-types";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { listCustomers } from "@/lib/servicing-api";
import { cn } from "@/lib/utils";

/** The customer list API pages by cursor with no total: the panel walks at most this many rows. */
export const SUMMARY_PAGE = 100;
export const SUMMARY_MAX_PAGES = 10;

export interface IdentityCounts {
  total: number;
  /** True when there were more customers than the walk reads (counts are of the newest). */
  capped: boolean;
  byStatus: Record<IdentityStatus, number>;
  /** Every customer read, newest first (for the status tabs). */
  items: CustomerSummary[];
}

/**
 * Counts customers by ID status by reading the customer list (newest first) a page of 100 at a
 * time, up to 1,000. The API has no count endpoint; this reads only what it returns.
 */
export async function countCustomers(): Promise<{ ok: true; data: IdentityCounts } | { ok: false; error: ApiFailure }> {
  const byStatus: Record<IdentityStatus, number> = { not_started: 0, in_progress: 0, pending: 0, verified: 0, rejected: 0 };
  let total = 0;
  const items: CustomerSummary[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < SUMMARY_MAX_PAGES; page++) {
    const result = await listCustomers({ cursor, limit: SUMMARY_PAGE });
    if (!result.ok) return { ok: false, error: result };
    for (const c of result.data.items) {
      total += 1;
      items.push(c);
      if (c.identity_status in byStatus) byStatus[c.identity_status] += 1;
    }
    cursor = result.data.next_cursor;
    if (!cursor) return { ok: true, data: { total, capped: false, byStatus, items } };
  }
  return { ok: true, data: { total, capped: true, byStatus, items } };
}

function SummaryCard({ title, sub, children, labelId }: { title: string; sub?: ReactNode; children: ReactNode; labelId: string }) {
  return (
    <section aria-labelledby={labelId} className="border-b border-border p-5 last:border-b-0 sm:px-6 xl:px-5">
      <h2 id={labelId} className="text-base font-semibold text-foreground">
        {title}
      </h2>
      {sub ? <p className="mt-0.5 text-[13px] text-muted-foreground">{sub}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const pct = (n: number, of: number) => (of > 0 ? (n / of) * 100 : 0);

/** Verified vs waiting: two big numbers and one split bar, then the rest as small rows. */
export function IdentitySummary({ counts }: { counts: IdentityCounts | "loading" | "error" }) {
  if (counts === "error") {
    return (
      <SummaryCard title="ID checks" labelId="summary-id" sub="Couldn't count customers just now.">
        <p className="text-sm text-muted-foreground">The list on the left still works.</p>
      </SummaryCard>
    );
  }
  if (counts === "loading") {
    return (
      <SummaryCard title="ID checks" labelId="summary-id">
        <div role="status" className="grid gap-3">
          <span className="sr-only">Counting customers</span>
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-2 w-full" />
        </div>
      </SummaryCard>
    );
  }
  const s = counts.byStatus;
  const notStarted = s.not_started + s.in_progress;
  const total = counts.total;
  const segments = [
    { key: "verified", value: s.verified, className: "bg-status-success" },
    { key: "pending", value: s.pending, className: "bg-status-warning" },
    { key: "other", value: notStarted + s.rejected, className: "bg-muted-foreground/30" },
  ];
  return (
    <SummaryCard title="ID checks" labelId="summary-id" sub={counts.capped ? `Of the newest ${total.toLocaleString("en-US")} customers` : `All ${total.toLocaleString("en-US")} customers`}>
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <span aria-hidden="true" className="size-2 rounded-full bg-status-success" />
            Verified
          </dt>
          <dd className="text-2xl font-semibold tabular-nums text-foreground">{s.verified.toLocaleString("en-US")}</dd>
        </div>
        <div className="text-right">
          <dt className="flex items-center justify-end gap-1.5 text-[13px] text-muted-foreground">
            <span aria-hidden="true" className="size-2 rounded-full bg-status-warning" />
            To check
          </dt>
          <dd className="text-2xl font-semibold tabular-nums text-foreground">{s.pending.toLocaleString("en-US")}</dd>
        </div>
      </dl>
      <div aria-hidden="true" className="mt-3 flex h-2 gap-1 overflow-hidden rounded-full">
        {total > 0 ? (
          segments.filter((x) => x.value > 0).map((x) => <span key={x.key} className={cn("h-full rounded-full", x.className)} style={{ width: `${pct(x.value, total)}%` }} />)
        ) : (
          <span className="h-full w-full rounded-full bg-muted" />
        )}
      </div>
      <dl className="mt-4 grid gap-2 text-sm">
        <div className="flex items-center justify-between gap-2">
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden="true" className="size-2 rounded-full bg-muted-foreground/30" />
            Not started or filling in
          </dt>
          <dd className="font-medium tabular-nums text-foreground">{notStarted.toLocaleString("en-US")}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden="true" className="size-2 rounded-full bg-muted-foreground/30" />
            Rejected
          </dt>
          <dd className="font-medium tabular-nums text-foreground">{s.rejected.toLocaleString("en-US")}</dd>
        </div>
      </dl>
    </SummaryCard>
  );
}

const LOAN_ROWS: { key: LoanStatus | "late"; label: string }[] = [
  { key: "active", label: "Repaying" },
  { key: "late", label: "Of those, late" },
  { key: "awaiting_payout", label: "Money being sent" },
  { key: "payout_failed", label: "Money not sent" },
  { key: "repaid", label: "Paid off" },
];

/** Is this the GET /v1/portfolio shape? (A failed or odd answer leaves the card out.) */
export function isPortfolio(value: unknown): value is Portfolio {
  return typeof value === "object" && value !== null && typeof (value as Portfolio).loans_by_status === "object" && Array.isArray((value as Portfolio).currencies);
}

/** Loans by state from the loan book, as horizontal bars with counts. */
export function LoanStateSummary({ portfolio }: { portfolio: Portfolio }) {
  const by: Partial<Record<LoanStatus, number>> = portfolio.loans_by_status ?? {};
  const figures = portfolio.currencies.find((c) => c.currency === "UGX") ?? portfolio.currencies[0];
  const value = (key: LoanStatus | "late") => (key === "late" ? (figures?.overdue_count ?? 0) : (by[key] ?? 0));
  const max = Math.max(1, ...LOAN_ROWS.map((r) => value(r.key)));
  return (
    <SummaryCard title="Loans by state" labelId="summary-loans" sub={<>The whole loan book, {formatDateTime(portfolio.as_of)}</>}>
      <dl className="grid gap-1.5">
        {LOAN_ROWS.map((r) => {
          const n = value(r.key);
          return (
            <div key={r.key} className="relative flex h-8 items-center justify-between gap-2 overflow-hidden rounded-md px-2.5 text-sm">
              <span
                aria-hidden="true"
                className={cn("absolute inset-y-0 left-0 rounded-md", r.key === "late" ? "bg-status-danger-bg" : "bg-accent")}
                style={{ width: `${Math.max(pct(n, max), n > 0 ? 6 : 0)}%` }}
              />
              <dt className={cn("relative text-foreground", r.key === "late" && "pl-3")}>{r.label}</dt>
              <dd className="relative font-medium tabular-nums text-foreground">{n.toLocaleString("en-US")}</dd>
            </div>
          );
        })}
      </dl>
    </SummaryCard>
  );
}
