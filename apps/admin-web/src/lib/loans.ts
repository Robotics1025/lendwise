/**
 * Plain words and URL state for the Loans area (All loans, Payments, Late payers). The backend
 * values stay in `servicing.ts`; this file only says them the way staff read them
 * (docs/design/admin-redesign-plan.md, "Plain language").
 */
import type { StatusTone } from "@/components/app/StatusBadge";

import { daysLabel, isOverdue, LOAN_FILTERS, methodOf, type LoanFilter, type LoanView, type OverdueBucket, type PaymentKind, type PaymentMethodKind, type StaffPaymentView } from "./servicing";

/** The three lists on /loans, in tab order. */
export const LOANS_TABS = ["all", "payments", "late"] as const;
export type LoansTab = (typeof LOANS_TABS)[number];
export const LOANS_TAB_LABELS: Record<LoansTab, string> = { all: "All loans", payments: "Payments", late: "Late payers" };

/** The status filter of All loans. "Late" is an active loan with days overdue (not a backend status). */
export const LOAN_FILTER_WORDS: Record<LoanFilter, string> = {
  all: "All",
  awaiting_payout: "Money being sent",
  payout_failed: "Money not sent",
  active: "Repaying",
  overdue: "Late",
  repaid: "Paid off",
};

export const LOAN_FILTER_OPTIONS = LOAN_FILTERS.filter((f) => f !== "all").map((f) => ({ value: f, label: LOAN_FILTER_WORDS[f] }));

/** The status pill of a loan: "Late, 9 days" for an active loan behind on payments. */
export function loanStatus(loan: Pick<LoanView, "status" | "days_overdue">): { label: string; tone: StatusTone } {
  if (isOverdue(loan)) return { label: `Late, ${daysLabel(loan.days_overdue)}`, tone: "danger" };
  switch (loan.status) {
    case "awaiting_payout":
      return { label: "Money being sent", tone: "info" };
    case "payout_failed":
      return { label: "Money not sent", tone: "danger" };
    case "active":
      return { label: "Repaying", tone: "success" };
    case "repaid":
      return { label: "Paid off", tone: "neutral" };
    default:
      return { label: String(loan.status).replaceAll("_", " "), tone: "neutral" };
  }
}

export const KIND_WORDS: Record<PaymentKind, string> = { payout: "Loan paid out", repayment: "Repayment" };
export const METHOD_WORDS: Record<PaymentMethodKind, string> = { mobile_money: "Mobile money", card: "Card" };

/**
 * The number a payment used: where a payout went, or the mobile money number a repayment came
 * from. Cards have no number.
 */
export function paymentNumber(p: Pick<StaffPaymentView, "kind" | "msisdn" | "method"> & { pay_from?: string | null }, payTo?: string | null): string | null {
  if (p.kind === "payout") return p.msisdn || payTo || null;
  if (methodOf(p) === "card") return null;
  return p.pay_from || p.msisdn || null;
}

/** "Mobile money from **********111", "Card", "Mobile money to **********456". */
export function paymentMethodLine(p: Pick<StaffPaymentView, "kind" | "msisdn" | "method"> & { pay_from?: string | null }, payTo?: string | null): string {
  const method = METHOD_WORDS[methodOf(p)];
  const number = paymentNumber(p, payTo);
  if (!number) return method;
  return `${method} ${p.kind === "payout" ? "to" : "from"} ${number}`;
}

export const BUCKET_WORDS: Record<OverdueBucket, string> = { "1-7": "1 to 7 days", "8-30": "8 to 30 days", "31+": "More than 30 days" };
export const BUCKET_TONE: Record<OverdueBucket, StatusTone> = { "1-7": "warning", "8-30": "danger", "31+": "danger" };

/** "9 days late". */
export function lateLabel(days: number): string {
  return `${daysLabel(days)} late`;
}

/** The address of a Loans view; "all" and empty values are left out. */
export function loansHref(view: { tab: LoansTab; status?: LoanFilter; kind?: PaymentKind | "" }): string {
  const q = new URLSearchParams();
  if (view.tab !== "all") q.set("tab", view.tab);
  if (view.tab === "all" && view.status && view.status !== "all") q.set("status", view.status);
  if (view.tab === "payments" && view.kind) q.set("kind", view.kind);
  const s = q.toString();
  return s ? `/loans?${s}` : "/loans";
}

/** "salary-advance" → "Salary advance". */
/** The level whose price a loan uses ("level-3" → "Level 3", ADR 0032); older loans say "Loan". */
export function productName(id: string): string {
  const level = /^level-(\d+)$/.exec(id);
  return level ? `Level ${level[1]}` : "Loan";
}
