import type { ApplicationView, BorrowerLimitView, IdentityReview, LimitPolicyView, Me, Role, StaffMember } from "@lendwise/api-types";

import type { ProductView, VersionView } from "@/lib/products";

/** Fixtures only: product terms and amounts here are test data, not approved lending policy. */
export function staffMe(roles: Role[] = ["loan_officer"], overrides: Partial<Me> = {}): Me {
  return {
    id: "staff-ann",
    roles,
    email: "ann@lendwise.ug",
    phone_number: null,
    email_verified: true,
    display_name: "Ann Mukasa",
    mobile_money_number: null,
    onboarding_completed: true,
    identity_status: "not_started",
    profile: null,
    avatar_version: null,
    ...overrides,
  };
}

export function application(overrides: Partial<ApplicationView> = {}): ApplicationView {
  return {
    id: "app-1001",
    borrower_id: "acc-sarah",
    product_id: "salary-advance",
    product_version: 2,
    amount: "1000000",
    currency: "UGX",
    term: 6,
    term_unit: "month",
    status: "submitted",
    submitted_at: "2026-10-27T08:30:00Z",
    sla_due_at: "2026-10-28T13:30:00Z",
    assignee_id: null,
    applicant: {
      nin: "CM9001234567AB",
      date_of_birth: "1994-03-12",
      mobile_money_number: "256772123456",
      income_source: "salaried",
      monthly_income: "1800000",
      existing_loans: "0",
      purpose: "School fees for two children",
      weekly_affordable_repayment: "60000",
    },
    decision: null,
    offer: null,
    ...overrides,
  };
}

export function identityReview(overrides: Partial<IdentityReview> = {}): IdentityReview {
  return {
    account_id: "acc-sarah",
    status: "pending",
    full_name: "Sarah Namutebi",
    email: "sarah@example.com",
    mobile_money_number: "256772123456",
    nin: "CM9001234567AB",
    card_number: "012345678",
    date_of_birth: "1994-03-12",
    documents: [
      { kind: "id_front", uploaded_at: "2026-10-26T09:00:00Z", content_type: "image/jpeg" },
      { kind: "id_back", uploaded_at: "2026-10-26T09:01:00Z", content_type: "image/jpeg" },
      { kind: "selfie", uploaded_at: "2026-10-26T09:02:00Z", content_type: "image/jpeg" },
    ],
    submitted_at: "2026-10-26T09:05:00Z",
    decided_at: null,
    decided_by: null,
    reason_code: null,
    note: null,
    ...overrides,
  };
}

export function staffMember(overrides: Partial<StaffMember> = {}): StaffMember {
  return {
    id: "staff-bob",
    email: "bob@lendwise.ug",
    full_name: "Bob Okello",
    roles: ["loan_officer"],
    active: true,
    invited_at: "2026-10-20T08:00:00Z",
    activated_at: "2026-10-20T09:00:00Z",
    last_sign_in_at: "2026-10-27T07:45:00Z",
    ...overrides,
  };
}

export const REASON_CODES = [
  { code: "R01", label: "affordability", borrower_text: "The requested repayments may be more than your income can support.", outcome: "reject" as const },
  { code: "R02", label: "incomplete_information", borrower_text: "Some information we need was missing from your application.", outcome: "reject" as const },
  { code: "R03", label: "identity_unverified", borrower_text: "We could not confirm your identity.", outcome: "reject" as const },
  { code: "R04", label: "existing_debt", borrower_text: "Your existing loan repayments are too high for a new loan right now.", outcome: "reject" as const },
  { code: "R05", label: "outside_product_rules", borrower_text: "Your request falls outside this loan product's rules.", outcome: "reject" as const },
  { code: "A01", label: "meets_criteria", borrower_text: "Your application meets our criteria and your offer is ready.", outcome: "approve" as const },
];

export function page<T>(items: T[], next_cursor: string | null = null) {
  return { items, next_cursor };
}

export function version(overrides: Partial<VersionView> = {}): VersionView {
  return {
    product_id: "salary-advance",
    version: 1,
    status: "published",
    open_for_applications: true,
    terms: {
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
    },
    drafted_by: "staff-pm",
    drafted_at: "2026-10-20T08:00:00Z",
    authors: ["staff-pm"],
    last_edited_at: "2026-10-20T08:00:00Z",
    approval: { approver_id: "staff-checker", reference: "CRC-2026-14", approved_at: "2026-10-21T08:00:00Z" },
    retirement: null,
    ...overrides,
  };
}

export function product(versions: VersionView[] = [version(), version({ version: 2, status: "draft", open_for_applications: false, approval: null })]): ProductView {
  return { product_id: "salary-advance", versions };
}

const LEVELS = ["100000", "200000", "400000", "700000", "1000000", "2000000"].map((limit, i) => ({ level: i + 1, limit }));

export function borrowerLimit(overrides: Partial<BorrowerLimitView> = {}): BorrowerLimitView {
  return {
    borrower_id: "acc-sarah",
    currency: "UGX",
    limit: "400000",
    level: 3,
    status: "active",
    source: "policy",
    levels: LEVELS,
    next_limit: "700000",
    how_to_increase: "Repay on time to unlock UGX 700,000",
    updated_at: "2026-10-20T08:00:00Z",
    history: [
      { at: "2026-10-20T08:00:00Z", from_limit: "200000", to_limit: "400000", cause: "promotion", actor_id: null, reason: null },
      { at: "2026-09-01T08:00:00Z", from_limit: "0", to_limit: "100000", cause: "policy_start", actor_id: null, reason: null },
    ],
    ...overrides,
  };
}

export function limitPolicy(overrides: Partial<LimitPolicyView> = {}): LimitPolicyView {
  return {
    version: 1,
    status: "published",
    levels: LEVELS,
    start_level: 1,
    default_after_days: 30,
    author_id: "system-seed",
    approver_id: "system-seed-approver",
    created_at: "2026-10-28T06:00:00Z",
    published_at: "2026-10-28T06:00:00Z",
    ...overrides,
  };
}
