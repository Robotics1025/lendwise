import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import type { LoanView } from "@/lib/servicing";

import { MoneyWeekCard, trend, weekOf } from "./MoneyWeek";

const NOW = new Date("2026-12-04T09:00:00Z"); // Friday noon in Kampala

const pay = (kind: "payout" | "repayment", amount: string, created_at: string, status = "succeeded") => ({ id: `${kind}-${created_at}`, kind, amount, status, created_at, updated_at: created_at });
const loan = (payments: ReturnType<typeof pay>[]) => ({ id: "l", currency: "UGX", payments }) as unknown as LoanView;

describe("weekOf", () => {
  it("adds succeeded payments by Kampala day and keeps last week apart for the trend", () => {
    const loans = [
      loan([pay("payout", "100000", "2026-12-04T06:00:00Z"), pay("payout", "50000", "2026-12-03T22:30:00Z"), pay("repayment", "20000", "2026-12-04T06:00:00Z")]),
      loan([pay("payout", "40000", "2026-12-02T10:00:00Z", "failed"), pay("payout", "75000", "2026-11-26T10:00:00Z")]),
    ];
    const week = weekOf(loans, "payout", NOW);
    expect(week.days).toHaveLength(7);
    expect(week.days[6].amount).toBe(150000); // 22:30 UTC on the 3rd is already the 4th in Kampala
    expect(week.total).toBe(150000);
    expect(week.before).toBe(75000);
    expect(weekOf(loans, "repayment", NOW).total).toBe(20000);
  });

  it("says the change against last week, or nothing when there was none", () => {
    expect(trend(150, 100)).toBe(50);
    expect(trend(50, 100)).toBe(-50);
    expect(trend(50, 0)).toBeNull();
  });
});

describe("MoneyWeekCard", () => {
  it("shows the week's total, the trend and a bar per day, axe clean", async () => {
    const week = weekOf([loan([pay("payout", "150000", "2026-12-04T06:00:00Z"), pay("payout", "100000", "2026-11-27T06:00:00Z")])], "payout", NOW);
    const { container } = render(<MoneyWeekCard title="Lent out" week={week} tone="primary" />);
    expect(screen.getByRole("heading", { name: "Lent out" })).toBeInTheDocument();
    expect(screen.getByText("UGX 150,000 in the last 7 days")).toBeInTheDocument();
    expect(screen.getByText("+50%")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Lent out each day: .*Friday 4 Dec UGX 150,000\.$/ })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
