import { describe, expect, it } from "vitest";

import { limitPolicy } from "@/test/fixtures";

import { compareAmount, draftFromPolicy, isSeedPlaceholder, sortPolicies, validateAdjustment, validatePolicy } from "./limits";

describe("limit policy drafts", () => {
  it("builds the backend body with 1-based levels", () => {
    expect(validatePolicy({ levels: ["100,000", "200000"], start_level: "1", default_after_days: "30" }).terms).toEqual({
      levels: [
        { level: 1, limit: "100000" },
        { level: 2, limit: "200000" },
      ],
      start_level: 1,
      default_after_days: 30,
    });
  });

  it("requires ascending positive levels, a start level in range and 1-365 days", () => {
    const { errors } = validatePolicy({ levels: ["200000", "100000", "x"], start_level: "4", default_after_days: "0" });
    expect(errors["level-2"]).toMatch(/whole amount/);
    expect(errors.start_level).toBe("Choose a start level from 1 to 3.");
    expect(errors.default_after_days).toBe("Enter 1 to 365 days.");
    expect(validatePolicy({ levels: ["200000", "100000"], start_level: "1", default_after_days: "30" }).errors["level-1"]).toBe(
      "Each level must be higher than the one before.",
    );
    expect(validatePolicy({ levels: ["0"], start_level: "1", default_after_days: "30" }).errors["level-0"]).toMatch(/more than 0/);
    expect(validatePolicy({ levels: [], start_level: "1", default_after_days: "30" }).errors.levels).toBe("Add at least one level.");
  });

  it("prefills from an existing policy", () => {
    expect(draftFromPolicy(limitPolicy())).toEqual({
      levels: ["100000", "200000", "400000", "700000", "1000000", "2000000"],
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
