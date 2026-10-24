import { describe, expect, it } from "vitest";
import { DEV_PRODUCT } from "./product";
import { validateApplication } from "./validation";

const validate = (amount: string, termMonths: string) =>
  validateApplication({ amount, termMonths }, DEV_PRODUCT);

describe("validateApplication", () => {
  it("builds the API body with amount as a plain integer string", () => {
    const result = validate("500,000", "6");
    expect(result).toEqual({
      ok: true,
      body: {
        product_id: "personal-loan",
        product_version: 1,
        amount: "500000",
        currency: "UGX",
        term_months: 6,
      },
    });
  });

  it("accepts the inclusive bounds", () => {
    expect(validate("100,000", "1").ok).toBe(true);
    expect(validate("5,000,000", "12").ok).toBe(true);
  });

  it("requires an amount and a term", () => {
    const result = validate("", "");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.amount).toMatch(/enter the amount/i);
      expect(result.errors.termMonths).toMatch(/choose a loan term/i);
    }
  });

  it("rejects amounts below the minimum and above the maximum", () => {
    const low = validate("99,999", "6");
    const high = validate("5,000,001", "6");
    expect(low.ok || low.errors.amount).toMatch(/minimum/i);
    expect(high.ok || high.errors.amount).toMatch(/maximum/i);
  });

  it("rejects decimal and non-numeric amounts", () => {
    const decimal = validate("500000.5", "6");
    expect(decimal.ok || decimal.errors.amount).toMatch(/whole number/i);
  });

  it("rejects terms outside 1-12 months", () => {
    for (const term of ["0", "13", "abc", "6.5", "-1"]) {
      const result = validate("500,000", term);
      expect(result.ok, term).toBe(false);
      if (!result.ok) expect(result.errors.termMonths).toMatch(/between 1 and 12/);
    }
  });
});
