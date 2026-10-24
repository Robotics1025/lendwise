import type { PublishedProduct } from "@zenka/api-types";

/**
 * PLACEHOLDER pricing (config, not code): the working default from the design spec §13 until the
 * owner approves real rates and `GET /v1/loan-products/published` is live. Used ONLY when the
 * backend cannot be reached. Mirrors the MVP contract exactly. Rates as of: see LEGAL.ratesAsOf.
 */
export const FALLBACK_PRODUCT: PublishedProduct = {
  product_id: "personal-loan",
  version: 1,
  currency: "UGX",
  min_amount: "100000",
  max_amount: "5000000",
  min_term_months: 1,
  max_term_months: 12,
  monthly_interest_rate: "2.5000",
  annual_interest_rate: "30.0000",
  interest_basis: "reducing",
  fees: [],
  published_at: "2026-10-24T00:00:00Z",
};

/** The product the website markets first. */
export const PRIMARY_PRODUCT_ID = "personal-loan";

/**
 * PLACEHOLDER representative example (research §4 item 4), shown ONLY when the quote service is
 * unreachable so the calculator still renders something true to the working default. Figures are
 * the backend's own rule (2.5%/month reducing, instalments rounded up, interest rounded half-up,
 * last instalment absorbs the difference) for UGX 1,000,000 over 6 months.
 */
export const EXAMPLE = {
  amount: "1000000",
  termMonths: 6,
  totalInterest: "89300",
  totalRepayable: "1089300",
  instalments: [
    { principal: "156550", interest: "25000", amount: "181550" },
    { principal: "160464", interest: "21086", amount: "181550" },
    { principal: "164475", interest: "17075", amount: "181550" },
    { principal: "168587", interest: "12963", amount: "181550" },
    { principal: "172802", interest: "8748", amount: "181550" },
    { principal: "177122", interest: "4428", amount: "181550" },
  ],
} as const;

export const DEFAULT_AMOUNT = EXAMPLE.amount;
export const DEFAULT_TERM_MONTHS = EXAMPLE.termMonths;
