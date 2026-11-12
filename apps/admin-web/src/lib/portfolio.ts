/** Portfolio figures for the dashboard (docs/api/mvp-contract.md, "GET /v1/portfolio"). */
import type { Portfolio, PortfolioFigures, Role, StaffRole } from "@lendwise/api-types";

import { request, type ApiResult } from "./client-api";
import { money } from "./format";
import { hasAny } from "./roles";

/** The contract's readers of the loan book: loan officer, credit manager, operations, auditor. */
export const PORTFOLIO_READERS: readonly StaffRole[] = ["loan_officer", "credit_manager", "operations", "auditor"];

export const canReadPortfolio = (roles: readonly Role[]) => hasAny(roles, PORTFOLIO_READERS);

export function getPortfolio(): Promise<ApiResult<Portfolio>> {
  return request("/api/portfolio");
}

/** The figures to headline: UGX when present, otherwise the first currency. */
export function primaryFigures(portfolio: Portfolio): PortfolioFigures | null {
  return portfolio.currencies.find((c) => c.currency === "UGX") ?? portfolio.currencies[0] ?? null;
}

/** Loans waiting for money to go out, or whose payout failed: what operations should watch. */
export function payoutsToWatch(portfolio: Portfolio): number {
  const s: Partial<Portfolio["loans_by_status"]> = portfolio.loans_by_status ?? {};
  return (s.awaiting_payout ?? 0) + (s.payout_failed ?? 0);
}

/**
 * "UGX 1,200,000" via the shared formatter; other currencies as "KES 1,200,000.50", grouped from
 * the decimal string itself (no float arithmetic).
 */
export function moneyIn(amount: string, currency: string): string {
  if (currency === "UGX") return money(amount);
  const m = /^(-?)(\d+)(\.\d+)?$/.exec(amount.trim());
  if (!m) return `${currency} ${amount}`;
  return `${currency} ${m[1]}${m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${m[3] ?? ""}`;
}

/**
 * Display-only number for count-up animations. Money stays a decimal string everywhere else and
 * the final value is always printed from the string; this only drives the in-between frames.
 */
export function displayNumber(decimal: string | number | null | undefined): number {
  const n = typeof decimal === "number" ? decimal : Number(decimal);
  return Number.isFinite(n) ? n : 0;
}
