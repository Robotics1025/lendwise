import type { ApplicationStatus, ApplicationView } from "./api-types";

/**
 * Borrower-facing status wording. Calm and plain: red ("danger") is reserved for genuinely
 * overdue payments, so a declined application or expired offer is neutral, never alarming.
 */
export type Tone = "info" | "success" | "warning" | "danger" | "neutral";

export const STATUS_LABEL: Record<ApplicationStatus, { label: string; tone: Tone }> = {
  submitted: { label: "Submitted", tone: "info" },
  in_review: { label: "In review", tone: "info" },
  approved: { label: "Offer ready", tone: "success" },
  offer_accepted: { label: "Offer accepted", tone: "success" },
  rejected: { label: "Not approved", tone: "neutral" },
  offer_expired: { label: "Offer expired", tone: "neutral" },
};

export function statusLabel(status: string): { label: string; tone: Tone } {
  return STATUS_LABEL[status as ApplicationStatus] ?? { label: "Status unavailable", tone: "neutral" };
}

export type StepState = "done" | "current" | "upcoming" | "soon";

export interface Step {
  key: "submitted" | "in_review" | "decision" | "accepted" | "money_sent";
  label: string;
  detail?: string;
  state: StepState;
}

/**
 * Stepper: Submitted → In review → Decision → Offer accepted → Money sent.
 * "Money sent" is always "Coming soon" until disbursement exists in the backend.
 */
export function stepsFor(status: ApplicationStatus): Step[] {
  const reached: Record<ApplicationStatus, number> = {
    submitted: 0,
    in_review: 1,
    approved: 2,
    rejected: 2,
    offer_expired: 2,
    offer_accepted: 3,
  };
  const current = reached[status] ?? 0;
  const decisionDetail: Partial<Record<ApplicationStatus, string>> = {
    approved: "Approved: your offer is ready",
    rejected: "Not approved this time",
    offer_expired: "The offer expired",
    offer_accepted: "Approved",
  };
  const base: Omit<Step, "state">[] = [
    { key: "submitted", label: "Submitted" },
    { key: "in_review", label: "In review" },
    { key: "decision", label: "Decision", detail: decisionDetail[status] },
    { key: "accepted", label: "Offer accepted" },
  ];
  const steps: Step[] = base.map((step, index) => ({
    ...step,
    state: index < current ? "done" : index === current ? "current" : "upcoming",
  }));
  steps.push({ key: "money_sent", label: "Money sent", detail: "Coming soon", state: "soon" });
  return steps;
}

/** Newest first by `submitted_at` (the contract does not fix the list order). */
export function newestFirst(items: ApplicationView[]): ApplicationView[] {
  return [...items].sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at));
}
