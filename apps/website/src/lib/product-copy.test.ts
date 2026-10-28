import type { PublishedProduct } from "@lendwise/api-types";
import { describe, expect, it } from "vitest";

import { FALLBACK_PRODUCT } from "@/content/pricing";

import { formatTerm, formatTermRange } from "./format";
import { productCopy, termSpan } from "./product-copy";

const quick: PublishedProduct = {
  ...FALLBACK_PRODUCT,
  product_id: "quick-loan",
  min_amount: "50000",
  max_amount: "2000000",
  term_unit: "day",
  allowed_terms: [7, 14, 30],
  repayment_style: "single",
  interest_basis: "flat",
};

describe("term formatting", () => {
  it("formats terms with their unit", () => {
    expect(formatTerm(14, "day")).toBe("14 days");
    expect(formatTerm(1, "month")).toBe("1 month");
    expect(formatTermRange([1, 6, 12], "month")).toBe("1 to 12 months");
    expect(formatTermRange([14], "day")).toBe("14 days");
    expect(formatTermRange([], "day")).toBe("");
  });
});

describe("productCopy", () => {
  it("derives term copy from allowed_terms and term_unit", () => {
    expect(productCopy(FALLBACK_PRODUCT)).toMatchObject({ terms: "1 to 12 months", shortest: "From 1 month", repayment: "repaid in monthly instalments" });
    expect(productCopy(quick)).toMatchObject({ terms: "7 to 30 days", shortest: "From 7 days", repayment: "repaid in one payment", range: "UGX 50,000 – 2,000,000" });
  });

  it("spans every product's terms, days before months", () => {
    expect(termSpan([FALLBACK_PRODUCT, quick])).toBe("7 days to 12 months");
    expect(termSpan([quick])).toBe("7 to 30 days");
    expect(termSpan([FALLBACK_PRODUCT])).toBe("1 to 12 months");
    expect(termSpan([])).toBe("");
  });

  it("the offline fallback product has no invented day product", () => {
    expect(FALLBACK_PRODUCT).toMatchObject({ term_unit: "month", repayment_style: "monthly_instalments" });
    expect(FALLBACK_PRODUCT).not.toHaveProperty("min_term_months");
  });
});
