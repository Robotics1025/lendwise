import type { IdentityDocumentKind, IdentityStatus } from "@lendwise/api-types";

/**
 * Identity review reason codes (docs/api/mvp-contract.md, "Identity verification"; draft config
 * `backend/config/identity_reason_codes.json`). There is no endpoint for them, so the console
 * mirrors the contract list. The wording is a draft that compliance must approve.
 */
export const VERIFY_CODE = "ID_OK";
export const REJECT_CODES: { code: string; label: string; hint: string }[] = [
  { code: "ID_UNREADABLE", label: "ID photos unreadable", hint: "Blurred, cropped, too dark, or glare over the details." },
  { code: "ID_DETAILS_MISMATCH", label: "ID details don't match", hint: "NIN, card number or date of birth differs from the card." },
  { code: "NAME_MISMATCH", label: "Name doesn't match", hint: "The account name is not the name printed on the ID." },
  { code: "SELFIE_MISMATCH", label: "Selfie doesn't match", hint: "The selfie is not the person on the ID photo." },
  { code: "ID_EXPIRED_OR_INVALID", label: "ID expired or not valid", hint: "Damaged, altered, expired, or not a Ugandan National ID." },
];

export function reasonLabel(code: string | null): string {
  if (!code) return "—";
  if (code === VERIFY_CODE) return "Identity confirmed";
  return REJECT_CODES.find((c) => c.code === code)?.label ?? code;
}

export const DOCUMENT_LABELS: Record<IdentityDocumentKind, string> = {
  id_front: "ID front",
  id_back: "ID back",
  selfie: "Selfie",
  profile_photo: "Profile picture",
  income_proof: "Income document",
};

export const IDENTITY_STATUS_LABELS: Record<IdentityStatus, string> = {
  not_started: "ID not started",
  in_progress: "ID in progress",
  pending: "ID check pending",
  verified: "ID verified",
  rejected: "ID rejected",
};

const kampalaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" });

/** Whole years between an ISO date of birth and today in Kampala; null when unparseable. */
export function ageOn(dateOfBirth: string | null, now: Date): number | null {
  const m = dateOfBirth ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth) : null;
  if (!m) return null;
  const [ty, tm, td] = kampalaToday.format(now).split("-").map(Number);
  const [by, bm, bd] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

export const CHECKLIST = [
  { id: "name", label: "Name on the ID matches the account name", rejectCode: "NAME_MISMATCH" },
  { id: "numbers", label: "NIN and card number match the ID", rejectCode: "ID_DETAILS_MISMATCH" },
  { id: "dob", label: "Date of birth matches the ID", rejectCode: "ID_DETAILS_MISMATCH" },
  { id: "photo", label: "Photo on the ID matches the selfie", rejectCode: "SELFIE_MISMATCH" },
  { id: "condition", label: "ID is not damaged or expired", rejectCode: "ID_EXPIRED_OR_INVALID" },
] as const;

export type ChecklistId = (typeof CHECKLIST)[number]["id"];
