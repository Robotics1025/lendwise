import { MoneyText, formatDate, formatUGX } from "@lendwise/ui";

import type { Quote } from "@/lib/api-types";

/**
 * The server's quote, shown as it came back: nothing here is calculated in the browser. "Total you
 * repay" is the largest number, as the research on cost disclosure recommends.
 */
export function QuoteSummary({ quote, stale = false }: { quote: Quote; stale?: boolean }) {
  const instalments = quote.instalments;
  const allEqual = instalments.every((i) => i.amount === instalments[0]?.amount);
  const first = instalments[0];
  // A `single` product (ADR 0007) is repaid in one payment: show that payment, not a schedule.
  const single = instalments.length === 1 && first !== undefined;
  return (
    <div
      data-testid="quote-summary"
      aria-busy={stale}
      className={`rounded-card border border-line bg-surface transition-opacity motion-reduce:transition-none ${stale ? "opacity-60" : ""}`}
    >
      <div className="on-dark rounded-t-card bg-brand-navy px-4 py-4 text-white sm:px-5">
        <p className="text-sm text-text-on-dark-muted">Total you repay</p>
        <p className="mt-0.5 text-3xl font-bold tracking-tight sm:text-4xl" data-testid="quote-total">
          <MoneyText amount={quote.total_repayable} />
        </p>
        {single ? (
          <p className="mt-1 text-sm text-text-on-dark-muted" data-testid="quote-single">
            One payment of <MoneyText amount={first.amount} /> on {formatDate(first.due_date)}
          </p>
        ) : (
          <p className="mt-1 text-sm text-text-on-dark-muted">
            {instalments.length} monthly payments
            {first ? <>, first due {formatDate(quote.first_due_date)}</> : null}
          </p>
        )}
      </div>
      <dl className="divide-y divide-line px-4 text-sm sm:px-5">
        <Row label="Amount you receive">
          <MoneyText amount={quote.amount_received} />
        </Row>
        {quote.fees.map((fee) => (
          <Row key={fee.name} label={fee.name} muted>
            <MoneyText amount={fee.amount} />
          </Row>
        ))}
        <Row label="Total interest" muted>
          <MoneyText amount={quote.total_interest} />
        </Row>
        {first && !single ? (
          <Row label={allEqual ? "Monthly instalment" : "First instalment"}>
            <MoneyText amount={first.amount} />
          </Row>
        ) : null}
        <Row label={single ? "Payment due" : "First payment due"} muted>
          {formatDate(quote.first_due_date)}
        </Row>
        <Row label="Interest rate" muted>
          {quote.monthly_interest_rate}% a month ({quote.interest_basis === "reducing" ? "on the reducing balance" : "flat"})
        </Row>
      </dl>
      {single ? null : (
      <details className="group border-t border-line">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-brand-green-text sm:px-5">
          See the full repayment schedule
          <span aria-hidden="true" className="transition-transform group-open:rotate-180 motion-reduce:transition-none">
            ▾
          </span>
        </summary>
        <div className="overflow-x-auto px-4 pb-4 sm:px-5">
          <table className="w-full text-left text-sm tabular-nums">
            <caption className="sr-only">Repayment schedule</caption>
            <thead className="text-text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-2 font-medium">#</th>
                <th scope="col" className="py-2 pr-2 font-medium">Due</th>
                <th scope="col" className="py-2 text-right font-medium">Payment</th>
              </tr>
            </thead>
            <tbody>
              {instalments.map((i) => (
                <tr key={i.number} className="border-b border-line last:border-0">
                  <td className="py-2 pr-2">{i.number}</td>
                  <td className="py-2 pr-2 whitespace-nowrap">{formatDate(i.due_date)}</td>
                  <td className="py-2 text-right">
                    <MoneyText amount={i.amount} />
                    <span className="block text-xs text-text-muted">
                      {formatUGX(i.principal)} + {formatUGX(i.interest)} interest
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      )}
    </div>
  );
}

function Row({ label, muted, children }: { label: string; muted?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <dt className={muted ? "text-text-muted" : "font-medium"}>{label}</dt>
      <dd className="text-right font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** One sentence for the live region, so screen readers hear the new price once. */
export function quoteAnnouncement(quote: Quote): string {
  const first = quote.instalments[0];
  if (first && quote.instalments.length === 1) {
    return `Total you repay ${formatUGX(quote.total_repayable)}, in one payment on ${formatDate(first.due_date)}. You receive ${formatUGX(quote.amount_received)}.`;
  }
  return `Total you repay ${formatUGX(quote.total_repayable)}${first ? `, ${quote.instalments.length} payments of about ${formatUGX(first.amount)}` : ""}. You receive ${formatUGX(quote.amount_received)}.`;
}
