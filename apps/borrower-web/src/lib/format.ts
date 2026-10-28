import type { TermUnit } from "@lendwise/api-types";

/** Display helpers for timestamps. Times are shown in East Africa Time (Africa/Kampala). */
const dateTimeFormatter = new Intl.DateTimeFormat("en-UG", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Kampala",
});

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${dateTimeFormatter.format(date)} EAT`;
}

/** "14 days", "1 month", "6 months". */
export function formatTerm(term: number, unit: TermUnit): string {
  const word = unit === "day" ? "day" : "month";
  return `${term} ${term === 1 ? word : `${word}s`}`;
}

/** "7–30 days" or "1–12 months" from a product's ascending `allowed_terms`; "14 days" for a single term. */
export function formatTermRange(terms: readonly number[], unit: TermUnit): string {
  if (terms.length === 0) return "";
  const first = terms[0]!;
  const last = terms[terms.length - 1]!;
  if (first === last) return formatTerm(first, unit);
  return `${first}–${formatTerm(last, unit)}`;
}
