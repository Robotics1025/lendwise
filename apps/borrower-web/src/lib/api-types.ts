/**
 * Wire types for the backend API (proxied through /api/*). Shapes come from the shared contract
 * package `@lendwise/api-types` (docs/api/mvp-contract.md); only portal-local request bodies live here.
 */
import type { ApplicantDetails } from "@lendwise/api-types";

export type {
  ApplicantDetails,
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
  IdentityDetailsRequest,
  IdentityDocumentKind,
  IdentityStatus,
  IdentityView,
} from "@lendwise/api-types";

export interface SubmitApplicationBody {
  product_id: string;
  product_version: number;
  /** Plain integer string, e.g. "500000". */
  amount: string;
  currency: string;
  term_months: number;
  /** What the borrower types. NIN, date of birth and MoMo number come from their account (ADR 0006). */
  applicant: ApplicantDetails;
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
  /** `identity_incomplete`: what is still needed before identity can be submitted. */
  missing?: string[];
  detail?: string | Array<{ msg?: string; loc?: unknown[] }>;
}
