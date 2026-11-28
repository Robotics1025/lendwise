import { describe, expect, it } from "vitest";

import { limitPolicy } from "@/test/fixtures";

import { compareAmount, draftFromPolicy, isSeedPlaceholder, sortPolicies, validateAdjustment, validatePolicy, type PolicyDraft } from "./limits";

/** A full draft: every level at 2.5% a month, no fee, smallest loan 50,000 (test data). */
function d(over: Partial<PolicyDraft> & { levels?: string[] }): PolicyDraft {
  const levels = over.levels ?? ["100000"];
  return { levels, rates: levels.map(() => "2.5"), fees: levels.map(() => "0"), lateFees: levels.map(() => "2"), start_level: "1", default_after_days: "30", min_amount: "50000", ...over };
}

describe("limit policy drafts", () => {
  it("builds the backend body with 1-based levels", () => {
    expect(validatePolicy(d({ levels: ["100,000", "200000"] })).terms).toEqual({
      levels: [
        { level: 1, limit: "100000", monthly_interest_rate: "2.5", fee_percent: "0", late_fee_percent: "2" },
        { level: 2, limit: "200000", monthly_interest_rate: "2.5", fee_percent: "0", late_fee_percent: "2" },
      ],
      start_level: 1,
      default_after_days: 30,
      min_amount: "50000",
    });
  });

  it("requires ascending positive levels, a start level in range and 1-365 days", () => {
    const { errors } = validatePolicy(d({ levels: ["200000", "100000", "x"], start_level: "4", default_after_days: "0" }));
    expect(errors["level-2"]).toMatch(/whole amount/);
    expect(errors.start_level).toBe("Choose a start level from 1 to 3.");
    expect(errors.default_after_days).toBe("Enter 1 to 365 days.");
    expect(validatePolicy(d({ levels: ["200000", "100000"] })).errors["level-1"]).toBe("Each level must be higher than the one before.");
    expect(validatePolicy(d({ levels: ["0"] })).errors["level-0"]).toMatch(/more than 0/);
    expect(validatePolicy(d({ levels: [] })).errors.levels).toBe("Add at least one level.");
  });

  it("needs a rate within the legal cap, a fee and the smallest loan", () => {
    const { errors } = validatePolicy(d({ levels: ["100000", "200000"], rates: ["3", "x"], fees: ["31", ""], min_amount: "150000" }));
    expect(errors["rate-0"]).toMatch(/2.8%/);
    expect(errors["rate-1"]).toMatch(/percent/);
    expect(errors["fee-0"]).toMatch(/30%/);
    expect(errors["fee-1"]).toMatch(/0 for none/);
    expect(errors.min_amount).toMatch(/level 1/);
  });

  it("prefills from an existing policy", () => {
    expect(draftFromPolicy(limitPolicy())).toEqual({
      levels: ["100000", "200000", "400000", "700000", "1000000", "2000000"],
      rates: ["2.5", "2.5", "2.5", "2.5", "2.5", "2.5"],
      fees: ["0", "0", "0", "0", "0", "0"],
      lateFees: ["0", "0", "0", "0", "0", "0"],
      min_amount: "50000",
      start_level: "1",
      default_after_days: "30",
    });
    expect(draftFromPolicy(null).levels).toEqual([""]);
  });

  it("marks the system-seeded policy as a placeholder", () => {
    expect(isSeedPlaceholder(limitPolicy())).toBe(true);
    expect(isSeedPlaceholder(limitPolicy({ author_id: "staff-pm" }))).toBe(false);
  });

  it("sorts newest first and compares amounts exactly", () => {
    expect(sortPolicies([limitPolicy(), limitPolicy({ version: 3 }), limitPolicy({ version: 2 })]).map((p) => p.version)).toEqual([3, 2, 1]);
    expect(compareAmount("1000000", "400000.00")).toBe(1);
    expect(compareAmount("400000", "400000")).toBe(0);
  });
});

describe("manual adjustments", () => {
  it("needs a whole amount and a 5-500 character reason", () => {
    expect(validateAdjustment({ limit: "500,000", reason: "  Payslips checked  " })).toEqual({ errors: {}, body: { limit: "500000", reason: "Payslips checked" } });
    expect(validateAdjustment({ limit: "0", reason: "Fraud review" }).body).toEqual({ limit: "0", reason: "Fraud review" });
    const bad = validateAdjustment({ limit: "-5", reason: "abcd" });
    expect(Object.keys(bad.errors).sort()).toEqual(["limit", "reason"]);
    expect(validateAdjustment({ limit: "1", reason: "x".repeat(501) }).errors.reason).toMatch(/500 characters or fewer/);
  });
});
