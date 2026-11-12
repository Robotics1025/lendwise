"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { ApiFailure } from "@/lib/client-api";
import { formatDay, money } from "@/lib/format";
import { BUCKETS, BUCKET_LABELS, canReadCustomers, daysLabel, shortId, type CollectionItem, type OverdueBucket } from "@/lib/servicing";
import { listCollections } from "@/lib/servicing-api";

import { BorrowerLink, useBorrowerNames } from "../BorrowerName";
import { Icon } from "../Icon";
import { ListFooter } from "../ListParts";
import { MetricCard, MetricRow } from "../MetricCard";
import { BucketChip } from "../ServicingChips";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";

const PAGE = 50;
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: CollectionItem[]; next: number | null };

const BUCKET_TONE = { "1-7": "info", "8-30": "pending", "31+": "problem" } as const;

/**
 * Collections (staff): active loans with money overdue, most days overdue first (the API's order).
 * Buckets filter the loaded rows. There is no endpoint to send a reminder by hand: due and overdue
 * reminders go out from the scheduled notifications job (ADR 0012).
 */
export function CollectionList() {
  const me = useMe();
  const canOpenCustomers = canReadCustomers(me.roles);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [bucket, setBucket] = useState<OverdueBucket | null>(null);

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listCollections(0, PAGE);
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_offset } : { kind: "error", error: result });
  }, []);

  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || load.next === null) return;
    setMore({ busy: true, error: null });
    const result = await listCollections(load.next, PAGE);
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_offset });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  const rows = useMemo(() => (load.kind === "loaded" ? load.items.filter((c) => !bucket || c.bucket === bucket) : []), [load, bucket]);
  const names = useBorrowerNames(
    rows.slice(0, 25).map((c) => c.borrower_id),
    canOpenCustomers,
  );
  const inBucket = (b: OverdueBucket) => (load.kind === "loaded" ? load.items.filter((c) => c.bucket === b).length : 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Collections</h1>
        <p className="page-lead text-sm">Active loans with money overdue, most days overdue first. No late charges are applied.</p>
      </div>

      {load.kind === "loaded" && load.items.length > 0 ? (
        <MetricRow label="Overdue buckets">
          <MetricCard index={0} icon="triangle-alert" tone="pending" label="Overdue loans" value={load.items.length} hint={load.next !== null ? "Loaded so far" : "All overdue loans"} onSelect={() => setBucket(null)} selected={bucket === null} />
          {BUCKETS.map((b, i) => (
            <MetricCard
              key={b}
              index={i + 1}
              icon="clock"
              tone={BUCKET_TONE[b]}
              label={`${BUCKET_LABELS[b]} overdue`}
              value={inBucket(b)}
              hint={bucket === b ? "Showing only these" : "Show only these"}
              onSelect={() => setBucket(bucket === b ? null : b)}
              selected={bucket === b}
            />
          ))}
        </MetricRow>
      ) : null}

      <p className="notice-info flex gap-2" data-testid="reminder-note">
        <Icon name="bell" size={18} className="mt-0.5 shrink-0 text-info" />
        <span>Reminders go out automatically before and after each due date. The console can&apos;t send one by hand yet; call or message the borrower on the number shown.</span>
      </p>

      {load.kind === "loading" ? <LoadingState label="Loading overdue loans…" /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load collections" /> : null}
      {load.kind === "loaded" && rows.length === 0 ? (
        <EmptyState icon="calendar-check" title={bucket ? `Nothing ${BUCKET_LABELS[bucket]} overdue` : "No loan is overdue"}>
          {bucket ? "Choose another bucket, or load more." : "Every active loan is up to date."}
        </EmptyState>
      ) : null}

      {load.kind === "loaded" && rows.length > 0 ? (
        <div className="md:overflow-hidden md:rounded-[6px] md:border md:border-line md:bg-surface">
          <div className="md:overflow-x-auto">
            <table className="rtable w-full border-collapse text-sm">
              <caption className="sr-only">Overdue loans{bucket ? `, ${BUCKET_LABELS[bucket]}` : ""}</caption>
              <thead>
                <tr>
                  <th scope="col" className="th">Days overdue</th>
                  <th scope="col" className="th">Borrower | Contact</th>
                  <th scope="col" className="th">Loan</th>
                  <th scope="col" className="th text-right">Overdue | Balance</th>
                  <th scope="col" className="th">Next due</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.loan_id} className="transition-colors md:hover:bg-surface-raised" data-testid={`collection-${c.loan_id}`}>
                    <td className="td" data-label="Days overdue">
                      <span className="flex flex-col items-end gap-1 md:items-start">
                        <span className="text-base font-bold tabular-nums">{daysLabel(c.days_overdue)}</span>
                        <BucketChip bucket={c.bucket} />
                      </span>
                    </td>
                    <td className="td" data-label="Borrower">
                      <span className="flex flex-col items-end gap-0.5 md:items-start">
                        <BorrowerLink id={c.borrower_id} name={names[c.borrower_id]} canOpen={canOpenCustomers} />
                        <span className="inline-flex items-center gap-1 font-mono text-xs">
                          <Icon name="phone" size={14} className="text-text-muted" />
                          <span className="sr-only">Mobile money number </span>
                          {c.pay_to || "—"}
                        </span>
                      </span>
                    </td>
                    <td className="td" data-label="Loan">
                      <Link href={`/loans/${encodeURIComponent(c.loan_id)}`} title={c.loan_id} className="inline-flex min-h-7 items-center gap-1 font-mono font-bold text-text hover:underline">
                        {shortId(c.loan_id)}
                        <span className="sr-only"> (open loan {c.loan_id})</span>
                        <Icon name="chevron-right" size={16} className="text-text-muted" />
                      </Link>
                    </td>
                    <td className="td md:text-right" data-label="Overdue | Balance">
                      <span>
                        <span className="block font-semibold tabular-nums text-danger" data-money>
                          {money(c.amount_overdue)}
                        </span>
                        <span className="text-xs text-text-muted" data-money>
                          {money(c.balance)} balance
                        </span>
                      </span>
                    </td>
                    <td className="td" data-label="Next due">
                      {c.next_due_date ? (
                        <span className="text-right md:text-left">
                          <span className="block">{formatDay(c.next_due_date)}</span>
                          <span className="text-xs text-text-muted" data-money>
                            {money(c.next_due_amount)}
                          </span>
                        </span>
                      ) : (
                        <span className="text-text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ListFooter shown={rows.length} loaded={load.items.length} hasMore={load.next !== null} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
        </div>
      ) : null}
    </div>
  );
}
