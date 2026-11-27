import type { CollectionItem } from "@lendwise/api-types";

import type { ApiResult } from "./client-api";
import { downloadCsv, toCsv } from "./csv";
import { getFollowUpSummaries, listCollections, type FollowUpSummary } from "./servicing-api";

/** At most this many late loans in one download (four pages of the collections list). */
const MAX_ROWS = 800;

/**
 * Every late loan, most days late first, with who is chasing it, the last contact and any promise
 * to pay (ADR 0031), as a CSV for managers and reporting. Returns an error message or null.
 */
export async function downloadLateLoans(today = new Date()): Promise<string | null> {
  const items: CollectionItem[] = [];
  let offset: number | null = 0;
  while (offset !== null && items.length < MAX_ROWS) {
    const page: ApiResult<{ items: CollectionItem[]; next_offset: number | null }> = await listCollections(offset, 200);
    if (!page.ok) return page.message;
    items.push(...page.data.items);
    offset = page.data.next_offset;
  }
  const follow = new Map<string, FollowUpSummary>();
  for (let i = 0; i < items.length; i += 200) {
    const r = await getFollowUpSummaries(items.slice(i, i + 200).map((l) => l.loan_id));
    if (r.ok) r.data.forEach((f) => follow.set(f.loan_id, f));
  }
  const csv = toCsv(
    [
      "Loan ID",
      "Customer ID",
      "Currency",
      "Days late",
      "How late",
      "Amount late",
      "Left to pay",
      "Next due",
      "Followed up by",
      "Last contact",
      "Last contact by",
      "Last result",
      "Promised",
      "Promised by",
      "Promise",
    ],
    items.map((l) => {
      const f = follow.get(l.loan_id);
      return [
        l.loan_id,
        l.borrower_id,
        l.currency,
        String(l.days_overdue),
        l.bucket,
        l.amount_overdue,
        l.balance,
        l.next_due_date ?? "",
        f?.assignee?.staff_name ?? f?.assignee?.staff_id ?? "",
        f?.last_at?.slice(0, 10) ?? "",
        f?.last_channel ?? "",
        f?.last_outcome ?? "",
        f?.promise?.amount ?? "",
        f?.promise?.by ?? "",
        f?.promise?.state ?? "",
      ];
    }),
  );
  downloadCsv(`lendwise-late-loans-${today.toISOString().slice(0, 10)}.csv`, csv);
  return null;
}
