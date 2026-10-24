import { CURRENCY } from "./money";

/**
 * DEVELOPMENT FIXTURE, NOT LENDING POLICY.
 *
 * The backend has no product catalogue endpoint yet, so the borrower portal mirrors the
 * backend's dev fixture for "personal-loan" v1. The backend remains the authority and will
 * reject anything outside the approved product version. Real limits, rates and fees must
 * come from an approved, versioned product policy (see AGENTS.md: human checkpoints).
 */
export const DEV_PRODUCT = {
  id: "personal-loan",
  version: 1,
  name: "Personal loan",
  currency: CURRENCY,
  minAmount: BigInt(100_000),
  maxAmount: BigInt(5_000_000),
  minTermMonths: 1,
  maxTermMonths: 12,
  isDevFixture: true,
} as const;

export type Product = typeof DEV_PRODUCT;
