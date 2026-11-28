/**
 * Loan book, payments, collections, customers and the audit log (docs/api/mvp-contract.md, "Loans",
 * "Staff reads of the loan book", "Customers and audit log").
 *
 * `@lendwise/api-types` predates ADR 0015 and ADR 0017, so the fields those added (`method`,
 * `reason`, `pay_from`, `checkout_url`) are mirrored here.
 * The console only displays these figures: every amount is the backend's decimal string.
 */
import type { CollectionItem, Loan, LoanPayment, LoanStatus, OverdueBucket, PaymentKind, PaymentStatus, Role, StaffPayment } from "@lendwise/api-types";

import { hasAny } from "./roles";

export type PaymentMethodKind = "mobile_money" | "card";

/** `Loan.payments[]` item with the ADR 0015/0017 fields. */
export interface LoanPaymentView extends LoanPayment {
  method?: PaymentMethodKind;
  /** The `+256…` number a mobile money repayment came from; null for payouts and cards. */
  pay_from?: string | null;
  /** The provider's hosted card page (card payments only). */
  checkout_url?: string | null;
}

export interface LoanView extends Omit<Loan, "payments"> {
  /** Late fees charged so far and the loan's late fee in percent (ADR 0033); absent on older APIs. */
  late_fees?: string;
  late_fee_percent?: string;
  payments: LoanPaymentView[];
}

/** `GET /v1/payments` item and `LoanDetail.payments[]` with the ADR 0017 fields. */
export interface StaffPaymentView extends StaffPayment {
  method?: PaymentMethodKind;
  /** Why it failed when known: "checkout expired", "checkout refused", "amount mismatch"… */
  reason?: string | null;
}

export interface LoanDetailView {
  loan: LoanView;
  payments: StaffPaymentView[];
  journal: { id: string; posted_at: string; memo: string; currency: string; lines: { account: string; debit: string; credit: string }[] }[];
}

export type { CollectionItem, OverdueBucket, PaymentKind, PaymentStatus };

// --- Who may do what (mirrors the backend role sets; the backend still enforces every rule) ----

/** `LOAN_READERS` in servicing: loans, payments, collections, portfolio. */
export const LOAN_READERS: readonly Role[] = ["loan_officer", "credit_manager", "operations", "auditor"];
/** `PAYOUT_RELEASERS`: send a held payout or retry a failed one. */
export const PAYOUT_RELEASERS: readonly Role[] = ["operations"];
/** `RECONCILERS`: ask the provider again about a loan's open payments. */
export const RECONCILERS: readonly Role[] = ["operations"];
/** `CUSTOMER_READERS` in identity. */
export const CUSTOMER_READERS: readonly Role[] = ["loan_officer", "credit_manager", "operations", "auditor"];
/** `AUDIT_READERS` in identity. */
export const AUDIT_READERS: readonly Role[] = ["auditor", "admin", "credit_manager"];
/** `GET /v1/data-requests` readers (privacy, ADR 0013). */
export const DATA_REQUEST_READERS: readonly Role[] = ["admin", "operations", "auditor"];

export const canReadLoans = (roles: readonly Role[]) => hasAny(roles, LOAN_READERS);
export const canReleasePayouts = (roles: readonly Role[]) => hasAny(roles, PAYOUT_RELEASERS);
export const canReconcile = (roles: readonly Role[]) => hasAny(roles, RECONCILERS);
export const canReadCustomers = (roles: readonly Role[]) => hasAny(roles, CUSTOMER_READERS);
export const canReadAuditLog = (roles: readonly Role[]) => hasAny(roles, AUDIT_READERS);
export const canReadDataRequests = (roles: readonly Role[]) => hasAny(roles, DATA_REQUEST_READERS);
/** Full mobile money numbers are shown only to operations; everyone else sees `*********456`. */
export const seesFullNumbers = (roles: readonly Role[]) => roles.includes("operations");

// --- Loans --------------------------------------------------------------------------------

/** "overdue" is not a backend status: it is an active loan with `days_overdue > 0`. */
export const LOAN_FILTERS = ["all", "awaiting_payout", "payout_failed", "active", "overdue", "repaid"] as const;
export type LoanFilter = (typeof LOAN_FILTERS)[number];

export const LOAN_FILTER_LABELS: Record<LoanFilter, string> = {
  all: "All loans",
  awaiting_payout: "Awaiting payout",
  payout_failed: "Payout failed",
  active: "Active",
  overdue: "Overdue",
  repaid: "Repaid",
};

export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  awaiting_payout: "Awaiting payout",
  payout_failed: "Payout failed",
  active: "Active",
  repaid: "Repaid",
};

/** The backend `status` query for a filter. */
export function loanStatusQuery(filter: LoanFilter): LoanStatus | undefined {
  if (filter === "all") return undefined;
  if (filter === "overdue") return "active";
  return filter;
}

export function isOverdue(loan: Pick<Loan, "status" | "days_overdue">): boolean {
  return loan.status === "active" && loan.days_overdue > 0;
}

export function matchesLoanFilter(loan: LoanView, filter: LoanFilter): boolean {
  if (filter === "all") return true;
  if (filter === "overdue") return isOverdue(loan);
  return loan.status === filter;
}

/** Whether the search text matches the loan reference or the borrower id (case-insensitive). */
export function matchesReference(loan: Pick<Loan, "id" | "borrower_id">, text: string): boolean {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  return loan.id.toLowerCase().includes(q) || loan.borrower_id.toLowerCase().includes(q);
}

/** "Release payout" for a held payout, "Retry payout" after a failure, or nothing. */
export function payoutAction(loan: Pick<Loan, "status" | "payout_status">): "release" | "retry" | null {
  if (loan.status === "payout_failed") return "retry";
  if (loan.status === "awaiting_payout" && loan.payout_status === "held") return "release";
  return null;
}

/**
 * Payments still waiting on the provider. Reconcile only asks again; it is offered for `pending`
 * and `unknown` (a timeout). A `held` payout was never sent: release it instead.
 */
export function isOpenPayment(status: PaymentStatus): boolean {
  return status === "pending" || status === "unknown";
}

// --- Payments -----------------------------------------------------------------------------

export const PAYMENT_STATUSES: readonly PaymentStatus[] = ["held", "pending", "succeeded", "failed", "unknown"];
export const PAYMENT_KINDS: readonly PaymentKind[] = ["payout", "repayment"];
export const PAYMENT_METHODS: readonly PaymentMethodKind[] = ["mobile_money", "card"];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  held: "Held",
  pending: "Waiting on provider",
  succeeded: "Succeeded",
  failed: "Failed",
  unknown: "Unknown, check again",
};

export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = { payout: "Payout", repayment: "Repayment" };
export const METHOD_LABELS: Record<PaymentMethodKind, string> = { mobile_money: "Mobile money", card: "Card" };

export function methodOf(payment: { method?: PaymentMethodKind | null }): PaymentMethodKind {
  return payment.method === "card" ? "card" : "mobile_money";
}

/** Staff wording for the backend's failure reasons (ADR 0017). Unknown reasons are shown as sent. */
export function reasonText(reason: string | null | undefined): string | null {
  if (!reason) return null;
  const known: Record<string, string> = {
    "checkout expired": "Card checkout expired (unpaid after 30 minutes)",
    "checkout refused": "Card declined at checkout",
    "card payments unavailable": "Card payments were unavailable",
    "amount mismatch": "Provider reported a different amount or currency; nothing was credited",
  };
  return known[reason] ?? reason;
}

// --- Collections --------------------------------------------------------------------------

export const BUCKETS: readonly OverdueBucket[] = ["1-7", "8-30", "31+"];
export const BUCKET_LABELS: Record<OverdueBucket, string> = { "1-7": "1–7 days", "8-30": "8–30 days", "31+": "31+ days" };

export function bucketOf(daysOverdue: number): OverdueBucket | null {
  if (daysOverdue >= 31) return "31+";
  if (daysOverdue >= 8) return "8-30";
  if (daysOverdue >= 1) return "1-7";
  return null;
}

// --- Shared -------------------------------------------------------------------------------

/** Short form of a long id for tables ("3f2a…91c0"); the full id stays in the link and title. */
export function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string): boolean {
  return UUID.test(value.trim());
}

/** "3 days", "1 day". */
export function daysLabel(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}
