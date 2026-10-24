/** Mirrors the backend `ApplicationView` (FastAPI, /v1/loan-applications). */
export type ApplicationStatus = "submitted" | "approved" | "rejected";
export type DecisionOutcome = "approve" | "reject";

export interface DecisionRecord {
  outcome: DecisionOutcome;
  actor_id: string;
  reason: string;
  decided_at: string;
}

export interface ApplicationView {
  id: string;
  borrower_id: string;
  product_id: string;
  product_version: number;
  /** Decimal string. Never parse into a float for arithmetic. */
  amount: string;
  currency: string;
  term_months: number;
  status: ApplicationStatus;
  submitted_at: string;
  decision: DecisionRecord | null;
}

/** Backend error envelope for 401/403/404/409/422. */
export interface ApiError {
  error: string;
  detail?: string;
}

export function isDecided(app: ApplicationView): boolean {
  return app.status !== "submitted" || app.decision !== null;
}
