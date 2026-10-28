import { describe, expect, it } from "vitest";

import { formatTerm, formatTermRange } from "./format";

describe("term formatting", () => {
  it("names the unit and handles singulars", () => {
    expect(formatTerm(14, "day")).toBe("14 days");
    expect(formatTerm(1, "day")).toBe("1 day");
    expect(formatTerm(6, "month")).toBe("6 months");
    expect(formatTerm(1, "month")).toBe("1 month");
  });

  it("formats a range from allowed terms", () => {
    expect(formatTermRange([7, 14, 30], "day")).toBe("7–30 days");
    expect(formatTermRange([1, 2, 12], "month")).toBe("1–12 months");
    expect(formatTermRange([14], "day")).toBe("14 days");
    expect(formatTermRange([], "day")).toBe("");
  });
});
