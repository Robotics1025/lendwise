import type { PublishedProduct, Quote } from "@zenka/api-types";

import { EXAMPLE } from "@/content/pricing";

/** YYYY-MM-DD, n calendar months after `from` (UTC date parts; day clamps like the backend). */
export function addMonths(from: Date, months: number): string {
  const y = from.getUTCFullYear();
  const m = from.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(from.getUTCDate(), lastDay))).toISOString().slice(0, 10);
}

/** The placeholder representative example as a contract-shaped Quote (dates from `now`). */
export function exampleQuote(product: PublishedProduct, now: Date = new Date()): Quote {
  const instalments = EXAMPLE.instalments.map((row, i) => ({
    number: i + 1,
    due_date: addMonths(now, i + 1),
    ...row,
  }));
  return {
    product_id: product.product_id,
    product_version: product.version,
    currency: "UGX",
    principal: EXAMPLE.amount,
    amount_received: EXAMPLE.amount,
    fees: [],
    total_interest: EXAMPLE.totalInterest,
    total_repayable: EXAMPLE.totalRepayable,
    total_cost_of_credit: EXAMPLE.totalInterest,
    monthly_interest_rate: "2.5000",
    annual_interest_rate: "30.0000",
    interest_basis: "reducing",
    first_due_date: instalments[0].due_date,
    instalments,
    quoted_at: now.toISOString(),
  };
}
