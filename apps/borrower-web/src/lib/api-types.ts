/**
 * Wire types for the backend API (proxied through /api/*). Shapes come from the shared contract
 * package `@lendwise/api-types` (docs/api/mvp-contract.md); only portal-local request bodies live here.
 */
import type { QuoteRequest, SubmitApplicationRequest } from "@lendwise/api-types";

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
  BorrowingLimit,
  LimitLevel,
  RepaymentStyle,
  TermUnit,
} from "@lendwise/api-types";

/** POST /v1/loan-applications body: loan terms plus ApplicantDetails only (ADR 0006, 0007). */
export type SubmitApplicationBody = SubmitApplicationRequest;

/** POST /v1/loan-quotes body. */
export type QuoteRequestBody = QuoteRequest;

export interface OfferAcceptanceBody {
  quote_total_repayable: string;
  confirmation_text: string;
}

/** Error body shape. FastAPI request validation returns `detail` as an array instead. */
export interface ApiErrorBody {
  error?: string;
  /** `identity_incomplete`: what is still needed before identity can be submitted. */
  missing?: string[];
  /** `amount_above_limit`: the borrower's current limit, a decimal string. */
  limit?: string;
  detail?: string | Array<{ msg?: string; loc?: unknown[] }>;
}
