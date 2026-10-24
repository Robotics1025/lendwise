import { describe, expect, it } from "vitest";
import {
  decimalStringToBigInt,
  formatAmountInput,
  formatUGX,
  groupDigits,
  parseAmountInput,
} from "./money";

const norm = (s: string) => s.replace(/[  ]/g, " ");

describe("formatUGX", () => {
  it("formats bigint and decimal strings without fraction digits", () => {
    expect(norm(formatUGX(BigInt(500000)))).toBe("USh 500,000");
    expect(norm(formatUGX("5000000"))).toBe("USh 5,000,000");
    expect(norm(formatUGX("500000.00"))).toBe("USh 500,000");
  });

  it("matches Intl.NumberFormat en-UG UGX output", () => {
    const expected = new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency: "UGX",
      maximumFractionDigits: 0,
    }).format(1234567);
    expect(formatUGX("1234567")).toBe(expected);
  });

  it("handles amounts beyond Number.MAX_SAFE_INTEGER exactly", () => {
    expect(norm(formatUGX("123456789012345678"))).toBe("USh 123,456,789,012,345,678");
  });

  it("falls back to raw text for non-decimal input", () => {
    expect(formatUGX("abc")).toBe("UGX abc");
  });
});

describe("decimalStringToBigInt", () => {
  it("parses whole and fractional decimal strings, rounding half up", () => {
    expect(decimalStringToBigInt("100000")).toBe(BigInt(100000));
    expect(decimalStringToBigInt("100000.4999")).toBe(BigInt(100000));
    expect(decimalStringToBigInt("100000.5")).toBe(BigInt(100001));
  });
  it("rejects non-decimal strings", () => {
    expect(decimalStringToBigInt("1e5")).toBeNull();
    expect(decimalStringToBigInt("-5")).toBeNull();
    expect(decimalStringToBigInt("")).toBeNull();
  });
});

describe("parseAmountInput", () => {
  it("returns a plain integer string with separators removed", () => {
    expect(parseAmountInput("500,000")).toBe("500000");
    expect(parseAmountInput(" 1 250 000 ")).toBe("1250000");
    expect(parseAmountInput("0500000")).toBe("500000");
  });
  it("returns a string, never a number", () => {
    expect(typeof parseAmountInput("500000")).toBe("string");
  });
  it("rejects decimals, signs, letters and empty input", () => {
    expect(parseAmountInput("500000.50")).toBeNull();
    expect(parseAmountInput("-500000")).toBeNull();
    expect(parseAmountInput("5e5")).toBeNull();
    expect(parseAmountInput("")).toBeNull();
    expect(parseAmountInput("1234567890123456789")).toBeNull();
  });
});

describe("formatAmountInput / groupDigits", () => {
  it("groups digits as the borrower types and strips non-digits", () => {
    expect(formatAmountInput("1234567")).toBe("1,234,567");
    expect(formatAmountInput("1,2345")).toBe("12,345");
    expect(formatAmountInput("UGX 500000abc")).toBe("500,000");
    expect(formatAmountInput("000123")).toBe("123");
    expect(formatAmountInput("")).toBe("");
    expect(groupDigits("1000")).toBe("1,000");
  });
});
