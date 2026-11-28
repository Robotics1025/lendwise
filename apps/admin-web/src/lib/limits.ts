/**
 * Levels: each level's limit and price (docs/api/mvp-contract.md; ADR 0007, ADR 0032).
 * Client-side checks mirror the contract so staff see problems next to the field; the backend
 * validates authoritatively. Amounts stay decimal strings and are only compared, never computed.
 */
import type { LimitChange, LimitPolicyTerms, LimitPolicyView } from "@lendwise/api-types";

/** The body fields of POST /v1/limit-policies and PATCH /v1/limit-policies/{version}. */
export const POLICY_FIELDS = ["levels", "start_level", "default_after_days", "min_amount"] as const;

/** Legal cap on the monthly interest rate (Tier 4 money lenders); the backend checks it too. */
export const MONTHLY_CAP = "2.8";
export const FEE_CAP = "30";
const PERCENT = /^\d{1,3}(\.\d{1,4})?$/;

function percentAbove(value: string, cap: string): boolean {
  return Number(value) > Number(cap);
}

export const REASON_MIN = 5;
export const REASON_MAX = 500;
const AMOUNT = /^\d{1,18}$/;

const digits = (raw: string) => raw.replace(/[\s,]/g, "").replace(/^0+(?=\d)/, "");

/** Exact comparison of whole-number decimal strings: -1, 0 or 1. */
export function compareAmount(a: string, b: string): number {
  if (typeof a !== "string" || typeof b !== "string") return 0;
  const x = BigInt(digits(a.replace(/\.0+$/, "")) || "0");
  const y = BigInt(digits(b.replace(/\.0+$/, "")) || "0");
  return x === y ? 0 : x < y ? -1 : 1;
}

// --- Policy drafts ----------------------------------------------------------------------

export interface PolicyDraft {
  /** One entry per level, in order; level numbers are the 1-based positions. */
  levels: string[];
  /** Monthly interest (percent) and fee (percent of the amount), one per level (ADR 0032). */
  rates: string[];
  fees: string[];
  /** Late fee: percent of a missed weekly payment, charged once (ADR 0033). */
  lateFees: string[];
  start_level: string;
  default_after_days: string;
  /** The smallest loan anyone may take (UGX). */
  min_amount: string;
}

export type PolicyErrors = Partial<Record<"levels" | "start_level" | "default_after_days" | "min_amount" | `level-${number}` | `rate-${number}` | `fee-${number}` | `late-${number}`, string>>;

const trimZeros = (v: string) => v.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");

export function draftFromPolicy(policy: LimitPolicyTerms | null): PolicyDraft {
  if (!policy) return { levels: [""], rates: [""], fees: ["0"], lateFees: ["2"], start_level: "1", default_after_days: "30", min_amount: "" };
  const sorted = [...policy.levels].sort((a, b) => a.level - b.level);
  return {
    levels: sorted.map((l) => l.limit.replace(/\.0+$/, "")),
    rates: sorted.map((l) => (l.monthly_interest_rate ? trimZeros(l.monthly_interest_rate) : "")),
    fees: sorted.map((l) => (l.fee_percent ? trimZeros(l.fee_percent) : "0")),
    lateFees: sorted.map((l) => (l.late_fee_percent ? trimZeros(l.late_fee_percent) : "0")),
    start_level: String(policy.start_level),
    default_after_days: String(policy.default_after_days),
    min_amount: policy.min_amount ? policy.min_amount.replace(/\.0+$/, "") : "",
  };
}

/** Add a level at the end (copying the last level's price), or remove level `i`. */
export function addLevel(d: PolicyDraft): PolicyDraft {
  return { ...d, levels: [...d.levels, ""], rates: [...d.rates, d.rates.at(-1) ?? ""], fees: [...d.fees, d.fees.at(-1) ?? "0"], lateFees: [...d.lateFees, d.lateFees.at(-1) ?? "2"] };
}
export function removeLevel(d: PolicyDraft, i: number): PolicyDraft {
  const drop = <T>(xs: T[]) => xs.filter((_, j) => j !== i);
  return { ...d, levels: drop(d.levels), rates: drop(d.rates), fees: drop(d.fees), lateFees: drop(d.lateFees) };
}

export function validatePolicy(draft: PolicyDraft): { errors: PolicyErrors; terms: LimitPolicyTerms | null } {
  const errors: PolicyErrors = {};
  if (draft.levels.length === 0) errors.levels = "Add at least one level.";
  const amounts = draft.levels.map(digits);
  amounts.forEach((a, i) => {
    if (!AMOUNT.test(a)) errors[`level-${i}`] = "Enter a whole amount in UGX, like 100000.";
    else if (BigInt(a) === BigInt(0)) errors[`level-${i}`] = "A level's limit must be more than 0.";
  });
  if (!amounts.some((_, i) => errors[`level-${i}`])) {
    for (let i = 1; i < amounts.length; i++) {
      if (BigInt(amounts[i]!) <= BigInt(amounts[i - 1]!)) {
        errors[`level-${i}`] = "Each level must be higher than the one before.";
      }
    }
  }
  draft.rates.forEach((raw, i) => {
    const r = raw.trim();
    if (!PERCENT.test(r)) errors[`rate-${i}`] = "Enter the monthly interest in percent, like 2.5.";
    else if (percentAbove(r, MONTHLY_CAP)) errors[`rate-${i}`] = `The law allows at most ${MONTHLY_CAP}% a month.`;
  });
  draft.fees.forEach((raw, i) => {
    const f = raw.trim();
    if (!PERCENT.test(f)) errors[`fee-${i}`] = "Enter the fee in percent, like 1.5 (0 for none).";
    else if (percentAbove(f, FEE_CAP)) errors[`fee-${i}`] = `A fee can be at most ${FEE_CAP}%.`;
  });
  draft.lateFees.forEach((raw, i) => {
    const f = raw.trim();
    if (!PERCENT.test(f)) errors[`late-${i}`] = "Enter the late fee in percent, like 2 (0 for none).";
    else if (percentAbove(f, FEE_CAP)) errors[`late-${i}`] = `A late fee can be at most ${FEE_CAP}%.`;
  });
  const minimum = digits(draft.min_amount);
  if (!AMOUNT.test(minimum) || BigInt(minimum) === BigInt(0)) errors.min_amount = "Enter the smallest loan as a whole amount in UGX, like 50000.";
  else if (AMOUNT.test(amounts[0] ?? "") && BigInt(minimum) > BigInt(amounts[0]!)) errors.min_amount = "The smallest loan cannot be more than level 1's limit.";
  const start = draft.start_level.trim();
  if (!/^\d{1,3}$/.test(start) || Number(start) < 1 || Number(start) > Math.max(1, draft.levels.length)) {
    errors.start_level = `Choose a start level from 1 to ${Math.max(1, draft.levels.length)}.`;
  }
  const days = draft.default_after_days.trim();
  if (!/^\d{1,3}$/.test(days) || Number(days) < 1 || Number(days) > 365) {
    errors.default_after_days = "Enter 1 to 365 days.";
  }
  if (Object.keys(errors).length > 0) return { errors, terms: null };
  return {
    errors,
    terms: {
      levels: amounts.map((limit, i) => ({
        level: i + 1,
        limit,
        monthly_interest_rate: draft.rates[i]!.trim(),
        fee_percent: draft.fees[i]!.trim(),
        late_fee_percent: (draft.lateFees[i] ?? "0").trim(),
      })),
      start_level: Number(start),
      default_after_days: Number(days),
      min_amount: minimum,
    },
  };
}

/** The backend seeds a PLACEHOLDER policy authored by this system actor (no flag field exists). */
export const SEED_AUTHOR = "system-seed";

export function isSeedPlaceholder(policy: Pick<LimitPolicyView, "author_id">): boolean {
  return policy.author_id === SEED_AUTHOR;
}

/** Newest version first. */
export function sortPolicies(policies: LimitPolicyView[]): LimitPolicyView[] {
  return [...policies].sort((a, b) => b.version - a.version);
}

// --- Manual adjustments -----------------------------------------------------------------

export interface AdjustmentDraft {
  limit: string;
  reason: string;
}
export type AdjustmentErrors = Partial<Record<keyof AdjustmentDraft, string>>;

export function validateAdjustment(draft: AdjustmentDraft): { errors: AdjustmentErrors; body: { limit: string; reason: string } | null } {
  const errors: AdjustmentErrors = {};
  const limit = digits(draft.limit);
  if (!AMOUNT.test(limit)) errors.limit = "Enter the new limit as a whole amount in UGX, like 500000 (0 or more).";
  const reason = draft.reason.trim();
  if (reason.length < REASON_MIN) errors.reason = `Give a reason of at least ${REASON_MIN} characters. It is kept in the audit log.`;
  else if (reason.length > REASON_MAX) errors.reason = `Keep the reason to ${REASON_MAX} characters or fewer.`;
  if (Object.keys(errors).length > 0) return { errors, body: null };
  return { errors, body: { limit, reason } };
}

// --- Display ----------------------------------------------------------------------------

export const CAUSE_LABELS: Record<LimitChange["cause"], string> = {
  policy_start: "Started on the policy",
  promotion: "Promoted after on-time repayment",
  hold: "Held after late repayment",
  demotion: "Dropped to the start level after default",
  manual: "Set manually",
  policy_change: "Policy changed",
};
