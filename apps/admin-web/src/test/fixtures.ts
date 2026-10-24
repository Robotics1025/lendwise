import type { ApplicationView } from "@/lib/types";

export function submittedApp(overrides: Partial<ApplicationView> = {}): ApplicationView {
  return {
    id: "app-123",
    borrower_id: "borrower-9",
    product_id: "salary-advance",
    product_version: 2,
    amount: "1500000",
    currency: "UGX",
    term_months: 6,
    status: "submitted",
    submitted_at: "2026-10-20T08:30:00Z",
    decision: null,
    ...overrides,
  };
}

export function decidedApp(overrides: Partial<ApplicationView> = {}): ApplicationView {
  return submittedApp({
    status: "approved",
    decision: {
      outcome: "approve",
      actor_id: "officer-other",
      reason: "Income verified and within policy limits.",
      decided_at: "2026-10-21T10:00:00Z",
    },
    ...overrides,
  });
}
