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
