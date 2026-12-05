import type { ApplicationStatus } from "@lendwise/api-types";

import type { LoanView } from "./servicing";

/** The colour families the design uses for status pills. */
export type PillTone = "lavender" | "amber" | "green" | "red" | "grey";

export interface DisplayStatus {
  label: string;
  tone: PillTone;
}

/**
 * One status for an application, built from the application and, once the offer is accepted,
 * its loan and payout (the loan id is the application id). "Disbursed" means the payout
 * succeeded; until then the money is being sent, on hold or failed.
 */
export function applicationDisplayStatus(status: ApplicationStatus, loan?: Pick<LoanView, "status" | "payout_status"> | null): DisplayStatus {
  switch (status) {
    case "submitted":
    case "in_review":
      return { label: "Pending review", tone: "lavender" };
    case "approved":
      return { label: "Offer sent", tone: "amber" };
    case "rejected":
      return { label: "Rejected", tone: "red" };
    case "offer_expired":
      return { label: "Offer expired", tone: "grey" };
    case "offer_accepted":
      if (!loan) return { label: "Accepted", tone: "lavender" };
      return loanPayoutStatus(loan);
  }
}

function loanPayoutStatus(loan: Pick<LoanView, "status" | "payout_status">): DisplayStatus {
  if (loan.status === "active" || loan.status === "repaid") return { label: "Disbursed", tone: "green" };
  if (loan.status === "payout_failed") return { label: "Disbursement failed", tone: "red" };
  if (loan.payout_status === "held") return { label: "On hold", tone: "amber" };
  return { label: "Disbursing", tone: "lavender" };
}

/** One status for a loan: payout state before the money arrives, then active, overdue or repaid. */
export function loanDisplayStatus(loan: Pick<LoanView, "status" | "payout_status" | "days_overdue">): DisplayStatus {
  switch (loan.status) {
    case "awaiting_payout":
      return loan.payout_status === "held" ? { label: "On hold", tone: "amber" } : { label: "Awaiting payout", tone: "amber" };
    case "payout_failed":
      return { label: "Payout failed", tone: "red" };
    case "repaid":
      return { label: "Repaid", tone: "grey" };
    case "active":
      return loan.days_overdue > 0 ? { label: "Overdue", tone: "red" } : { label: "Active", tone: "green" };
  }
}
