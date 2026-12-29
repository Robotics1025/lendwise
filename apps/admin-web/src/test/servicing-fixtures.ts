import type { AuditLogEntry, CollectionItem, Customer, CustomerSummary, StaffDataRequest } from "@lendwise/api-types";

import type { LoanDetailView, LoanView, StaffPaymentView } from "@/lib/servicing";

/** Fixtures only: amounts and terms here are test data, not approved lending policy. */
export function loan(overrides: Partial<LoanView> = {}): LoanView {
  return {
    id: "loan-1001",
    borrower_id: "acc-sarah",
    product_id: "salary-advance",
    status: "active",
    currency: "UGX",
    principal: "500000",
    amount_received: "490000",
    fees: "10000",
    total_interest: "50000",
    total_repayable: "560000",
    paid: "140000",
    balance: "420000",
    payout_status: "succeeded",
    pay_to: "**********456",
    next_due_date: "2026-11-20",
    next_due_amount: "140000",
    amount_overdue: "0",
    days_overdue: 0,
    accepted_at: "2026-10-01T08:00:00Z",
    activated_at: "2026-10-01T08:05:00Z",
    closed_at: null,
    instalments: [
      { number: 1, due_date: "2026-10-20", amount: "140000", status: "paid" },
      { number: 2, due_date: "2026-11-20", amount: "140000", status: "due" },
      { number: 3, due_date: "2026-12-20", amount: "140000", status: "due" },
      { number: 4, due_date: "2027-01-20", amount: "140000", status: "due" },
    ],
    payments: [
      {
        id: "pay-out-1",
        kind: "payout",
        amount: "490000",
        status: "succeeded",
        created_at: "2026-10-01T08:00:00Z",
        updated_at: "2026-10-01T08:05:00Z",
        method: "mobile_money",
        pay_from: null,
        checkout_url: null,
      },
      {
        id: "pay-rep-1",
        kind: "repayment",
        amount: "140000",
        status: "succeeded",
        created_at: "2026-10-19T09:00:00Z",
        updated_at: "2026-10-19T09:01:00Z",
        method: "mobile_money",
        pay_from: "**********789",
        checkout_url: null,
      },
    ],
    ...overrides,
  };
}

export function staffPayment(overrides: Partial<StaffPaymentView> = {}): StaffPaymentView {
  return {
    id: "pay-rep-1",
    loan_id: "loan-1001",
    borrower_id: "acc-sarah",
    kind: "repayment",
    amount: "140000",
    currency: "UGX",
    status: "succeeded",
    msisdn: "**********789",
    created_at: "2026-10-19T09:00:00Z",
    updated_at: "2026-10-19T09:01:00Z",
    method: "mobile_money",
    reason: null,
    ...overrides,
  };
}

export function loanDetail(l: LoanView = loan(), payments?: StaffPaymentView[]): LoanDetailView {
  return {
    loan: l,
    payments:
      payments ??
      l.payments.map((p) =>
        staffPayment({
          id: p.id,
          kind: p.kind,
          amount: p.amount,
          status: p.status,
          created_at: p.created_at,
          updated_at: p.updated_at,
          loan_id: l.id,
          method: p.method,
          msisdn: p.kind === "payout" ? l.pay_to : (p.pay_from ?? ""),
        }),
      ),
    journal: [
      {
        id: "j-1",
        posted_at: "2026-10-01T08:05:00Z",
        memo: "Loan paid out",
        currency: "UGX",
        lines: [
          { account: "loans_receivable", debit: "500000", credit: "0" },
          { account: "cash_mobile_money", debit: "0", credit: "490000" },
          { account: "fee_income", debit: "0", credit: "10000" },
        ],
      },
    ],
  };
}

export function collectionItem(overrides: Partial<CollectionItem> = {}): CollectionItem {
  return {
    loan_id: "loan-2001",
    borrower_id: "acc-james",
    currency: "UGX",
    days_overdue: 12,
    bucket: "8-30",
    amount_overdue: "140000",
    balance: "420000",
    next_due_date: "2026-10-31",
    next_due_amount: "140000",
    pay_to: "**********321",
    ...overrides,
  };
}

export function customerSummary(overrides: Partial<CustomerSummary> = {}): CustomerSummary {
  return { id: "acc-sarah", full_name: "Sarah Namutebi", phone: "**********456", identity_status: "verified", created_at: "2026-09-20T10:00:00Z", ...overrides };
}

export function customer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: "acc-sarah",
    full_name: "Sarah Namutebi",
    email: "sarah@example.com",
    sign_in_phone: "**********456",
    mobile_money_number: "**********456",
    active: true,
    created_at: "2026-09-20T10:00:00Z",
    last_sign_in_at: "2026-11-10T07:00:00Z",
    onboarding_completed_at: "2026-09-20T10:20:00Z",
    profile: {
      nationality: "Ugandan",
      district: "Kampala",
      address: "Plot 4, Ntinda",
      gender: "female",
      employment_status: "employed",
      occupation: "Teacher",
      employer: "Ntinda Primary",
      income_source: "salary",
      monthly_income: "1800000",
    },
    identity: {
      status: "verified",
      nin_masked: "**********67AB",
      card_number_masked: "*****5678",
      submitted_at: "2026-09-21T09:00:00Z",
      decided_at: "2026-09-22T11:00:00Z",
      decided_by: "staff-ann",
      reason_code: "ID_OK",
    },
    identity_history: [
      { id: "aud-2", occurred_at: "2026-09-22T11:00:00Z", actor_id: "staff-ann", action: "identity.verified", account_id: "acc-sarah", detail: { reason_code: "ID_OK" } },
      { id: "aud-1", occurred_at: "2026-09-21T09:00:00Z", actor_id: "acc-sarah", action: "identity.submitted", account_id: "acc-sarah", detail: {} },
    ],
    consents: [{ kind: "privacy_notice", granted: true, recorded_at: "2026-09-20T10:20:00Z", notice_version: "2026-09" }],
    marketing_opt_in: false,
    invite_code: "LW-7K4M9P",
    referral_code_used: null,
    referred: [],
    avatar_version: null,
    ...overrides,
  };
}

export function auditEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: "aud-1",
    occurred_at: "2026-11-10T09:00:00Z",
    actor_id: "staff-ann",
    action: "identity.verified",
    account_id: "3f2a1c4e-0000-4000-8000-000000000001",
    detail: { reason_code: "ID_OK" },
    ...overrides,
  };
}

export function dataRequest(overrides: Partial<StaffDataRequest> = {}): StaffDataRequest {
  return {
    id: "dr-1",
    kind: "access",
    status: "received",
    details: "Please send me my data.",
    created_at: "2026-11-01T10:00:00Z",
    due_at: "2026-12-01T10:00:00Z",
    decided_at: null,
    note: null,
    retention_notice: null,
    borrower_id: "acc-sarah",
    decided_by: null,
    overdue: false,
    ...overrides,
  };
}
