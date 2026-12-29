import type { ApplicationStatus, IdentityStatus, PaymentStatus } from "@lendwise/api-types";

import type { Pill } from "@/components/ui/kit";

import type { LoanView } from "./servicing";

/** Application status as the design shows it, using the loan once the offer is accepted. */
export function applicationPill(status: ApplicationStatus, loan?: Pick<LoanView, "status" | "payout_status"> | null): Pill {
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
    case "offer_declined":
      return { label: "Offer declined", tone: "grey" };
    case "offer_accepted":
      if (!loan) return { label: "Disbursing", tone: "lavender" };
      if (loan.status === "active" || loan.status === "repaid") return { label: "Disbursed", tone: "green" };
      if (loan.status === "payout_failed") return { label: "Disbursement failed", tone: "red" };
      if (loan.payout_status === "held") return { label: "On hold", tone: "amber" };
      return { label: "Disbursing", tone: "lavender" };
  }
}

export function loanPill(loan: Pick<LoanView, "status" | "payout_status" | "days_overdue">): Pill {
  switch (loan.status) {
    case "awaiting_payout":
      return loan.payout_status === "held" ? { label: "On hold", tone: "amber" } : { label: "Awaiting payout", tone: "amber" };
    case "payout_failed":
      return { label: "Payout failed", tone: "red" };
    case "repaid":
      return { label: "Repaid", tone: "green" };
    case "active":
      return loan.days_overdue > 0 ? { label: "Overdue", tone: "red" } : { label: "Active", tone: "lavender" };
  }
}

/** Low (1–7 days late), Medium (8–30), High (31+). */
export function priorityPill(days: number): Pill {
  return days > 30 ? { label: "High", tone: "red" } : days > 7 ? { label: "Medium", tone: "orange" } : { label: "Low", tone: "amber" };
}

export function paymentPill(status: PaymentStatus): Pill {
  switch (status) {
    case "succeeded":
      return { label: "Succeeded", tone: "green" };
    case "failed":
      return { label: "Failed", tone: "red" };
    case "held":
      return { label: "On hold", tone: "amber" };
    default:
      return { label: "Pending", tone: "amber" };
  }
}

export function identityPill(status: IdentityStatus): Pill {
  switch (status) {
    case "verified":
      return { label: "Verified", tone: "green" };
    case "pending":
    case "in_progress":
      return { label: "Pending", tone: "amber" };
    default:
      return { label: "Not verified", tone: "grey" };
  }
}
