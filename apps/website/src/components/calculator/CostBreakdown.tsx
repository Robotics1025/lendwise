import type { Quote } from "@zenka/api-types";
import { formatDate, formatUGX } from "@zenka/ui";

import { LEGAL } from "@/content/legal";
import { summariseInstalments } from "@/lib/instalments";
import { rateText } from "@/lib/product-copy";

import { ScheduleTable } from "./ScheduleTable";

/**
 * Outputs in the order fixed by spec §6 item 4: total you repay (largest), amount received,
 * instalment × count, each fee, total interest, rate per month and per year with basis, first
 * due date; then the expandable schedule.
 */
export function CostBreakdown({ quote, updating = false }: { quote: Quote; updating?: boolean }) {
  const rows: { label: string; value: string; testId?: string }[] = [
    { label: "You receive on mobile money", value: formatUGX(quote.amount_received), testId: "amount-received" },
    { label: "Monthly payments", value: summariseInstalments(quote.instalments), testId: "instalments" },
    ...(quote.fees.length > 0
      ? quote.fees.map((fee) => ({ label: fee.name, value: formatUGX(fee.amount) }))
      : [{ label: "Fees", value: "UGX 0, no fees" }]),
    { label: "Total interest", value: formatUGX(quote.total_interest) },
    { label: "Total cost of credit", value: formatUGX(quote.total_cost_of_credit) },
    {
      label: "Interest rate",
      value: rateText(quote.monthly_interest_rate, quote.annual_interest_rate, quote.interest_basis),
      testId: "rate",
    },
    { label: "First payment due", value: formatDate(quote.first_due_date) },
  ];

  return (
    <div aria-busy={updating} className="flex flex-col">
      <p className="text-text-on-dark-muted">Total you repay</p>
      <p className="money mt-1 text-[2.5rem] leading-none font-bold tracking-tight text-white sm:text-[3.25rem]">
        <span key={quote.total_repayable} data-testid="total-repayable" className="tween inline-block">
          {formatUGX(quote.total_repayable)}
        </span>
      </p>
      <p className="mt-2 text-sm text-text-on-dark-muted">
        for {formatUGX(quote.principal)} over {quote.instalments.length}{" "}
        {quote.instalments.length === 1 ? "month" : "months"}
      </p>

      <dl className="mt-6 divide-y divide-white/10 border-y border-white/10">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-3">
            <dt className="text-text-on-dark-muted">{row.label}</dt>
            <dd data-testid={row.testId} className="money text-right font-semibold text-white">
              <span key={row.value} className="tween inline-block">
                {row.value}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <details className="calc-schedule group mt-4">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-brand-mint">
          See every payment
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="transition-transform group-open:rotate-180 motion-reduce:transition-none">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <div className="mt-2">
          <ScheduleTable instalments={quote.instalments} />
        </div>
      </details>

      <p className="mt-4 text-sm text-text-on-dark-muted">
        Rates as of {LEGAL.ratesAsOf}. Figures come from our loan system. Your offer is confirmed only after we assess
        your application.
      </p>
    </div>
  );
}
