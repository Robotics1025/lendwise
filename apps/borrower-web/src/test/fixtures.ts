/**
 * Contract-shaped TEST fixtures (never imported by app code). Pinned example from the plan:
 * UGX 1,000,000 over 6 months at 2.5%/month reducing → total UGX 1,089,300, last due 25 Apr 2027.
 */
import type {
  ApplicantProfile,
  ApplicationStatus,
  ApplicationView,
  BorrowingLimit,
  Page,
  PublishedProduct,
  Quote,
  ReasonCode,
} from "@lendwise/api-types";

export const CONFIRMATION_TEXT = "I understand I will repay UGX 1,089,300 by 25 Apr 2027";

export function product(overrides: Partial<PublishedProduct> = {}): PublishedProduct {
  return {
    product_id: "personal-loan",
    version: 3,
    currency: "UGX",
    min_amount: "100000",
    max_amount: "5000000",
    term_unit: "month",
    allowed_terms: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    repayment_style: "monthly_instalments",
    monthly_interest_rate: "2.5",
    annual_interest_rate: "30",
    interest_basis: "reducing",
    fees: [],
    published_at: "2026-10-01T06:00:00Z",
    ...overrides,
  };
}

/** Placeholder "Quick loan" seed product from the contract: days, one payment. */
export function dayProduct(overrides: Partial<PublishedProduct> = {}): PublishedProduct {
  return product({
    product_id: "quick-loan",
    version: 1,
    min_amount: "50000",
    max_amount: "2000000",
    term_unit: "day",
    allowed_terms: [7, 14, 30],
    repayment_style: "single",
    monthly_interest_rate: "2.5",
    annual_interest_rate: "30",
    interest_basis: "flat",
    ...overrides,
  });
}

/** A single-payment quote for UGX 300,000 over 14 days (figures are fixtures, not computed). */
export function dayQuote(overrides: Partial<Quote> = {}): Quote {
  return quote({
    product_id: "quick-loan",
    product_version: 1,
    principal: "300000",
    amount_received: "300000",
    total_interest: "3500",
    total_repayable: "303500",
    total_cost_of_credit: "3500",
    interest_basis: "flat",
    term: 14,
    term_unit: "day",
    first_due_date: "2026-11-11",
    instalments: [{ number: 1, due_date: "2026-11-11", principal: "300000", interest: "3500", amount: "303500" }],
    ...overrides,
  });
}

export function borrowingLimit(overrides: Partial<BorrowingLimit> = {}): BorrowingLimit {
  return {
    borrower_id: "borrower-1",
    currency: "UGX",
    limit: "400000",
    level: 3,
    status: "active",
    source: "policy",
    levels: [
      { level: 1, limit: "100000" },
      { level: 2, limit: "200000" },
      { level: 3, limit: "400000" },
      { level: 4, limit: "700000" },
      { level: 5, limit: "1000000" },
      { level: 6, limit: "2000000" },
    ],
    next_limit: "700000",
    how_to_increase: "Repay on time to unlock UGX 700,000",
    updated_at: "2026-10-20T08:00:00Z",
    ...overrides,
  };
}

export function quote(overrides: Partial<Quote> = {}): Quote {
  return {
    product_id: "personal-loan",
    product_version: 3,
    currency: "UGX",
    principal: "1000000",
    amount_received: "1000000",
    fees: [],
    total_interest: "89300",
    total_repayable: "1089300",
    total_cost_of_credit: "89300",
    term: 6,
    term_unit: "month",
    monthly_interest_rate: "2.5",
    annual_interest_rate: "30",
    interest_basis: "reducing",
    first_due_date: "2026-11-25",
    instalments: [
      { number: 1, due_date: "2026-11-25", principal: "156550", interest: "25000", amount: "181550" },
      { number: 2, due_date: "2026-12-25", principal: "160464", interest: "21086", amount: "181550" },
      { number: 3, due_date: "2027-01-25", principal: "164475", interest: "17075", amount: "181550" },
      { number: 4, due_date: "2027-02-25", principal: "168587", interest: "12963", amount: "181550" },
      { number: 5, due_date: "2027-03-25", principal: "172802", interest: "8748", amount: "181550" },
      { number: 6, due_date: "2027-04-25", principal: "177122", interest: "4428", amount: "181550" },
    ],
    quoted_at: "2026-10-25T07:00:00Z",
    ...overrides,
  };
}

export function applicant(overrides: Partial<ApplicantProfile> = {}): ApplicantProfile {
  return {
    nin: "CM9001234567AB",
    date_of_birth: "1994-03-12",
    mobile_money_number: "256772123456",
    income_source: "business",
    monthly_income: "1500000",
    existing_loans: "0",
    purpose: "Stock for my shop",
    weekly_affordable_repayment: "60000",
    ...overrides,
  };
}

export function application(
  status: ApplicationStatus = "submitted",
  overrides: Partial<ApplicationView> = {},
): ApplicationView {
  const decided = status === "approved" || status === "rejected" || status === "offer_accepted" || status === "offer_expired";
  return {
    id: "app-0001",
    borrower_id: "borrower-1",
    product_id: "personal-loan",
    product_version: 3,
    amount: "1000000",
    currency: "UGX",
    term: 6,
    term_unit: "month",
    status,
    submitted_at: "2026-10-24T08:00:00Z",
    sla_due_at: "2026-10-27T08:00:00Z",
    assignee_id: null,
    applicant: null,
    decision: decided
      ? {
          outcome: status === "rejected" ? "reject" : "approve",
          reason_codes: status === "rejected" ? ["R02", "R05"] : ["A01"],
          decided_at: "2026-10-25T07:00:00Z",
        }
      : null,
    offer:
      status === "approved" || status === "offer_accepted" || status === "offer_expired"
        ? {
            quote: quote(),
            issued_at: "2026-10-25T07:00:00Z",
            expires_at: status === "offer_expired" ? "2026-11-01T07:00:00Z" : "2026-11-01T07:00:00Z",
            accepted_at: status === "offer_accepted" ? "2026-10-26T09:00:00Z" : null,
            confirmation_text_required: CONFIRMATION_TEXT,
          }
        : null,
    ...overrides,
  };
}

export function page<T>(items: T[], next_cursor: string | null = null): Page<T> {
  return { items, next_cursor };
}

export const REASON_CODES: ReasonCode[] = [
  { code: "A01", label: "Meets policy", borrower_text: "You meet our lending rules.", outcome: "approve" },
  {
    code: "R02",
    label: "DTI above threshold (internal)",
    borrower_text: "The repayments would be too high compared with the income you told us about.",
    outcome: "reject",
  },
  {
    code: "R05",
    label: "Existing arrears (internal)",
    borrower_text: "You told us you already have loans that would make another one hard to repay.",
    outcome: "reject",
  },
];

/** "now" used by tests: 25 Oct 2026, 09:00 EAT. */
export const NOW = new Date("2026-10-25T06:00:00Z");

export function identityView(overrides: Partial<import("@lendwise/api-types").IdentityView> = {}): import("@lendwise/api-types").IdentityView {
  return {
    status: "not_started",
    nin_masked: null,
    card_number_masked: null,
    date_of_birth: null,
    documents: [],
    selfie_required: false,
    submitted_at: null,
    decided_at: null,
    rejection_reason: null,
    ...overrides,
  };
}

/** Details saved, no photos yet. */
export const IDENTITY_DETAILS_SAVED = {
  status: "in_progress" as const,
  nin_masked: "CM•••••••••7AB",
  card_number_masked: "•••••5678",
  date_of_birth: "1994-03-12",
};
