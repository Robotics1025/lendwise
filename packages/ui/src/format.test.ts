import { describe, expect, it } from "vitest";

import { formatDate, formatRelativeDays, formatUGX, parseAmountInput } from "./format";

describe("formatUGX", () => {
  it("groups thousands with an UGX prefix and no decimals", () => {
    expect(formatUGX("1089300")).toBe("UGX 1,089,300");
  });

  it("drops a zero fractional part from decimal strings", () => {
    expect(formatUGX("500000.00")).toBe("UGX 500,000");
  });

  it("formats small and zero amounts", () => {
    expect(formatUGX("0")).toBe("UGX 0");
    expect(formatUGX("999")).toBe("UGX 999");
  });

  it("keeps precision for amounts beyond Number.MAX_SAFE_INTEGER", () => {
    expect(formatUGX("123456789012345678")).toBe("UGX 123,456,789,012,345,678");
  });

  it("formats negative amounts", () => {
    expect(formatUGX("-25000")).toBe("-UGX 25,000");
  });

  it("refuses to silently round a non-zero fractional part", () => {
    expect(() => formatUGX("100.50")).toThrow(RangeError);
  });

  it("rejects non-numeric input", () => {
    expect(() => formatUGX("abc")).toThrow(RangeError);
    expect(() => formatUGX("")).toThrow(RangeError);
  });
});

describe("formatDate", () => {
  it("formats as day, short month, year", () => {
    expect(formatDate("2026-10-25T10:00:00Z")).toBe("25 Oct 2026");
  });

  it("uses East Africa Time (rolls over to the next day after 21:00 UTC)", () => {
    expect(formatDate("2026-10-25T21:30:00Z")).toBe("26 Oct 2026");
  });

  it("uses three-letter September", () => {
    expect(formatDate("2026-09-01T09:00:00Z")).toBe("1 Sep 2026");
  });

  it("rejects an invalid date", () => {
    expect(() => formatDate("not-a-date")).toThrow(RangeError);
  });
});

describe("formatRelativeDays", () => {
  const now = new Date("2026-10-24T09:00:00Z"); // 12:00 EAT, 24 Oct

  it("says 'today' for the same EAT calendar day", () => {
    expect(formatRelativeDays("2026-10-24T20:59:00Z", now)).toBe("today");
  });

  it("counts future days", () => {
    expect(formatRelativeDays("2026-10-29T09:00:00Z", now)).toBe("in 5 days");
    expect(formatRelativeDays("2026-10-25T09:00:00Z", now)).toBe("in 1 day");
  });

  it("counts past days", () => {
    expect(formatRelativeDays("2026-10-21T09:00:00Z", now)).toBe("3 days ago");
    expect(formatRelativeDays("2026-10-23T09:00:00Z", now)).toBe("1 day ago");
  });

  it("counts calendar days in EAT, not 24-hour periods", () => {
    // 21:30 UTC on 24 Oct is 00:30 EAT on 25 Oct.
    expect(formatRelativeDays("2026-10-24T21:30:00Z", now)).toBe("in 1 day");
  });
});

describe("parseAmountInput", () => {
  it("strips thousands separators", () => {
    expect(parseAmountInput("1,000,000")).toBe("1000000");
  });

  it("strips spaces and leading zeros", () => {
    expect(parseAmountInput(" 0050000 ")).toBe("50000");
  });

  it("keeps a single zero", () => {
    expect(parseAmountInput("000")).toBe("0");
  });

  it("returns null for exponent notation", () => {
    expect(parseAmountInput("1e6")).toBeNull();
  });

  it("returns null for empty input", () => {
    expect(parseAmountInput("")).toBeNull();
    expect(parseAmountInput("  ,  ")).toBeNull();
  });

  it("returns null for decimals and other non-digits", () => {
    expect(parseAmountInput("12.5")).toBeNull();
    expect(parseAmountInput("-500")).toBeNull();
    expect(parseAmountInput("UGX 500")).toBeNull();
  });
});
