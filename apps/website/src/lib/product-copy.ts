import type { PublishedProduct } from "@lendwise/api-types";
import { formatUGX } from "@lendwise/ui";

import { formatAmountRange, formatPercent, formatTerm, formatTermRange } from "./format";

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
    terms: formatTermRange(product.allowed_terms, product.term_unit),
    /** "From 7 days" for day products, "From 1 month" for month products. */
    shortest: product.allowed_terms.length > 0 ? `From ${formatTerm(product.allowed_terms[0]!, product.term_unit)}` : "",
    repayment: product.repayment_style === "single" ? "repaid in one payment" : "repaid in monthly instalments",
    rate: rateText(product.monthly_interest_rate, product.annual_interest_rate, product.interest_basis),
    monthlyRate: formatPercent(product.monthly_interest_rate),
    annualRate: formatPercent(product.annual_interest_rate),
    basis,
  };
}

/**
 * The span of terms across every published product, e.g. "7 days to 12 months", built only from
 * each product's `allowed_terms` and `term_unit`. Day terms sort before month terms.
 */
export function termSpan(products: readonly PublishedProduct[]): string {
  const all = products.flatMap((p) => p.allowed_terms.map((t) => ({ term: t, unit: p.term_unit })));
  if (all.length === 0) return "";
  const rank = (x: { term: number; unit: "day" | "month" }) => (x.unit === "day" ? 0 : 1e6) + x.term;
  all.sort((a, b) => rank(a) - rank(b));
  const first = all[0]!;
  const last = all[all.length - 1]!;
  if (rank(first) === rank(last)) return formatTerm(first.term, first.unit);
  if (first.unit === last.unit) return formatTermRange([first.term, last.term], first.unit);
  return `${formatTerm(first.term, first.unit)} to ${formatTerm(last.term, last.unit)}`;
}
