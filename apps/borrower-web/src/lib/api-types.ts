/**
 * Wire types for the backend API (proxied through /api/*). Shapes come from the shared contract
 * package `@zenka/api-types` (docs/api/mvp-contract.md); only portal-local request bodies live here.
 */
import type { ApplicantProfile } from "@zenka/api-types";

export type {
  ApplicantProfile,
  ApplicationStatus,
  ApplicationView,
  DecisionView,
  Instalment,
  Me,
  Money,
  Offer,
  Page,
  PublishedProduct,
  Quote,
  ReasonCode,
  Session,
} from "@zenka/api-types";

export interface SubmitApplicationBody {
  product_id: string;
  product_version: number;
  /** Plain integer string, e.g. "500000". */
  amount: string;
  currency: string;
  term_months: number;
  applicant?: ApplicantProfile;
}

export interface QuoteRequestBody {
  product_id: string;
  product_version: number;
  amount: string;
  term_months: number;
}

export interface OfferAcceptanceBody {
  quote_total_repayable: string;
  confirmation_text: string;
}

/** Error body shape. FastAPI request validation returns `detail` as an array instead. */
export interface ApiErrorBody {
  error?: string;
  detail?: string | Array<{ msg?: string; loc?: unknown[] }>;
}
