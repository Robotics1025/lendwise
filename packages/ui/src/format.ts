// Shared money/date formatters. Amounts arrive from the API as decimal strings and are never
// converted to floating-point numbers: Intl formats the string exactly (ES2023 string input).

const TIME_ZONE = "Africa/Kampala";
const DAY_MS = 86_400_000;

const AMOUNT_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;

const ugxGrouping = new Intl.NumberFormat("en-UG", {
  useGrouping: true,
  maximumFractionDigits: 0,
});

// en-US parts give a stable three-letter month ("Sep"; en-GB now says "Sept").
const dateParts = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const calendarDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "1089300" → "UGX 1,089,300". Accepts a whole-number decimal string ("500000.00" is fine). */
export function formatUGX(amount: string): string {
  const match = AMOUNT_PATTERN.exec(amount.trim());
  if (!match) throw new RangeError(`formatUGX: not a decimal amount: ${JSON.stringify(amount)}`);
  const [, sign, whole, fraction = ""] = match;
  if (/[1-9]/.test(fraction)) {
    // UGX has no minor unit; the backend sends whole shillings. Never round silently.
    throw new RangeError(`formatUGX: UGX amounts must be whole, got ${amount}`);
  }
  const digits = whole.replace(/^0+(?=\d)/, "");
  const negative = sign === "-" && digits !== "0";
  return `${negative ? "-" : ""}UGX ${ugxGrouping.format(digits as Intl.StringNumericLiteral)}`;
}

function toDate(iso: string): Date {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new RangeError(`not an ISO date: ${JSON.stringify(iso)}`);
  return date;
}

/** "2026-10-25T21:30:00Z" → "26 Oct 2026" (East Africa Time). */
export function formatDate(iso: string): string {
  const parts = dateParts.formatToParts(toDate(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  return `${part("day")} ${part("month")} ${part("year")}`;
}

/** Days since 1970-01-01 of the EAT calendar date containing this instant. */
function kampalaDayNumber(date: Date): number {
  const [y, m, d] = calendarDay.format(date).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** Calendar-day distance in EAT: "in 5 days" | "today" | "3 days ago". */
export function formatRelativeDays(iso: string, now: Date): string {
  const days = kampalaDayNumber(toDate(iso)) - kampalaDayNumber(now);
  if (days === 0) return "today";
  const count = Math.abs(days);
  const unit = count === 1 ? "day" : "days";
  return days > 0 ? `in ${count} ${unit}` : `${count} ${unit} ago`;
}

/**
 * Normalises a typed amount to a digit string: strips spaces and thousands commas and
 * leading zeros. Returns null for empty input or anything that is not whole digits
 * ("1e6", "12.5", "-5"). Range checks belong to the backend (422).
 */
export function parseAmountInput(raw: string): string | null {
  const cleaned = raw.replace(/[\s,]/g, "");
  if (!/^\d+$/.test(cleaned)) return null;
  return cleaned.replace(/^0+(?=\d)/, "");
}
