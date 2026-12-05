/**
 * Browser-side calls for the loan book, payments, collections, customers and audit log. Like
 * `client-api.ts`, these talk only to this app's /api proxy routes; the proxy adds the staff token.
 */
import type { AuditLogEntry, CollectionItem, Customer, CustomerSummary, OffsetPage, Page, StaffDataRequest } from "@lendwise/api-types";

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

/** Admins: send a held payout, or retry a failed one under a new reference. */
export function releasePayout(id: string, idempotencyKey: string): Promise<ApiResult<LoanView>> {
  return request(`/api/loans/${enc(id)}/payout`, post(idempotencyKey));
}

/** Admins: ask the provider again about the loan's open payments (never a new reference). */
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

// --- Collections follow-up (ADR 0031) -----------------------------------------------------

export type FollowUpChannel = "call" | "sms" | "visit" | "note";
export type FollowUpOutcome = "reached" | "no_answer" | "wrong_number" | "phone_off";
export type FollowUpReason = "no_money" | "waiting_for_income" | "forgot" | "sick_or_emergency" | "payment_problem" | "disputes_loan" | "refuses" | "other";

export interface PromiseView {
  amount: string;
  currency: string;
  by: string;
  made_at: string;
  state: "waiting" | "kept" | "broken";
  paid_since: string;
}

export interface FollowUpView {
  id: string;
  loan_id: string;
  author_id: string;
  author_name: string | null;
  at: string;
  channel: FollowUpChannel;
  outcome: FollowUpOutcome | null;
  reason: FollowUpReason | null;
  note: string;
  promise: PromiseView | null;
}

export interface LoanFollowUpView {
  loan_id: string;
  promise: PromiseView | null;
  items: FollowUpView[];
}

export interface FollowUpSummary {
  loan_id: string;
  last_at: string | null;
  last_channel: FollowUpChannel | null;
  last_outcome: FollowUpOutcome | null;
  promise: PromiseView | null;
}

export interface RecordFollowUp {
  channel: FollowUpChannel;
  outcome?: FollowUpOutcome | null;
  reason?: FollowUpReason | null;
  note?: string;
  promise_amount?: string | null;
  promise_by?: string | null;
}

function write(method: "POST" | "PUT", body: unknown, idempotencyKey: string): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  };
}

export function getFollowUps(loanId: string): Promise<ApiResult<LoanFollowUpView>> {
  return request(`/api/loans/${enc(loanId)}/follow-ups`);
}

export function recordFollowUp(loanId: string, body: RecordFollowUp, idempotencyKey: string): Promise<ApiResult<LoanFollowUpView>> {
  return request(`/api/loans/${enc(loanId)}/follow-ups`, write("POST", body, idempotencyKey));
}

export function getFollowUpSummaries(loanIds: string[]): Promise<ApiResult<FollowUpSummary[]>> {
  const query = new URLSearchParams();
  for (const id of loanIds.slice(0, 200)) query.append("loan_id", id);
  return request(`/api/follow-ups?${query}`);
}

/** Admins: close a data-rights request; the note is shown to the borrower. */
export function decideDataRequest(id: string, body: { outcome: "completed" | "refused"; note: string }, idempotencyKey: string): Promise<ApiResult<StaffDataRequest>> {
  return request(`/api/data-requests/${enc(id)}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  });
}

export type ActivationOutcome = "contacted" | "no_answer" | "needs_help" | "declined";
export type ActivationFollowUp = { customer_id: string; outcome: ActivationOutcome; recorded_at: string; recorded_by: string };

export function listActivationFollowUps(): Promise<ApiResult<{ items: ActivationFollowUp[] }>> {
  return request("/api/customers/activation-follow-ups");
}

export function recordActivationFollowUp(customerId: string, outcome: ActivationOutcome): Promise<ApiResult<ActivationFollowUp>> {
  return request(`/api/customers/${enc(customerId)}/activation-follow-up`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ outcome }),
  });
}

export type MessageChannel = "sms" | "push";
export type StaffMessage = { borrower_id: string; kind: string; channel: MessageChannel; status: "sending" | "sent" | "failed" | "skipped"; detail: string; sent_at: string };

export function listStaffMessages(): Promise<ApiResult<{ items: StaffMessage[]; next_cursor: string | null }>> {
  return request("/api/notifications/log?kind=staff_message&limit=100");
}

export type SkipReason = "not_found" | "no_phone" | "no_app" | "push_turned_off" | "no_marketing_consent" | "already_sent";
export type StaffSendResult = { items: StaffMessage[]; sent: number; failed: number; skipped: { borrower_id: string; reason: SkipReason }[] };

export function sendStaffMessage(
  body: { borrower_ids: string[]; channel: MessageChannel; title: string; text: string; purpose: "service" | "promotion" },
  idempotencyKey: string,
): Promise<ApiResult<StaffSendResult>> {
  return request("/api/notifications/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body),
  });
}
