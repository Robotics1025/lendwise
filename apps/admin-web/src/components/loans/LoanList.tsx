"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
import {
  LOAN_FILTERS,
  LOAN_FILTER_LABELS,
  canReadCustomers,
  isOverdue,
  loanStatusQuery,
  matchesLoanFilter,
  matchesReference,
  shortId,
  type LoanFilter,
  type LoanView,
} from "@/lib/servicing";
import { listCustomers, listLoans } from "@/lib/servicing-api";

import { BorrowerLink, rememberBorrowerName, useBorrowerNames } from "../BorrowerName";
import { FilterPills } from "../FilterBar";
import { Icon } from "../Icon";
import { SearchBox } from "../ListParts";
import { MetricCard, MetricRow } from "../MetricCard";
import { LoanStatusChip } from "../ServicingChips";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";
import { TablePager, pageSlice } from "../TablePager";

const PAGE_SIZE = 25;
const FETCH_LIMIT = 200;
/** Customers matched by a name, phone or NIN search whose loans are fetched. */
const MAX_SEARCH_BORROWERS = 5;

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: LoanView[] };
type Search =
  | { kind: "idle" }
  | { kind: "searching"; text: string }
  | { kind: "done"; text: string; loans: LoanView[]; borrowers: number; error: ApiFailure | null };

const EMPTY: Record<LoanFilter, string> = {
  all: "No loans yet. A loan opens when a borrower accepts an offer.",
  awaiting_payout: "No loan is waiting for its payout.",
  payout_failed: "No payout has failed. Nothing to retry.",
  active: "No active loans.",
  overdue: "No loan is overdue. Everyone is up to date.",
  repaid: "No loan has been repaid yet.",
};

/** The loan book (staff): status pills, search by reference or borrower, and client-side pages. */
export function LoanList({ initialFilter = "all" }: { initialFilter?: LoanFilter }) {
  const me = useMe();
  const canOpenCustomers = canReadCustomers(me.roles);
  const [filter, setFilter] = useState<LoanFilter>(initialFilter);
  const [all, setAll] = useState<Load>({ kind: "loading" });
  const [filtered, setFiltered] = useState<Load>({ kind: "loading" });
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState<Search>({ kind: "idle" });

  const fetchAll = useCallback(async () => {
    setAll({ kind: "loading" });
    const result = await listLoans({ limit: FETCH_LIMIT });
    setAll(result.ok ? { kind: "loaded", items: result.data } : { kind: "error", error: result });
  }, []);

  const status = loanStatusQuery(filter);
  const fetchFiltered = useCallback(async () => {
    if (!status) return;
    setFiltered({ kind: "loading" });
    const result = await listLoans({ status, limit: FETCH_LIMIT });
    setFiltered(result.ok ? { kind: "loaded", items: result.data } : { kind: "error", error: result });
  }, [status]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);
  useEffect(() => {
    void fetchFiltered();
  }, [fetchFiltered]);

  const load = status ? filtered : all;
  const retry = status ? fetchFiltered : fetchAll;

  async function runSearch(text: string) {
    setPage(0);
    if (!text) {
      setSearch({ kind: "idle" });
      return;
    }
    setSearch({ kind: "searching", text });
    // Loan references match locally; names, phones and NINs go through the customer search.
    if (!canOpenCustomers || text.length < 2) {
      setSearch({ kind: "done", text, loans: [], borrowers: 0, error: null });
      return;
    }
    const found = await listCustomers({ query: text, limit: MAX_SEARCH_BORROWERS });
    if (!found.ok) {
      setSearch({ kind: "done", text, loans: [], borrowers: 0, error: found });
      return;
    }
    found.data.items.forEach((c) => rememberBorrowerName(c.id, c.full_name));
    const pages = await Promise.all(found.data.items.map((c) => listLoans({ borrowerId: c.id, limit: 50 })));
    const failed = pages.find((p) => !p.ok);
    const loans = pages.flatMap((p) => (p.ok ? p.data : []));
    setSearch({ kind: "done", text, loans, borrowers: found.data.items.length, error: failed && !failed.ok ? failed : null });
  }

  const rows = useMemo(() => {
    if (load.kind !== "loaded") return [];
    if (search.kind === "idle") return load.items.filter((l) => matchesLoanFilter(l, filter));
    const text = search.text;
    const byId = new Map<string, LoanView>();
    for (const l of load.items) if (matchesReference(l, text)) byId.set(l.id, l);
    if (search.kind === "done") for (const l of search.loans) byId.set(l.id, l);
    return [...byId.values()].filter((l) => matchesLoanFilter(l, filter)).sort((a, b) => (a.accepted_at < b.accepted_at ? 1 : -1));
  }, [load, search, filter]);

  const visible = pageSlice(rows, page, PAGE_SIZE);
  const names = useBorrowerNames(
    visible.map((l) => l.borrower_id),
    canOpenCustomers,
  );

  const counts = useMemo(() => {
    if (all.kind !== "loaded" || all.items.length >= FETCH_LIMIT) return undefined;
    const c: Partial<Record<LoanFilter, number>> = { all: all.items.length };
    for (const f of LOAN_FILTERS) if (f !== "all") c[f] = all.items.filter((l) => matchesLoanFilter(l, f)).length;
    return c;
  }, [all]);

  function choose(next: LoanFilter) {
    setFilter(next);
    setPage(0);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <h1 className="page-title">Loans</h1>
          <p className="page-lead text-sm">Every loan after the offer is accepted, newest first. Figures are the lending service&apos;s.</p>
        </div>
        <div className="flex w-full xl:w-auto xl:min-w-[26rem]">
          <SearchBox label="Find a loan" placeholder="Loan reference, borrower name, phone or NIN" onSearch={(v) => void runSearch(v)} />
        </div>
      </div>

      {all.kind === "loaded" ? (
        <MetricRow label="Loan book at a glance">
          <MetricCard index={0} icon="hourglass" tone="info" label="Awaiting payout" value={all.items.filter((l) => l.status === "awaiting_payout").length} onSelect={() => choose("awaiting_payout")} selected={filter === "awaiting_payout"} />
          <MetricCard index={1} icon="circle-x" tone="problem" label="Payout failed" value={all.items.filter((l) => l.status === "payout_failed").length} onSelect={() => choose("payout_failed")} selected={filter === "payout_failed"} />
          <MetricCard index={2} icon="circle-check" tone="good" label="Active" value={all.items.filter((l) => l.status === "active").length} onSelect={() => choose("active")} selected={filter === "active"} />
          <MetricCard index={3} icon="triangle-alert" tone="pending" label="Overdue" value={all.items.filter(isOverdue).length} onSelect={() => choose("overdue")} selected={filter === "overdue"} />
        </MetricRow>
      ) : null}

      <FilterPills label="Loan status" value={filter} onChange={choose} options={LOAN_FILTERS.map((f) => ({ value: f, label: LOAN_FILTER_LABELS[f] }))} counts={counts} />

      {search.kind !== "idle" ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-text-muted" role="status">
          <Icon name="search" size={16} />
          {search.kind === "searching"
            ? `Searching for “${search.text}”…`
            : `Results for “${search.text}”: matching loan references${search.borrowers ? ` and loans of ${search.borrowers} matching ${search.borrowers === 1 ? "borrower" : "borrowers"}` : ""}.`}
        </p>
      ) : null}
      {search.kind === "done" && search.error ? <ErrorState error={search.error} title="Couldn't search borrowers" onRetry={() => void runSearch(search.text)} /> : null}

      {load.kind === "loading" ? <LoadingState label="Loading loans…" /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void retry()} title="Couldn't load loans" /> : null}
      {load.kind === "loaded" && rows.length === 0 && search.kind !== "searching" ? (
        <EmptyState icon="wallet" title={search.kind === "idle" ? `${LOAN_FILTER_LABELS[filter]}: nothing here` : "No loan matches your search"}>
          {search.kind === "idle" ? EMPTY[filter] : "Try the full loan reference, or the borrower's name, phone number or the last 4 characters of their NIN."}
        </EmptyState>
      ) : null}

      {load.kind === "loaded" && rows.length > 0 ? (
        <div className="md:overflow-hidden md:rounded-[6px] md:border md:border-line md:bg-surface">
          <div className="md:overflow-x-auto">
            <table className="rtable w-full border-collapse text-sm">
              <caption className="sr-only">{LOAN_FILTER_LABELS[filter]}</caption>
              <thead>
                <tr>
                  <th scope="col" className="th">Loan | Product</th>
                  <th scope="col" className="th">Borrower</th>
                  <th scope="col" className="th text-right">Principal | Balance</th>
                  <th scope="col" className="th">Next due</th>
                  <th scope="col" className="th">Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((l) => (
                  <tr key={l.id} className="transition-colors md:hover:bg-surface-raised">
                    <td className="td" data-label="Loan">
                      <span className="text-right md:text-left">
                        <Link href={`/loans/${encodeURIComponent(l.id)}`} title={l.id} className="flex min-h-7 items-center justify-end font-mono font-bold text-text hover:underline md:justify-start">
                          {shortId(l.id)}
                          <span className="sr-only"> (open loan {l.id})</span>
                        </Link>
                        <span className="text-xs text-text-muted">{l.product_id}</span>
                      </span>
                    </td>
                    <td className="td" data-label="Borrower">
                      <BorrowerLink id={l.borrower_id} name={names[l.borrower_id]} canOpen={canOpenCustomers} />
                    </td>
                    <td className="td md:text-right" data-label="Principal | Balance">
                      <span>
                        <span className="block font-semibold tabular-nums" data-money>
                          {money(l.principal)}
                        </span>
                        <span className="text-xs text-text-muted" data-money>
                          {money(l.balance)} left
                        </span>
                      </span>
                    </td>
                    <td className="td" data-label="Next due">
                      {l.next_due_date ? (
                        <span className="text-right md:text-left">
                          <span className="block">{formatDay(l.next_due_date)}</span>
                          <span className="text-xs text-text-muted" data-money>
                            {money(l.next_due_amount)}
                          </span>
                        </span>
                      ) : (
                        <span className="text-text-muted">—</span>
                      )}
                    </td>
                    <td className="td" data-label="Status">
                      <LoanStatusChip status={l.status} daysOverdue={l.days_overdue} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePager page={page} size={PAGE_SIZE} total={rows.length} onPage={setPage} note={load.items.length >= FETCH_LIMIT && search.kind === "idle" ? `newest ${FETCH_LIMIT} loaded` : undefined} />
        </div>
      ) : null}
    </div>
  );
}
