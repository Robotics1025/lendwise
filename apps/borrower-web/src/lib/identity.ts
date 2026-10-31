/**
 * Client-side checks for identity verification (docs/api/mvp-contract.md, "Identity verification";
 * ADR 0006). The backend enforces the same rules; these give faster, clearer feedback.
 */
import type { IdentityStatus } from "./api-types";

export const NIN_PATTERN = /^C[MF][A-Z0-9]{12}$/;
export const CARD_NUMBER_PATTERN = /^[0-9]{9}$/;
export const MIN_AGE = 18;
export const MAX_AGE = 75;

/** What the borrower typed, reduced to the NIN's 14 characters: no spaces or dashes, upper case. */
export function normaliseNin(raw: string): string {
  return raw
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 14);
}

/** "CM9001234567AB" → "CM90 0123 4567 AB", for reading it back against the card. */
export function groupNin(nin: string): string {
  return normaliseNin(nin).replace(/(.{4})(?=.)/g, "$1 ");
}

export function ninError(raw: string): string | null {
  const nin = normaliseNin(raw);
  if (!nin) return "Enter your NIN.";
  if (nin.length !== 14) return "Your NIN has 14 letters and numbers. Check it against your ID card.";
  if (!NIN_PATTERN.test(nin)) return "Your NIN starts with CM or CF, like CM90 0123 4567 AB.";
  return null;
}

export function normaliseCardNumber(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 9);
}

export function cardNumberError(raw: string): string | null {
  const card = normaliseCardNumber(raw);
  if (!card) return "Enter your ID card number.";
  if (!CARD_NUMBER_PATTERN.test(card)) return "The card number has 9 digits.";
  return null;
}

export interface DateParts {
  day: string;
  month: string;
  year: string;
}

/** Today's date in Kampala as YYYY-MM-DD (ages are counted in East Africa Time). */
export function kampalaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function ageOn(dob: { y: number; m: number; d: number }, today: string): number {
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  return ty - dob.y - (tm < dob.m || (tm === dob.m && td < dob.d) ? 1 : 0);
}

export type DateOfBirthResult =
  | { ok: true; iso: string }
  | { ok: false; error: string; field: keyof DateParts };

/** Validates day/month/year boxes and returns the ISO date, or the first problem and its box. */
export function parseDateOfBirth(parts: DateParts, now: Date = new Date()): DateOfBirthResult {
  const day = parts.day.trim();
  const month = parts.month.trim();
  const year = parts.year.trim();
  if (!day && !month && !year) return { ok: false, error: "Enter your date of birth.", field: "day" };
  if (!/^\d{1,2}$/.test(day) || Number(day) < 1 || Number(day) > 31) {
    return { ok: false, error: "Enter a day from 1 to 31.", field: "day" };
  }
  if (!/^\d{1,2}$/.test(month) || Number(month) < 1 || Number(month) > 12) {
    return { ok: false, error: "Enter a month from 1 to 12.", field: "month" };
  }
  if (!/^\d{4}$/.test(year)) return { ok: false, error: "Enter the year with 4 digits, like 1994.", field: "year" };
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return { ok: false, error: "That date doesn't exist. Check the day and month.", field: "day" };
  }
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const today = kampalaToday(now);
  if (iso > today) return { ok: false, error: "Your date of birth can't be in the future.", field: "year" };
  const age = ageOn({ y, m, d }, today);
  if (age < MIN_AGE) return { ok: false, error: `You must be at least ${MIN_AGE} to borrow.`, field: "year" };
  if (age > MAX_AGE) return { ok: false, error: `We can lend to people aged ${MIN_AGE} to ${MAX_AGE}.`, field: "year" };
  return { ok: true, iso };
}

/** "1994-03-12" → "12 March 1994". */
export function formatDateOfBirth(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    date,
  );
}

/** Applying needs identity at least submitted (contract: POST /v1/loan-applications). */
export function canApply(status: IdentityStatus | null | undefined): boolean {
  return status === "pending" || status === "verified";
}

/** Details and photos can be changed only in these states (else 409 identity_locked). */
export function isEditable(status: IdentityStatus): boolean {
  return status === "not_started" || status === "in_progress" || status === "rejected";
}

export const DOCUMENT_LABEL = {
  id_front: "Front of your ID",
  id_back: "Back of your ID",
  selfie: "Selfie",
  profile_photo: "Profile picture",
  income_proof: "Income document",
} as const;

/** Borrower wording for the names in `422 identity_incomplete.missing`. */
export function describeMissing(missing: string[]): string {
  const words: Record<string, string> = {
    details: "your ID details",
    nin: "your NIN",
    card_number: "your card number",
    date_of_birth: "your date of birth",
    id_front: "a photo of the front of your ID",
    id_back: "a photo of the back of your ID",
    selfie: "a selfie",
    onboarding: "your onboarding details",
  };
  const items = missing.map((m) => words[m] ?? m.replace(/_/g, " "));
  if (items.length === 0) return "";
  if (items.length === 1) return items[0]!;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
