import type { PublishedProduct } from "@lendwise/api-types";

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
  term_unit: "month",
  allowed_terms: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  repayment_style: "monthly_instalments",
  monthly_interest_rate: "2.5000",
  annual_interest_rate: "30.0000",
  interest_basis: "reducing",
  fees: [],
  published_at: "2026-10-24T00:00:00Z",
};

/** The product the website markets first. */
export const PRIMARY_PRODUCT_ID = "personal-loan";

/**
 * PLACEHOLDER worked example used by the sample receipt in "How it works". Figures are
 * the backend's own rule (2.5%/month reducing, instalments rounded up, interest rounded half-up,
 * last instalment absorbs the difference) for UGX 1,000,000 over 6 months.
 */
export const EXAMPLE = {
  amount: "1000000",
  term: 6,
  termUnit: "month",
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
export const DEFAULT_TERM = EXAMPLE.term;
