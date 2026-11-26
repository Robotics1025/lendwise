/**
 * Browser-side client. Talks ONLY to this app's /api proxy routes; the proxy adds the staff
 * bearer token server-side. The browser never calls the backend and never sees the token.
 */
import type {
  ActivityItem,
  ApplicationView,
  BorrowerLimitView,
  BorrowingLimit,
  CreateStaffRequest,
  LimitAdjustmentRequest,
  LimitPolicyTerms,
  LimitPolicyView,
  IdentityDecisionRequest,
  IdentityReview,
  IdentityStatus,
  OriginationMetrics,
  Page,
  ReasonCode,
  StaffMember,
  UpdateStaffRequest,
} from "@lendwise/api-types";

import type { ProductView, TermsInput, VersionView } from "./products";

export type ApiFailure = {
  ok: false;
  status: number;
  code: string;
  detail: string | null;
  message: string;
  /** `422 rate_above_cap`: the backend's configured monthly cap, e.g. "2.8". */
  cap?: string;
  /** `422 amount_above_limit`: the borrower's limit. */
  limit?: string;
};
export type ApiResult<T> = { ok: true; status: number; data: T } | ApiFailure;

interface ErrorBody {
  error?: unknown;
  detail?: unknown;
  cap?: unknown;
  limit?: unknown;
}

const FALLBACK: Record<number, string> = {
  0: "Could not reach the console server. Check your connection and try again.",
  400: "The request was not accepted.",
  401: "Your session has ended. Sign in again to continue.",
  403: "Your role does not allow this.",
  404: "We could not find that record.",
  409: "This conflicts with the record's current state.",
  422: "Some details were not accepted. Check the form.",
  502: "The lending service could not be reached. Try again shortly.",
  504: "The lending service is taking too long to answer. Try again.",
};

export function failure(status: number, body: ErrorBody | null): ApiFailure {
  const code =
    typeof body?.error === "string" ? body.error : status === 0 ? "network_error" : status === 422 ? "validation_error" : `http_${status}`;
  let detail: string | null = null;
  if (typeof body?.detail === "string") detail = body.detail;
  else if (Array.isArray(body?.detail)) {
    detail =
      (body.detail as { msg?: unknown }[])
        .map((d) => (typeof d?.msg === "string" ? d.msg : ""))
        .filter(Boolean)
        .join("; ") || null;
  }
  const message = FALLBACK[status] ?? (status >= 500 ? FALLBACK[502] : "Something went wrong. Try again.");
  const extra: { cap?: string; limit?: string } = {};
  if (typeof body?.cap === "string" || typeof body?.cap === "number") extra.cap = String(body.cap);
  if (typeof body?.limit === "string") extra.limit = body.limit;
  return { ok: false, status, code, detail, message, ...extra };
}

export async function request<T>(input: string, init?: RequestInit): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(input, { ...init, cache: "no-store", headers: { Accept: "application/json", ...(init?.headers ?? {}) } });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return failure(0, null);
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (response.ok) return { ok: true, status: response.status, data: body as T };
  return failure(response.status, body as ErrorBody | null);
}

function send(method: "POST" | "PATCH", body: unknown, idempotencyKey: string): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  };
}

const enc = encodeURIComponent;

// --- Applications -------------------------------------------------------------------------

export interface ApplicationQuery {
  status?: string;
  assignee?: string;
  cursor?: string | null;
  limit?: number;
}

export function listApplications(q: ApplicationQuery = {}): Promise<ApiResult<Page<ApplicationView>>> {
  const query = new URLSearchParams();
  if (q.status) query.set("status", q.status);
  if (q.assignee) query.set("assignee", q.assignee);
  if (q.cursor) query.set("cursor", q.cursor);
  query.set("limit", String(q.limit ?? 25));
  return request(`/api/applications?${query}`);
}

export function getApplication(id: string): Promise<ApiResult<ApplicationView>> {
  return request(`/api/applications/${enc(id)}`);
}

export function getActivity(id: string): Promise<ApiResult<ActivityItem[]>> {
  return request(`/api/applications/${enc(id)}/activity`);
}

export function getReasonCodes(): Promise<ApiResult<ReasonCode[]>> {
  return request("/api/reason-codes");
}

export interface DecisionBody {
  outcome: "approve" | "reject";
  reason_codes: string[];
  note: string;
}

export function submitDecision(id: string, body: DecisionBody, idempotencyKey: string): Promise<ApiResult<ApplicationView>> {
  return request(`/api/applications/${enc(id)}/decision`, send("POST", body, idempotencyKey));
}

export function assignApplication(id: string, assigneeId: string, idempotencyKey: string): Promise<ApiResult<ApplicationView>> {
  return request(`/api/applications/${enc(id)}/assignment`, send("POST", { assignee_id: assigneeId }, idempotencyKey));
}

/** One score from the credit bureau: CRB (lenders' records) or MNO (mobile money use). */
export interface BureauScore {
  source: string;
  score: string | null;
  band: string | null;
  rating: string | null;
  default_probability_percent: string | null;
  period: string | null;
  no_file: boolean;
  note: string | null;
}

export interface CreditCheck {
  status: "scored" | "no_file" | "unavailable";
  provider: string;
  checked_at: string;
  reference: string | null;
  open_loans: number | null;
  worst_days_in_arrears: number | null;
  note: string | null;
  scores: BureauScore[];
}

export interface CreditCheckResponse {
  enabled: boolean;
  check: CreditCheck | null;
}

export function getCreditCheck(id: string): Promise<ApiResult<CreditCheckResponse>> {
  return request(`/api/applications/${enc(id)}/credit-check`);
}

export function runCreditCheck(id: string, idempotencyKey: string): Promise<ApiResult<CreditCheckResponse>> {
  return request(`/api/applications/${enc(id)}/credit-check`, send("POST", {}, idempotencyKey));
}

export function getMetrics(): Promise<ApiResult<OriginationMetrics>> {
  return request("/api/origination/metrics");
}

// --- Identity reviews ---------------------------------------------------------------------

export function listIdentityReviews(status: IdentityStatus, cursor?: string | null): Promise<ApiResult<Page<IdentityReview>>> {
  const query = new URLSearchParams({ status, limit: "25" });
  if (cursor) query.set("cursor", cursor);
  return request(`/api/identity-reviews?${query}`);
}

export function getIdentityReview(accountId: string): Promise<ApiResult<IdentityReview>> {
  return request(`/api/identity-reviews/${enc(accountId)}`);
}

export function identityDocumentUrl(accountId: string, kind: string, attempt = 0): string {
  return `/api/identity-reviews/${enc(accountId)}/documents/${enc(kind)}${attempt ? `?attempt=${attempt}` : ""}`;
}

export function decideIdentity(accountId: string, body: IdentityDecisionRequest, idempotencyKey: string): Promise<ApiResult<IdentityReview>> {
  return request(`/api/identity-reviews/${enc(accountId)}/decision`, send("POST", body, idempotencyKey));
}

// --- Products -----------------------------------------------------------------------------

export function listProducts(): Promise<ApiResult<ProductView[]>> {
  return request("/api/loan-products");
}

export function getProduct(id: string): Promise<ApiResult<ProductView>> {
  return request(`/api/loan-products/${enc(id)}`);
}

export function draftProduct(id: string, terms: TermsInput, idempotencyKey: string): Promise<ApiResult<VersionView>> {
  return request(`/api/loan-products/${enc(id)}/drafts`, send("POST", terms, idempotencyKey));
}

export function reviseDraft(id: string, version: number, terms: TermsInput, idempotencyKey: string): Promise<ApiResult<VersionView>> {
  return request(`/api/loan-products/${enc(id)}/drafts/${version}`, send("PATCH", terms, idempotencyKey));
}

export function publishVersion(id: string, version: number, approvalReference: string, idempotencyKey: string): Promise<ApiResult<VersionView>> {
  return request(`/api/loan-products/${enc(id)}/versions/${version}/publication`, send("POST", { approval_reference: approvalReference }, idempotencyKey));
}

export function retireVersion(id: string, version: number, reason: string, idempotencyKey: string): Promise<ApiResult<VersionView>> {
  return request(`/api/loan-products/${enc(id)}/versions/${version}/retirement`, send("POST", { reason }, idempotencyKey));
}

// --- Staff --------------------------------------------------------------------------------

export function listStaff(cursor?: string | null): Promise<ApiResult<Page<StaffMember>>> {
  const query = new URLSearchParams({ limit: "50" });
  if (cursor) query.set("cursor", cursor);
  return request(`/api/staff?${query}`);
}

export function inviteStaff(body: CreateStaffRequest, idempotencyKey: string): Promise<ApiResult<StaffMember>> {
  return request("/api/staff", send("POST", body, idempotencyKey));
}

export function updateStaff(id: string, body: UpdateStaffRequest, idempotencyKey: string): Promise<ApiResult<StaffMember>> {
  return request(`/api/staff/${enc(id)}`, send("PATCH", body, idempotencyKey));
}

// --- Borrowing limits (ADR 0007) ------------------------------------------------------------

export function getBorrowerLimit(borrowerId: string): Promise<ApiResult<BorrowerLimitView>> {
  return request(`/api/borrowers/${enc(borrowerId)}/borrowing-limit`);
}

export function adjustBorrowerLimit(borrowerId: string, body: LimitAdjustmentRequest, idempotencyKey: string): Promise<ApiResult<BorrowingLimit>> {
  return request(`/api/borrowers/${enc(borrowerId)}/borrowing-limit/adjustments`, send("POST", body, idempotencyKey));
}

export function listLimitPolicies(): Promise<ApiResult<LimitPolicyView[]>> {
  return request("/api/limit-policies");
}

export function draftLimitPolicy(terms: LimitPolicyTerms, idempotencyKey: string): Promise<ApiResult<LimitPolicyView>> {
  return request("/api/limit-policies", send("POST", terms, idempotencyKey));
}

export function reviseLimitPolicy(version: number, terms: LimitPolicyTerms, idempotencyKey: string): Promise<ApiResult<LimitPolicyView>> {
  return request(`/api/limit-policies/${version}`, send("PATCH", terms, idempotencyKey));
}

export function publishLimitPolicy(version: number, idempotencyKey: string): Promise<ApiResult<LimitPolicyView>> {
  return request(`/api/limit-policies/${version}/publication`, send("POST", {}, idempotencyKey));
}
