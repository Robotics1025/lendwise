import { describe, expect, it } from "vitest";

import { formatAmountRange, formatPercent, groupDigits } from "./format";

describe("website formatters", () => {
  it("groups whole-shilling amounts without the currency", () => {
    expect(groupDigits("5000000")).toBe("5,000,000");
    expect(groupDigits("100000.00")).toBe("100,000");
  });

  it("formats a product range the way the hero says it", () => {
    expect(formatAmountRange("100000", "5000000")).toBe("UGX 100,000 – 5,000,000");
  });

  it("trims trailing zeros from decimal-string rates without using floats", () => {
    expect(formatPercent("2.5000")).toBe("2.5%");
    expect(formatPercent("30.0000")).toBe("30%");
    expect(formatPercent("2.8")).toBe("2.8%");
    expect(formatPercent("0.1250")).toBe("0.125%");
  });
});
