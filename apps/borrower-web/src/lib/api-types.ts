/** Wire types for the backend loan-application API (proxied through /api/*). */

export type ApplicationStatus = "submitted" | "approved" | "rejected";

export interface DecisionView {
  outcome: string;
  actor_id: string;
  reason: string;
  decided_at: string;
}

export interface ApplicationView {
  id: string;
  borrower_id: string;
  product_id: string;
  product_version: number;
  /** Decimal string, never a number. */
  amount: string;
  currency: string;
  term_months: number;
  status: ApplicationStatus;
  submitted_at: string;
  decision: DecisionView | null;
}

export interface SubmitApplicationBody {
  product_id: string;
  product_version: number;
  /** Plain integer string, e.g. "500000". */
  amount: string;
  currency: string;
  term_months: number;
}

/** Error body shape. FastAPI request validation returns `detail` as an array instead. */
export interface ApiErrorBody {
  error?: string;
  detail?: string | Array<{ msg?: string; loc?: unknown[] }>;
}
