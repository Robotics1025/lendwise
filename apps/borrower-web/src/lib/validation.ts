import { formatUGX, parseAmountInput } from "./money";
import type { Product } from "./product";
import type { SubmitApplicationBody } from "./api-types";

export interface ApplicationFormInput {
  amount: string;
  termMonths: string;
}

export interface ApplicationFormErrors {
  amount?: string;
  termMonths?: string;
}

export type ValidationResult =
  | { ok: true; body: SubmitApplicationBody }
  | { ok: false; errors: ApplicationFormErrors };

/** Client-side pre-check against product bounds. The backend still validates authoritatively. */
export function validateApplication(
  input: ApplicationFormInput,
  product: Product,
): ValidationResult {
  const errors: ApplicationFormErrors = {};

  const amount = parseAmountInput(input.amount);
  if (input.amount.trim() === "") {
    errors.amount = "Enter the amount you want to borrow.";
  } else if (amount === null) {
    errors.amount = "Enter a whole number of Uganda shillings, without decimals.";
  } else {
    const value = BigInt(amount);
    if (value < product.minAmount) {
      errors.amount = `The minimum amount is ${formatUGX(product.minAmount)}.`;
    } else if (value > product.maxAmount) {
      errors.amount = `The maximum amount is ${formatUGX(product.maxAmount)}.`;
    }
  }

  const termText = input.termMonths.trim();
  const term = /^\d{1,3}$/.test(termText) ? Number.parseInt(termText, 10) : NaN;
  if (termText === "") {
    errors.termMonths = "Choose a loan term.";
  } else if (
    !Number.isInteger(term) ||
    term < product.minTermMonths ||
    term > product.maxTermMonths
  ) {
    errors.termMonths = `Choose a term between ${product.minTermMonths} and ${product.maxTermMonths} months.`;
  }

  if (errors.amount || errors.termMonths || amount === null) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    body: {
      product_id: product.id,
      product_version: product.version,
      amount,
      currency: product.currency,
      term_months: term,
    },
  };
}
