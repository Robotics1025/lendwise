import { describe, expect, it } from "vitest";

import { aboveMonthlyCap, addTerm, compareDecimal, draftFromTerms, parseTerm, repaymentLabel, validateTerms, type TermsDraft } from "./products";

const good: TermsDraft = {
  min_amount: "100,000",
  max_amount: "5000000",
  term_unit: "month",
  allowed_terms: [1],
  repayment_style: "monthly_instalments",
  monthly_interest_rate: "2.5",
  interest_basis: "reducing",
  fees: [],
};

describe("product terms", () => {
  it("compares decimals exactly", () => {
    expect(compareDecimal("2.8", "2.80")).toBe(0);
    expect(compareDecimal("2.8001", "2.8")).toBe(1);
    expect(compareDecimal("10", "9.9999")).toBe(1);
  });
  it("warns above the 2.8% cap while drafting (publication is refused by the backend)", () => {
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
      term_unit: "month",
      allowed_terms: [1],
      repayment_style: "monthly_instalments",
      monthly_interest_rate: "2.5",
      interest_basis: "reducing",
      fees: [],
    });
  });
  it("rejects bad ranges and fields", () => {
    const { errors } = validateTerms({ ...good, min_amount: "6000000", allowed_terms: [], monthly_interest_rate: "2.55555", fees: [{ name: "", kind: "fixed", value: "x" }] });
    expect(Object.keys(errors).sort()).toEqual(["allowed_terms", "fee-0", "max_amount", "monthly_interest_rate"]);
  });
  it("prefills from existing terms", () => {
    expect(draftFromTerms({ currency: "UGX", min_amount: "100000.00", max_amount: "5000000", term_unit: "day", allowed_terms: [7, 14], repayment_style: "single", monthly_interest_rate: "2.5", annual_interest_rate: "30", interest_basis: "flat", fees: [] })).toMatchObject({ min_amount: "100000", term_unit: "day", allowed_terms: [7, 14], repayment_style: "single" });
  });
  it("day products: terms in days, one payment only", () => {
    const day: TermsDraft = { ...good, term_unit: "day", allowed_terms: [30, 7, 14], repayment_style: "single", interest_basis: "flat" };
    expect(validateTerms(day).terms).toMatchObject({ term_unit: "day", allowed_terms: [7, 14, 30], repayment_style: "single" });
    expect(validateTerms({ ...day, repayment_style: "weekly_instalments" }).terms).toMatchObject({ repayment_style: "weekly_instalments" });
    expect(validateTerms({ ...day, repayment_style: "monthly_instalments" }).errors.repayment_style).toBe("Day products are repaid in one payment or weekly.");
    expect(validateTerms({ ...day, allowed_terms: [61] }).errors.allowed_terms).toBe("Each term must be a whole number from 7 to 30.");
    expect(validateTerms({ ...day, interest_basis: "reducing" }).errors.interest_basis).toBe("Day products use flat interest.");
    expect(validateTerms({ ...good, repayment_style: "single" }).errors.repayment_style).toBe("Month products are repaid in monthly instalments.");
  });
  it("chips editor helpers parse and keep terms unique and ascending", () => {
    expect(parseTerm(" 14 ", "day")).toEqual({ term: 14 });
    expect(parseTerm("0", "day")).toEqual({ error: "Enter a whole number of days from 7 to 30." });
    expect(parseTerm("1.5", "month")).toEqual({ error: "Enter a whole number of months from 1 to 1." });
    expect(addTerm([30, 7], 14)).toEqual([7, 14, 30]);
    expect(addTerm([7, 14], 7)).toEqual([7, 14]);
    expect(repaymentLabel("single")).toBe("One payment");
    expect(repaymentLabel("weekly_instalments")).toBe("Weekly payments");
  });
});
