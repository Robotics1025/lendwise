/**
 * Browser-side calls for the loan book, payments, collections, customers and audit log. Like
 * `client-api.ts`, these talk only to this app's /api proxy routes; the proxy adds the staff token.
 */
import type {
  AuditLogEntry,
  CollectionItem,
  Customer,
  CustomerSummary,
  OffsetPage,
  Page,
  StaffDataRequest,
} from "@lendwise/api-types";

import { request, type ApiResult } from "./client-api";
import type { LoanDetailView, LoanView, PaymentKind, PaymentStatus, StaffPaymentView } from "./servicing";

const enc = encodeURIComponent;

function post(idempotencyKey: string): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: "{}",
  };
}

// --- Loans --------------------------------------------------------------------------------

/** Newest first; the backend has no paging for loans, only `limit` (1-200). */
export function listLoans(q: { status?: string; borrowerId?: string; limit?: number } = {}): Promise<ApiResult<LoanView[]>> {
  const query = new URLSearchParams();
  if (q.status) query.set("status", q.status);
  if (q.borrowerId) query.set("borrower_id", q.borrowerId);
  query.set("limit", String(q.limit ?? 200));
  return request(`/api/loans?${query}`);
}

export function getLoan(id: string): Promise<ApiResult<LoanDetailView>> {
  return request(`/api/loans/${enc(id)}`);
}

/** Operations: send a held payout, or retry a failed one under a new reference. */
export function releasePayout(id: string, idempotencyKey: string): Promise<ApiResult<LoanView>> {
  return request(`/api/loans/${enc(id)}/payout`, post(idempotencyKey));
}

/** Operations: ask the provider again about the loan's open payments (never a new reference). */
export function reconcilePayment(loanId: string, paymentId: string, idempotencyKey: string): Promise<ApiResult<LoanDetailView>> {
  return request(`/api/loans/${enc(loanId)}/payments/${enc(paymentId)}/reconcile`, post(idempotencyKey));
}

// --- Payments and collections -------------------------------------------------------------

export function listPayments(q: { status?: PaymentStatus | ""; kind?: PaymentKind | ""; offset?: number; limit?: number } = {}): Promise<ApiResult<OffsetPage<StaffPaymentView>>> {
  const query = new URLSearchParams();
  if (q.status) query.set("status", q.status);
  if (q.kind) query.set("kind", q.kind);
  query.set("limit", String(q.limit ?? 50));
  if (q.offset) query.set("offset", String(q.offset));
  return request(`/api/payments?${query}`);
}

export function listCollections(offset = 0, limit = 50): Promise<ApiResult<OffsetPage<CollectionItem>>> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (offset) query.set("offset", String(offset));
  return request(`/api/collections?${query}`);
}

// --- Customers ----------------------------------------------------------------------------

export function listCustomers(q: { query?: string; cursor?: string | null; limit?: number } = {}): Promise<ApiResult<Page<CustomerSummary>>> {
  const query = new URLSearchParams();
  if (q.query) query.set("query", q.query);
  if (q.cursor) query.set("cursor", q.cursor);
  query.set("limit", String(q.limit ?? 20));
  return request(`/api/customers?${query}`);
}

export function getCustomer(id: string): Promise<ApiResult<Customer>> {
  return request(`/api/customers/${enc(id)}`);
}

/** Every data-rights request (the API has no borrower filter); soonest due first. */
export function listDataRequests(limit = 200): Promise<ApiResult<StaffDataRequest[]>> {
  return request(`/api/data-requests?limit=${limit}`);
}

// --- Audit log ----------------------------------------------------------------------------

export function listAuditLog(q: { accountId?: string; cursor?: string | null; limit?: number } = {}): Promise<ApiResult<Page<AuditLogEntry>>> {
  const query = new URLSearchParams();
  if (q.accountId) query.set("account_id", q.accountId);
  if (q.cursor) query.set("cursor", q.cursor);
  query.set("limit", String(q.limit ?? 50));
  return request(`/api/audit-log?${query}`);
}
