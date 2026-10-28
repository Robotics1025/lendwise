import { describe, expect, it } from "vitest";

import { aboveMonthlyCap, compareDecimal, draftFromTerms, validateTerms, type TermsDraft } from "./products";

const good: TermsDraft = { min_amount: "100,000", max_amount: "5000000", min_term_months: "1", max_term_months: "12", monthly_interest_rate: "2.5", interest_basis: "reducing", fees: [] };

describe("product terms", () => {
  it("compares decimals exactly", () => {
    expect(compareDecimal("2.8", "2.80")).toBe(0);
    expect(compareDecimal("2.8001", "2.8")).toBe(1);
    expect(compareDecimal("10", "9.9999")).toBe(1);
  });
  it("warns above the 2.8% cap (policy, so only a warning)", () => {
    expect(aboveMonthlyCap("2.8")).toBe(false);
    expect(aboveMonthlyCap("2.81")).toBe(true);
    expect(aboveMonthlyCap("abc")).toBe(false);
    expect(validateTerms({ ...good, monthly_interest_rate: "3.5" }).terms).not.toBeNull();
  });
  it("normalises amounts and builds the backend body", () => {
    expect(validateTerms(good).terms).toEqual({
      currency: "UGX",
      min_amount: "100000",
      max_amount: "5000000",
      min_term_months: 1,
      max_term_months: 12,
      monthly_interest_rate: "2.5",
      interest_basis: "reducing",
      fees: [],
      repayment_frequency: "monthly",
    });
  });
  it("rejects bad ranges and fields", () => {
    const { errors } = validateTerms({ ...good, min_amount: "6000000", min_term_months: "0", monthly_interest_rate: "2.55555", fees: [{ name: "", kind: "fixed", value: "x" }] });
    expect(Object.keys(errors).sort()).toEqual(["fee-0", "max_amount", "min_term_months", "monthly_interest_rate"]);
  });
  it("prefills from existing terms", () => {
    expect(draftFromTerms({ currency: "UGX", min_amount: "100000.00", max_amount: "5000000", min_term_months: 1, max_term_months: 6, monthly_interest_rate: "2.5", annual_interest_rate: "30", interest_basis: "flat", repayment_frequency: "monthly", fees: [] }).min_amount).toBe("100000");
  });
});
