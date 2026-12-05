import type { Portfolio } from "@lendwise/api-types";
import { describe, expect, it } from "vitest";

import { canReadPortfolio, displayNumber, moneyIn, payoutsToWatch, primaryFigures } from "./portfolio";

const book = (currencies: string[]): Portfolio => ({
  as_of: "2026-11-12T09:00:00Z",
  loan_count: 3,
  loans_by_status: { awaiting_payout: 1, payout_failed: 2, active: 0, repaid: 0 },
  currencies: currencies.map((currency) => ({ currency, disbursed_total: "0", outstanding_balance: "0", repaid_total: "0", overdue_amount: "0", overdue_count: 0, buckets: [] })),
});

describe("portfolio helpers", () => {
  it("formats money from the decimal string in its own currency", () => {
    expect(moneyIn("1200000", "UGX")).toBe("UGX 1,200,000");
    expect(moneyIn("1234567.50", "KES")).toBe("KES 1,234,567.50");
    expect(moneyIn("oops", "KES")).toBe("KES oops");
  });
  it("headlines UGX, else the first currency", () => {
    expect(primaryFigures(book(["KES", "UGX"]))?.currency).toBe("UGX");
    expect(primaryFigures(book(["KES"]))?.currency).toBe("KES");
    expect(primaryFigures(book([]))).toBeNull();
  });
  it("counts loans awaiting payout and failed payouts", () => {
    expect(payoutsToWatch(book(["UGX"]))).toBe(3);
  });
  it("only the contract's readers see the book", () => {
    expect(canReadPortfolio(["admin"])).toBe(true);
    expect(canReadPortfolio(["auditor"])).toBe(true);
    expect(canReadPortfolio(["borrower"])).toBe(false);
  });
  it("never animates from a malformed amount", () => {
    expect(displayNumber("12.5")).toBe(12.5);
    expect(displayNumber("x")).toBe(0);
  });
});
