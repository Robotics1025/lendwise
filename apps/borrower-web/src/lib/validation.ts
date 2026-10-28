/**
 * Client-side checks for the apply wizard. The backend validates authoritatively; these mirror
 * its limits (backend/src/lending/origination: amounts are whole UGX decimal strings of at most
 * 18 digits, purpose 3–200 characters after trimming, income source from a fixed list) so the
 * borrower gets the message next to the field instead of after a round trip.
 */
import type { ApplicantDetails, PublishedProduct, SubmitApplicationBody } from "./api-types";
import { formatUGX as formatAmount } from "@lendwise/ui";

import { decimalStringToBigInt, parseAmountInput } from "./money";

/** "UGX 1,000,000": the same style as every other amount in the portal. */
export function formatUGX(value: bigint | string): string {
  return formatAmount(String(value));
}

export type IncomeSource = ApplicantDetails["income_source"];
export const INCOME_SOURCES: { value: IncomeSource; label: string; hint: string }[] = [
  { value: "salaried", label: "Salary", hint: "A job with regular pay" },
  { value: "business", label: "My own business", hint: "A shop, stall, salon, boda…" },
  { value: "farming", label: "Farming", hint: "Crops or animals" },
  { value: "casual", label: "Casual work", hint: "Paid by the day or task" },
  { value: "other", label: "Something else", hint: "Rent, remittances, pension…" },
];

export const PURPOSES = [
  "Stock for my business",
  "School fees",
  "Medical bills",
  "Farming inputs",
  "Home improvement",
  "Rent",
  "Emergency",
] as const;
export const OTHER_PURPOSE = "Other";
export const PURPOSE_MIN = 3;
export const PURPOSE_MAX = 200;

// --- Step 1: your loan -------------------------------------------------------------------

export interface LoanInput {
  amount: string;
  termMonths: number | null;
}
export interface LoanErrors {
  product?: string;
  amount?: string;
  termMonths?: string;
}
export type LoanResult =
  | { ok: true; amount: string; termMonths: number }
  | { ok: false; errors: LoanErrors };

export function productBounds(product: PublishedProduct): { min: bigint; max: bigint } {
  return {
    min: decimalStringToBigInt(product.min_amount) ?? BigInt(0),
    max: decimalStringToBigInt(product.max_amount) ?? BigInt(0),
  };
}

export function amountError(raw: string, product: PublishedProduct): string | null {
  if (raw.trim() === "") return "Enter the amount you want to borrow.";
  const amount = parseAmountInput(raw);
  if (amount === null) return "Enter a whole number of Uganda shillings, without decimals.";
  const { min, max } = productBounds(product);
  const value = BigInt(amount);
  if (value < min) return `The minimum amount is ${formatUGX(min)}.`;
  if (value > max) return `The maximum amount is ${formatUGX(max)}.`;
  return null;
}

export function validateLoan(input: LoanInput, product: PublishedProduct | null): LoanResult {
  if (!product) return { ok: false, errors: { product: "Choose a loan." } };
  const errors: LoanErrors = {};
  const aError = amountError(input.amount, product);
  if (aError) errors.amount = aError;
  const term = input.termMonths;
  if (term === null) errors.termMonths = "Choose how many months you want to repay over.";
  else if (!Number.isInteger(term) || term < product.min_term_months || term > product.max_term_months) {
    errors.termMonths = `Choose a term between ${product.min_term_months} and ${product.max_term_months} months.`;
  }
  if (errors.amount || errors.termMonths || term === null) return { ok: false, errors };
  return { ok: true, amount: parseAmountInput(input.amount)!, termMonths: term };
}

/** Up to five round amounts inside the product's limits, for one-tap choice. */
export function amountChips(product: PublishedProduct, count = 5): bigint[] {
  const { min, max } = productBounds(product);
  const candidates = [
    50_000, 100_000, 200_000, 300_000, 500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000,
    7_500_000, 10_000_000, 20_000_000, 50_000_000,
  ]
    .map((n) => BigInt(n))
    .filter((n) => n >= min && n <= max);
  if (candidates.length <= count) return candidates;
  // Spread the picks across the range, always keeping the smallest and largest.
  const picks: bigint[] = [];
  for (let i = 0; i < count; i++) {
    const c = candidates[Math.round((i * (candidates.length - 1)) / (count - 1))]!;
    if (!picks.includes(c)) picks.push(c);
  }
  return picks;
}

/** Term buttons: every month up to 12 options, otherwise the common terms inside the range. */
export function termOptions(product: PublishedProduct): number[] {
  const { min_term_months: min, max_term_months: max } = product;
  if (max < min) return [];
  if (max - min + 1 <= 12) return Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const common = [1, 2, 3, 4, 6, 9, 12, 18, 24, 36, 48, 60].filter((t) => t > min && t < max);
  return [min, ...common, max];
}

/** Slider step: about 1/500 of the range, rounded to a whole power of ten, at least 1,000. */
export function sliderStep(product: PublishedProduct): number {
  const { min, max } = productBounds(product);
  const span = Number(max - min);
  if (span <= 0) return 1000;
  return Math.max(1000, 10 ** Math.floor(Math.log10(span / 500)));
}

/** "personal-loan" → "Personal loan". PublishedProduct has no display name in the contract. */
export function productLabel(productId: string): string {
  const words = productId.replace(/[-_]+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1).toLowerCase() : productId;
}

// --- Step 2: about you -------------------------------------------------------------------

export interface AboutInput {
  incomeSource: IncomeSource | "";
  monthlyIncome: string;
  existingLoans: string;
  purposeChoice: string;
  purposeOther: string;
  weeklyAffordable: string;
}
export type AboutField = keyof AboutInput;
export type AboutErrors = Partial<Record<AboutField, string>>;
export type AboutResult = { ok: true; details: ApplicantDetails } | { ok: false; errors: AboutErrors };

export const EMPTY_ABOUT: AboutInput = {
  incomeSource: "",
  monthlyIncome: "",
  existingLoans: "",
  purposeChoice: "",
  purposeOther: "",
  weeklyAffordable: "",
};

/** Field order, for focusing the first invalid one. */
export const ABOUT_FIELDS: AboutField[] = [
  "incomeSource",
  "monthlyIncome",
  "existingLoans",
  "purposeChoice",
  "purposeOther",
  "weeklyAffordable",
];

function moneyError(raw: string, empty: string): string | null {
  if (raw.trim() === "") return empty;
  if (parseAmountInput(raw) === null) return "Enter a whole number of shillings, like 250,000.";
  return null;
}

export function purposeOf(input: Pick<AboutInput, "purposeChoice" | "purposeOther">): string {
  return (input.purposeChoice === OTHER_PURPOSE ? input.purposeOther : input.purposeChoice).trim();
}

export function validateAbout(input: AboutInput): AboutResult {
  const errors: AboutErrors = {};
  if (!INCOME_SOURCES.some((s) => s.value === input.incomeSource)) errors.incomeSource = "Choose where most of your income comes from.";
  const income = moneyError(input.monthlyIncome, "Enter your usual monthly income.");
  if (income) errors.monthlyIncome = income;
  const loans = moneyError(input.existingLoans, "Enter what you repay each month on other loans, or 0 if none.");
  if (loans) errors.existingLoans = loans;
  if (!input.purposeChoice) errors.purposeChoice = "Choose what the loan is for.";
  else if (input.purposeChoice === OTHER_PURPOSE) {
    const text = input.purposeOther.trim();
    if (text.length < PURPOSE_MIN) errors.purposeOther = "Tell us in a few words what the loan is for.";
    else if (text.length > PURPOSE_MAX) errors.purposeOther = `Use ${PURPOSE_MAX} characters or fewer.`;
  }
  const weekly = moneyError(input.weeklyAffordable, "Enter how much you could comfortably repay each week.");
  if (weekly) errors.weeklyAffordable = weekly;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    details: {
      income_source: input.incomeSource as IncomeSource,
      monthly_income: parseAmountInput(input.monthlyIncome)!,
      existing_loans: parseAmountInput(input.existingLoans)!,
      purpose: purposeOf(input),
      weekly_affordable_repayment: parseAmountInput(input.weeklyAffordable)!,
    },
  };
}

// --- Step 3: submit ----------------------------------------------------------------------

/** The POST /v1/loan-applications body: loan terms plus ApplicantDetails only (ADR 0006). */
export function buildSubmitBody(
  product: PublishedProduct,
  loan: { amount: string; termMonths: number },
  details: ApplicantDetails,
): SubmitApplicationBody {
  return {
    product_id: product.product_id,
    product_version: product.version,
    amount: loan.amount,
    currency: product.currency,
    term_months: loan.termMonths,
    applicant: {
      income_source: details.income_source,
      monthly_income: details.monthly_income,
      existing_loans: details.existing_loans,
      purpose: details.purpose,
      weekly_affordable_repayment: details.weekly_affordable_repayment,
    },
  };
}
