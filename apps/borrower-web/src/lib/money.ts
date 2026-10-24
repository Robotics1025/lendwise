/**
 * Money helpers for UGX. Amounts are handled as decimal STRINGS / BigInt, never as
 * JavaScript floats, so nothing sent to the API can pick up binary rounding error.
 */

export const CURRENCY = "UGX" as const;

const currencyFormatter = new Intl.NumberFormat("en-UG", {
  style: "currency",
  currency: CURRENCY,
  maximumFractionDigits: 0,
});

const groupingFormatter = new Intl.NumberFormat("en-UG", {
  maximumFractionDigits: 0,
});

const DECIMAL_STRING = /^(\d{1,18})(?:\.(\d{1,4}))?$/;

/**
 * Converts an API decimal string (for example "500000" or "500000.00") to a whole
 * number of shillings as BigInt. UGX has no minor unit in practice, so any fraction is
 * rounded half-up for display. Returns null for anything that is not a decimal string.
 */
export function decimalStringToBigInt(value: string): bigint | null {
  const match = DECIMAL_STRING.exec(value.trim());
  if (!match) return null;
  const whole = BigInt(match[1]);
  const fraction = match[2] ?? "";
  return fraction !== "" && Number(fraction[0]) >= 5 ? whole + BigInt(1) : whole;
}

/** Formats a UGX amount (BigInt or API decimal string) for display, e.g. "USh 500,000". */
export function formatUGX(amount: bigint | string): string {
  const value = typeof amount === "bigint" ? amount : decimalStringToBigInt(amount);
  if (value === null) return `${CURRENCY} ${String(amount)}`;
  return currencyFormatter.format(value);
}

/** Thousands-grouped digits for the amount input, e.g. "1234567" -> "1,234,567". */
export function groupDigits(digits: string): string {
  if (digits === "") return "";
  return groupingFormatter.format(BigInt(digits));
}

/**
 * Parses what the borrower typed into the amount field into a canonical plain integer
 * string (no separators, no leading zeros), or returns null if it is not a whole,
 * non-negative number of shillings. Commas, spaces and underscores are accepted as
 * grouping separators; decimals, signs and letters are rejected.
 */
export function parseAmountInput(raw: string): string | null {
  const stripped = raw.replace(/[\s,_  ]/g, "");
  if (stripped === "" || !/^\d+$/.test(stripped)) return null;
  if (stripped.length > 18) return null;
  return BigInt(stripped).toString();
}

/**
 * Keeps only digits from raw input and returns them re-grouped, for live formatting
 * while typing. Leading zeros are dropped.
 */
export function formatAmountInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 18);
  return groupDigits(digits);
}
