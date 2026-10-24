import type { PublishedProduct } from "@zenka/api-types";
import { formatUGX } from "@zenka/ui";

import { formatAmountRange, formatPercent } from "./format";

/** Human copy derived from a published product, so no range or rate is hard-coded in JSX. */
export function productCopy(product: PublishedProduct) {
  const basis = product.interest_basis === "reducing" ? "a reducing balance" : "a flat rate";
  return {
    range: formatAmountRange(product.min_amount, product.max_amount),
    maxAmount: formatUGX(product.max_amount),
    minAmount: formatUGX(product.min_amount),
    terms: `${product.min_term_months} to ${product.max_term_months} months`,
    rate: `${formatPercent(product.monthly_interest_rate)} a month (${formatPercent(product.annual_interest_rate)} a year) on ${basis}`,
    monthlyRate: formatPercent(product.monthly_interest_rate),
    annualRate: formatPercent(product.annual_interest_rate),
    basis,
  };
}
