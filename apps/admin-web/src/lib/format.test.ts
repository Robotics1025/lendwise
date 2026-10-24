import { describe, expect, it } from "vitest";
import { formatMoney, formatTerm } from "./format";

describe("formatMoney", () => {
  it("formats UGX with grouping and no fraction digits", () => {
    const out = formatMoney("1500000", "UGX");
    expect(out).toContain("UGX");
    expect(out).toMatch(/1,500,000/);
  });
  it("falls back for non-decimal input instead of throwing", () => {
    expect(formatMoney("abc", "UGX")).toBe("UGX abc");
  });
});

describe("formatTerm", () => {
  it("pluralises", () => {
    expect(formatTerm(1)).toBe("1 month");
    expect(formatTerm(6)).toBe("6 months");
  });
});
