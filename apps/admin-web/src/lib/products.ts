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
  min_term_months: number;
  max_term_months: number;
  monthly_interest_rate: string;
  annual_interest_rate: string;
  interest_basis: "reducing" | "flat";
  repayment_frequency: string;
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
  min_term_months: number;
  max_term_months: number;
  monthly_interest_rate: string;
  interest_basis: "reducing" | "flat";
  fees: FeeTerm[];
  repayment_frequency: "monthly";
}

export const TERMS_FIELDS = [
  "currency",
  "min_amount",
  "max_amount",
  "min_term_months",
  "max_term_months",
  "monthly_interest_rate",
  "interest_basis",
  "fees",
  "repayment_frequency",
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

/** The 2.8% monthly money-lender cap is policy, so going above it is a warning, not a block. */
export const MONTHLY_CAP = "2.8";

export function aboveMonthlyCap(rate: string): boolean {
  const value = rate.trim();
  return RATE.test(value) && compareDecimal(value, MONTHLY_CAP) > 0;
}

export interface TermsDraft {
  min_amount: string;
  max_amount: string;
  min_term_months: string;
  max_term_months: string;
  monthly_interest_rate: string;
  interest_basis: "reducing" | "flat";
  fees: FeeTerm[];
}

export type TermsErrors = Partial<Record<keyof TermsDraft | `fee-${number}`, string>>;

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
  const term = (raw: string) => (/^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : NaN);
  const minTerm = term(draft.min_term_months);
  const maxTerm = term(draft.max_term_months);
  const termOk = (n: number) => Number.isInteger(n) && n >= 1 && n <= 600;
  if (!termOk(minTerm)) errors.min_term_months = "Enter 1 to 600 months.";
  if (!termOk(maxTerm)) errors.max_term_months = "Enter 1 to 600 months.";
  if (!errors.min_term_months && !errors.max_term_months && minTerm > maxTerm) {
    errors.max_term_months = "The longest term must be at least the shortest.";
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
      min_term_months: minTerm,
      max_term_months: maxTerm,
      monthly_interest_rate: rate,
      interest_basis: draft.interest_basis,
      fees: draft.fees.map((f) => ({ name: f.name.trim(), kind: f.kind, value: f.value.trim() })),
      repayment_frequency: "monthly",
    },
  };
}

export function draftFromTerms(terms: TermsView | null): TermsDraft {
  if (!terms) {
    return { min_amount: "", max_amount: "", min_term_months: "", max_term_months: "", monthly_interest_rate: "", interest_basis: "reducing", fees: [] };
  }
  return {
    min_amount: terms.min_amount.replace(/\.0+$/, ""),
    max_amount: terms.max_amount.replace(/\.0+$/, ""),
    min_term_months: String(terms.min_term_months),
    max_term_months: String(terms.max_term_months),
    monthly_interest_rate: terms.monthly_interest_rate,
    interest_basis: terms.interest_basis,
    fees: terms.fees.map((f) => ({ ...f })),
  };
}
