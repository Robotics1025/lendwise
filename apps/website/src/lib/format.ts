import type { TermUnit } from "@lendwise/api-types";
import { formatUGX } from "@lendwise/ui";

/** "5000000" → "5,000,000" (whole shillings, no currency). */
export function groupDigits(amount: string): string {
  return formatUGX(amount).replace(/^(-?)UGX /, "$1");
}

/** "100000", "5000000" → "UGX 100,000 – 5,000,000". */
export function formatAmountRange(min: string, max: string): string {
  return `${formatUGX(min)} – ${groupDigits(max)}`;
}

/** Decimal-string rate → "2.5%". String handling only: rates never become floats. */
export function formatPercent(rate: string): string {
  const match = /^(\d+)(?:\.(\d*))?$/.exec(rate.trim());
  if (!match) throw new RangeError(`formatPercent: not a decimal rate: ${JSON.stringify(rate)}`);
  const whole = match[1].replace(/^0+(?=\d)/, "");
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""}%`;
}

/** "14 days", "1 month", "6 months": every term carries its unit (ADR 0007). */
export function formatTerm(term: number, unit: TermUnit): string {
  const word = unit === "day" ? "day" : "month";
  return `${term} ${term === 1 ? word : `${word}s`}`;
}

/** "1 to 12 months" / "7 to 30 days" from a product's ascending `allowed_terms`; one term reads "14 days". */
export function formatTermRange(terms: readonly number[], unit: TermUnit): string {
  if (terms.length === 0) return "";
  const first = terms[0]!;
  const last = terms[terms.length - 1]!;
  return first === last ? formatTerm(first, unit) : `${first} to ${formatTerm(last, unit)}`;
}
