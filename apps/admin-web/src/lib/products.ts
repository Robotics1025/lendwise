import type { RepaymentStyle, TermUnit } from "@lendwise/api-types";

/**
 * Loan product shapes for the staff screens. The contract defers these to plan Task B3; they mirror
 * the backend's `ProductView` / `VersionView` (backend/src/lending/loan_products/application/views.py).
 */

export type VersionStatus = "draft" | "published" | "retired";

export interface FeeTerm {
  name: string;
  kind: "fixed" | "percentage";
  value: string;
}

export interface TermsView {
  currency: string;
  min_amount: string;
  max_amount: string;
  /** ADR 0007: replaces min/max_term_months. */
  term_unit: TermUnit;
  allowed_terms: number[];
  repayment_style: RepaymentStyle;
  monthly_interest_rate: string;
  annual_interest_rate: string;
  interest_basis: "reducing" | "flat";
  fees: FeeTerm[];
}

export interface VersionView {
  product_id: string;
  version: number;
  status: VersionStatus;
  open_for_applications: boolean;
  terms: TermsView;
  drafted_by: string;
  drafted_at: string;
  authors: string[];
  last_edited_at: string;
  approval: { approver_id: string; reference: string; approved_at: string } | null;
  retirement: { actor_id: string; reason: string; retired_at: string } | null;
}

export interface ProductView {
  product_id: string;
  versions: VersionView[];
}

/** Body of POST …/drafts and PATCH …/drafts/{version} (backend `TermsRequest`). */
export interface TermsInput {
  currency: "UGX";
  min_amount: string;
  max_amount: string;
  term_unit: TermUnit;
  /** Ascending, unique. */
  allowed_terms: number[];
  repayment_style: RepaymentStyle;
  monthly_interest_rate: string;
  interest_basis: "reducing" | "flat";
  fees: FeeTerm[];
}

export const TERMS_FIELDS = [
  "currency",
  "min_amount",
  "max_amount",
  "term_unit",
  "allowed_terms",
  "repayment_style",
  "monthly_interest_rate",
  "interest_basis",
  "fees",
] as const;

export const PRODUCT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const AMOUNT = /^\d{1,18}$/;
const RATE = /^\d{1,3}(\.\d{1,4})?$/;
const FEE_VALUE = /^\d{1,18}(\.\d{1,4})?$/;

/** Exact decimal comparison on strings (no floats): -1, 0 or 1. */
export function compareDecimal(a: string, b: string): number {
  const [aw, af = ""] = a.split(".");
  const [bw, bf = ""] = b.split(".");
  const width = Math.max(af.length, bf.length);
  const ai = BigInt(aw + af.padEnd(width, "0"));
  const bi = BigInt(bw + bf.padEnd(width, "0"));
  return ai === bi ? 0 : ai < bi ? -1 : 1;
}

/**
 * The 2.8% monthly money-lender cap (ADR 0007). Drafting above it is allowed (a warning here), but the
 * backend refuses to PUBLISH such a version with `422 rate_above_cap` carrying its configured cap.
 */
export const MONTHLY_CAP = "2.8";

export function aboveMonthlyCap(rate: string): boolean {
  const value = rate.trim();
  return RATE.test(value) && compareDecimal(value, MONTHLY_CAP) > 0;
}

export interface TermsDraft {
  min_amount: string;
  max_amount: string;
  term_unit: TermUnit;
  allowed_terms: number[];
  repayment_style: RepaymentStyle;
  monthly_interest_rate: string;
  interest_basis: "reducing" | "flat";
  fees: FeeTerm[];
}

export type TermsErrors = Partial<Record<keyof TermsDraft | `fee-${number}`, string>>;

/** Longest allowed term per unit (a sanity bound; the backend validates authoritatively). */
/** ADR 0027: nobody borrows for longer than a month (7-30 days, or 1 month). */
export const MIN_TERM: Record<TermUnit, number> = { day: 7, month: 1 };
export const MAX_TERM: Record<TermUnit, number> = { day: 30, month: 1 };

/** Parses one typed term for the chips editor: a whole number in MIN_TERM..MAX_TERM[unit], else an error. */
export function parseTerm(raw: string, unit: TermUnit): { term: number } | { error: string } {
  const value = raw.trim();
  const min = MIN_TERM[unit];
  const max = MAX_TERM[unit];
  if (!/^\d{1,3}$/.test(value) || Number(value) < min || Number(value) > max) {
    return { error: `Enter a whole number of ${unit === "day" ? "days" : "months"} from ${min} to ${max}.` };
  }
  return { term: Number(value) };
}

/** Adds a term to the list, keeping it unique and ascending (as the contract requires). */
export function addTerm(terms: readonly number[], term: number): number[] {
  return [...new Set([...terms, term])].sort((a, b) => a - b);
}

const digits = (raw: string) => raw.replace(/[\s,]/g, "").replace(/^0+(?=\d)/, "");

export function validateTerms(draft: TermsDraft): { errors: TermsErrors; terms: TermsInput | null } {
  const errors: TermsErrors = {};
  const min = digits(draft.min_amount);
  const max = digits(draft.max_amount);
  if (!AMOUNT.test(min)) errors.min_amount = "Enter a whole amount in UGX, like 100000.";
  if (!AMOUNT.test(max)) errors.max_amount = "Enter a whole amount in UGX, like 5000000.";
  if (!errors.min_amount && !errors.max_amount && BigInt(min) > BigInt(max)) {
    errors.max_amount = "The maximum must be at least the minimum.";
  }
  const maxTerm = MAX_TERM[draft.term_unit];
  const terms = [...new Set(draft.allowed_terms)].sort((x, y) => x - y);
  if (terms.length === 0) errors.allowed_terms = "Add at least one allowed term.";
  else if (terms.some((t) => !Number.isInteger(t) || t < MIN_TERM[draft.term_unit] || t > maxTerm)) {
    errors.allowed_terms = `Each term must be a whole number from ${MIN_TERM[draft.term_unit]} to ${maxTerm}.`;
  }
  // The backend accepts only these pairs (422 otherwise): day → single or weekly + flat; month → monthly_instalments.
  if (draft.term_unit === "day" && draft.repayment_style !== "single" && draft.repayment_style !== "weekly_instalments") {
    errors.repayment_style = "Day products are repaid in one payment or weekly.";
  }
  if (draft.term_unit === "month" && draft.repayment_style !== "monthly_instalments") {
    errors.repayment_style = "Month products are repaid in monthly instalments.";
  }
  if (draft.term_unit === "day" && draft.interest_basis !== "flat") {
    errors.interest_basis = "Day products use flat interest.";
  }
  const rate = draft.monthly_interest_rate.trim();
  if (!RATE.test(rate)) errors.monthly_interest_rate = "Enter a percentage with up to 4 decimals, like 2.5.";
  draft.fees.forEach((fee, i) => {
    if (!fee.name.trim() || fee.name.trim().length > 64 || !FEE_VALUE.test(fee.value.trim())) {
      errors[`fee-${i}`] = "Each fee needs a name (up to 64 characters) and a value like 5000 or 1.5.";
    }
  });
  if (Object.keys(errors).length > 0) return { errors, terms: null };
  return {
    errors,
    terms: {
      currency: "UGX",
      min_amount: min,
      max_amount: max,
      term_unit: draft.term_unit,
      allowed_terms: terms,
      repayment_style: draft.repayment_style,
      monthly_interest_rate: rate,
      interest_basis: draft.interest_basis,
      fees: draft.fees.map((f) => ({ name: f.name.trim(), kind: f.kind, value: f.value.trim() })),
    },
  };
}

export function draftFromTerms(terms: TermsView | null): TermsDraft {
  if (!terms) {
    return {
      min_amount: "",
      max_amount: "",
      term_unit: "month",
      allowed_terms: [],
      repayment_style: "monthly_instalments",
      monthly_interest_rate: "",
      interest_basis: "reducing",
      fees: [],
    };
  }
  return {
    min_amount: terms.min_amount.replace(/\.0+$/, ""),
    max_amount: terms.max_amount.replace(/\.0+$/, ""),
    term_unit: terms.term_unit,
    allowed_terms: [...terms.allowed_terms],
    repayment_style: terms.repayment_style,
    monthly_interest_rate: terms.monthly_interest_rate,
    interest_basis: terms.interest_basis,
    fees: terms.fees.map((f) => ({ ...f })),
  };
}

/** The repayment style and interest basis the backend requires for a term unit. */
export function rulesFor(unit: "day" | "month"): { repayment_style: RepaymentStyle; interest_bases: ("reducing" | "flat")[] } {
  return unit === "day" ? { repayment_style: "weekly_instalments", interest_bases: ["flat"] } : { repayment_style: "monthly_instalments", interest_bases: ["reducing", "flat"] };
}

/** "One payment" or "Monthly instalments". */
export function repaymentLabel(style: RepaymentStyle): string {
  return style === "single" ? "One payment" : style === "weekly_instalments" ? "Weekly payments" : "Monthly instalments";
}
