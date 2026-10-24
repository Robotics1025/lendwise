import { describe, expect, it } from "vitest";

import { product } from "@/test/fixtures";

import {
  EMPTY_ABOUT,
  OTHER_PURPOSE,
  amountChips,
  buildSubmitBody,
  productLabel,
  sliderStep,
  termOptions,
  validateAbout,
  validateLoan,
  type AboutInput,
} from "./validation";

const P = product(); // 100,000–5,000,000 UGX, 1–12 months

describe("step 1: your loan", () => {
  it("returns a plain integer amount string and the term", () => {
    expect(validateLoan({ amount: "500,000", termMonths: 6 }, P)).toEqual({ ok: true, amount: "500000", termMonths: 6 });
  });

  it("accepts the inclusive bounds", () => {
    expect(validateLoan({ amount: "100,000", termMonths: 1 }, P).ok).toBe(true);
    expect(validateLoan({ amount: "5,000,000", termMonths: 12 }, P).ok).toBe(true);
  });

  it.each([
    ["", 6, "amount", "Enter the amount"],
    ["99,999", 6, "amount", "minimum amount is UGX"],
    ["5,000,001", 6, "amount", "maximum amount is UGX"],
    ["1.5", 6, "amount", "whole number"],
    ["500,000", null, "termMonths", "Choose how many months"],
    ["500,000", 13, "termMonths", "between 1 and 12"],
  ] as const)("rejects amount %j / term %j", (amount, termMonths, field, message) => {
    const result = validateLoan({ amount, termMonths }, P);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.errors[field]).toContain(message);
  });

  it("requires a product", () => {
    expect(validateLoan({ amount: "500,000", termMonths: 6 }, null)).toEqual({
      ok: false,
      errors: { product: "Choose a loan." },
    });
  });

  it("offers quick amounts inside the limits only", () => {
    const chips = amountChips(P);
    expect(chips.length).toBeLessThanOrEqual(5);
    expect(chips[0]).toBe(BigInt(100_000));
    expect(chips[chips.length - 1]).toBe(BigInt(5_000_000));
    expect(amountChips(product({ min_amount: "200000", max_amount: "400000" }))).toEqual([BigInt(200_000), BigInt(300_000)]);
  });

  it("offers every term up to 12 options, otherwise common ones", () => {
    expect(termOptions(P)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(termOptions(product({ min_term_months: 3, max_term_months: 36 }))).toEqual([3, 4, 6, 9, 12, 18, 24, 36]);
  });

  it("picks a round slider step", () => {
    expect(sliderStep(P)).toBe(1000);
    expect(sliderStep(product({ max_amount: "100000000" }))).toBe(100_000);
  });

  it("labels products from their id", () => {
    expect(productLabel("personal-loan")).toBe("Personal loan");
    expect(productLabel("SME_boost")).toBe("Sme boost");
  });
});

const ABOUT: AboutInput = {
  incomeSource: "business",
  monthlyIncome: "1,500,000",
  existingLoans: "0",
  purposeChoice: "Stock for my business",
  purposeOther: "",
  weeklyAffordable: "60,000",
};

describe("step 2: about you", () => {
  it("builds ApplicantDetails with plain amount strings", () => {
    expect(validateAbout(ABOUT)).toEqual({
      ok: true,
      details: {
        income_source: "business",
        monthly_income: "1500000",
        existing_loans: "0",
        purpose: "Stock for my business",
        weekly_affordable_repayment: "60000",
      },
    });
  });

  it("requires every answer, with a message for each", () => {
    const result = validateAbout(EMPTY_ABOUT);
    expect(result.ok).toBe(false);
    expect(Object.keys(result.ok ? {} : result.errors).sort()).toEqual(
      ["existingLoans", "incomeSource", "monthlyIncome", "purposeChoice", "weeklyAffordable"].sort(),
    );
  });

  it("uses the typed purpose for Other, trimmed, 3 to 200 characters like the backend", () => {
    const other = (purposeOther: string) => validateAbout({ ...ABOUT, purposeChoice: OTHER_PURPOSE, purposeOther });
    expect(other("  A sewing machine ")).toMatchObject({ ok: true, details: { purpose: "A sewing machine" } });
    expect(other(" ab ")).toMatchObject({ ok: false, errors: { purposeOther: expect.stringContaining("few words") } });
    expect(other("x".repeat(201))).toMatchObject({ ok: false, errors: { purposeOther: expect.stringContaining("200") } });
  });

  it("rejects decimals and text in money fields", () => {
    expect(validateAbout({ ...ABOUT, monthlyIncome: "1.5m" })).toMatchObject({
      ok: false,
      errors: { monthlyIncome: expect.stringContaining("whole number") },
    });
  });
});

describe("step 3: submit body", () => {
  it("sends ApplicantDetails only, never NIN, date of birth or mobile money number", () => {
    const details = validateAbout(ABOUT);
    if (!details.ok) throw new Error("fixture invalid");
    const sneaky = { ...details.details, nin: "CM9001234567AB", date_of_birth: "1994-03-12", mobile_money_number: "256772123456" };
    const body = buildSubmitBody(P, { amount: "500000", termMonths: 6 }, sneaky);
    expect(body).toEqual({
      product_id: "personal-loan",
      product_version: 3,
      amount: "500000",
      currency: "UGX",
      term_months: 6,
      applicant: details.details,
    });
    expect(Object.keys(body.applicant)).not.toContain("nin");
  });
});
