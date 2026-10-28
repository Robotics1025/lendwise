import type { PublishedProduct } from "@lendwise/api-types";
import { formatUGX } from "@lendwise/ui";

import { formatAmountRange, formatPercent } from "./format";

/** "2.5% a month (30% a year) on a reducing balance" from decimal-string rates. */
export function rateText(monthly: string, annual: string, basis: "reducing" | "flat"): string {
  const on = basis === "reducing" ? "a reducing balance" : "a flat rate";
  return `${formatPercent(monthly)} a month (${formatPercent(annual)} a year) on ${on}`;
}

/** Human copy derived from a published product, so no range or rate is hard-coded in JSX. */
export function productCopy(product: PublishedProduct) {
  const basis = product.interest_basis === "reducing" ? "a reducing balance" : "a flat rate";
  return {
    range: formatAmountRange(product.min_amount, product.max_amount),
    maxAmount: formatUGX(product.max_amount),
    minAmount: formatUGX(product.min_amount),
    terms: `${product.min_term_months} to ${product.max_term_months} months`,
    rate: rateText(product.monthly_interest_rate, product.annual_interest_rate, product.interest_basis),
    monthlyRate: formatPercent(product.monthly_interest_rate),
    annualRate: formatPercent(product.annual_interest_rate),
    basis,
  };
}
