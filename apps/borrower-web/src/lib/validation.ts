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
  term: number | null;
}
export interface LoanErrors {
  product?: string;
  amount?: string;
  term?: string;
}
export type LoanResult = { ok: true; amount: string; term: number } | { ok: false; errors: LoanErrors };

/**
 * The amounts this borrower can choose for a product: the product's range, with the top capped at
 * the borrower's personal limit (ADR 0007) when one is known. `max` may end up below `min` when the
 * limit is smaller than the product's minimum; callers treat that as "not available right now".
 */
export function productBounds(product: PublishedProduct, limit: bigint | null = null): { min: bigint; max: bigint } {
  const min = decimalStringToBigInt(product.min_amount) ?? BigInt(0);
  const productMax = decimalStringToBigInt(product.max_amount) ?? BigInt(0);
  const max = limit !== null && limit < productMax ? limit : productMax;
  return { min, max };
}

/** True when the borrower's limit is what caps the amount (not the product's maximum). */
export function limitCaps(product: PublishedProduct, limit: bigint | null): boolean {
  if (limit === null) return false;
  const productMax = decimalStringToBigInt(product.max_amount) ?? BigInt(0);
  return limit < productMax;
}

export function amountError(raw: string, product: PublishedProduct, limit: bigint | null = null): string | null {
  if (raw.trim() === "") return "Enter the amount you want to borrow.";
  const amount = parseAmountInput(raw);
  if (amount === null) return "Enter a whole number of Uganda shillings, without decimals.";
  const { min, max } = productBounds(product, limit);
  const value = BigInt(amount);
  if (max < min) return `Your borrowing limit is ${formatUGX(max)}, below this loan's minimum of ${formatUGX(min)}.`;
  if (value < min) return `The minimum amount is ${formatUGX(min)}.`;
  if (value > max) {
    return limitCaps(product, limit)
      ? `You can borrow up to ${formatUGX(max)} right now.`
      : `The maximum amount is ${formatUGX(max)}.`;
  }
  return null;
}

export function validateLoan(input: LoanInput, product: PublishedProduct | null, limit: bigint | null = null): LoanResult {
  if (!product) return { ok: false, errors: { product: "Choose a loan." } };
  const errors: LoanErrors = {};
  const aError = amountError(input.amount, product, limit);
  if (aError) errors.amount = aError;
  const term = input.term;
  const unitWord = product.term_unit === "day" ? "days" : "months";
  if (term === null) errors.term = `Choose how many ${unitWord} you want to repay over.`;
  else if (!product.allowed_terms.includes(term)) {
    errors.term = `Choose one of the terms shown: ${product.allowed_terms.join(", ")} ${unitWord}.`;
  }
  if (errors.amount || errors.term || term === null) return { ok: false, errors };
  return { ok: true, amount: parseAmountInput(input.amount)!, term };
}

/** Up to five round amounts inside the product's limits (and the borrower's limit), for one-tap choice. */
export function amountChips(product: PublishedProduct, limit: bigint | null = null, count = 5): bigint[] {
  const { min, max } = productBounds(product, limit);
  const round = [
    50_000, 100_000, 200_000, 300_000, 500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000,
    7_500_000, 10_000_000, 20_000_000, 50_000_000,
  ].map((n) => BigInt(n));
  const candidates = round.filter((n) => n >= min && n <= max);
  // The borrower's own limit is always offered as the top chip ("borrow up to …").
  if (limitCaps(product, limit) && max >= min && !candidates.includes(max)) candidates.push(max);
  if (candidates.length <= count) return candidates;
  // Spread the picks across the range, always keeping the smallest and largest.
  const picks: bigint[] = [];
  for (let i = 0; i < count; i++) {
    const c = candidates[Math.round((i * (candidates.length - 1)) / (count - 1))]!;
    if (!picks.includes(c)) picks.push(c);
  }
  return picks;
}

/** Term buttons: exactly the product's `allowed_terms` (ascending, from the contract). */
export function termOptions(product: PublishedProduct): number[] {
  return [...product.allowed_terms].sort((a, b) => a - b);
}

/** Slider step: about 1/500 of the range, rounded to a whole power of ten, at least 1,000. */
export function sliderStep(product: PublishedProduct, limit: bigint | null = null): number {
  const { min, max } = productBounds(product, limit);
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
  loan: { amount: string; term: number },
  details: ApplicantDetails,
): SubmitApplicationBody {
  return {
    product_id: product.product_id,
    product_version: product.version,
    amount: loan.amount,
    currency: product.currency,
    term: loan.term,
    term_unit: product.term_unit,
    applicant: {
      income_source: details.income_source,
      monthly_income: details.monthly_income,
      existing_loans: details.existing_loans,
      purpose: details.purpose,
      weekly_affordable_repayment: details.weekly_affordable_repayment,
    },
  };
}
