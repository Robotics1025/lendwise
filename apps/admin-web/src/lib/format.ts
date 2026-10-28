/** Display-only formatting. Money is formatted by @lendwise/ui; the browser never does arithmetic on it. */
import type { TermUnit } from "@lendwise/api-types";
import { formatDate, formatUGX } from "@lendwise/ui";

const dateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Kampala",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "25 Oct 2026, 14:05 EAT". Falls back to the raw string for anything unparseable. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${dateTime.format(d)} EAT`;
}

/** "25 Oct 2026" (EAT). */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return formatDate(iso);
  } catch {
    return iso;
  }
}

/** UGX via @lendwise/ui; a malformed amount is shown as received rather than crashing the page. */
export function money(amount: string | null | undefined): string {
  if (amount == null) return "—";
  try {
    return formatUGX(amount);
  } catch {
    return `UGX ${amount}`;
  }
}

/** "14 days", "1 month", "6 months" (ADR 0007: every term carries its unit). */
export function formatTerm(term: number, unit: TermUnit): string {
  const word = unit === "day" ? "day" : "month";
  return `${term} ${term === 1 ? word : `${word}s`}`;
}

/** "7–30 days" / "1–12 months" from ascending allowed terms; one term reads "14 days". */
export function formatTermRange(terms: readonly number[], unit: TermUnit): string {
  if (terms.length === 0) return "—";
  const first = terms[0]!;
  const last = terms[terms.length - 1]!;
  return first === last ? formatTerm(first, unit) : `${first}–${formatTerm(last, unit)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "1994-03-12" → "12 Mar 1994", with no time-zone shift. */
export function formatIsoDate(date: string | null | undefined): string {
  if (!date) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** "5h" / "3d" since an instant, for "waiting" hints. */
export function waitingLabel(fromIso: string | null, now: Date): string {
  if (!fromIso) return "—";
  const hours = Math.floor((now.getTime() - new Date(fromIso).getTime()) / 3_600_000);
  if (Number.isNaN(hours) || hours < 1) return "under 1h";
  if (hours < 48) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export function humanise(snake: string): string {
  const words = snake.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
