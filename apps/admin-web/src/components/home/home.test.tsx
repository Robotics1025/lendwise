import type { OriginationMetrics, Portfolio } from "@lendwise/api-types";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { application, identityReview, page, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { greeting, HomeView } from "./HomeView";

const METRICS: OriginationMetrics = {
  open_applications: 14,
  sla_breaches: 2,
  approval_rate_30d: "66.7",
  median_hours_to_decision_30d: "4.0",
  p90_hours_to_decision_30d: "24.8",
  submitted_per_day: [
    { date: "2026-11-10", count: 3 },
    { date: "2026-11-11", count: 5 },
    { date: "2026-11-12", count: 9 },
  ],
};

/** Test data only, not real lending figures. */
const PORTFOLIO: Portfolio = {
  as_of: "2026-11-12T09:00:00Z",
  loan_count: 40,
  loans_by_status: { awaiting_payout: 2, payout_failed: 1, active: 30, repaid: 7 },
  currencies: [
    {
      currency: "UGX",
      disbursed_total: "125000000",
      outstanding_balance: "61500000",
      repaid_total: "70250000",
      overdue_amount: "4200000",
      overdue_count: 5,
      buckets: [
        { bucket: "1-7", count: 3, amount: "1200000" },
        { bucket: "8-30", count: 1, amount: "1000000" },
        { bucket: "31+", count: 1, amount: "2000000" },
      ],
    },
  ],
};

const ticket = (id: string, unread: number) => ({ id, reference: `LW-${id}`, subject: `Question ${id}`, status: "open", staff_unread_count: unread, updated_at: "2026-11-12T07:00:00Z" });
const TICKETS = { items: [ticket("A1", 1), ticket("A2", 0), ticket("A3", 0)], next_cursor: null };
const APPS = page([
  application({ id: "app-1", product_id: "quick-loan", sla_due_at: "2026-11-12T12:00:00Z", submitted_at: "2026-11-12T06:00:00Z" }),
  application({ id: "app-2", amount: "2500000", status: "in_review", sla_due_at: "2026-11-12T09:00:00Z" }),
  application({ id: "app-3", sla_due_at: "2026-11-13T09:00:00Z" }),
  application({ id: "app-4", sla_due_at: "2026-11-14T09:00:00Z" }),
]);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.startsWith("/api/identity-reviews?status=pending"))
      return jsonResponse(200, page([identityReview({ submitted_at: "2026-11-12T05:00:00Z" }), identityReview({ account_id: "acc-2" })], "next"));
    if (u.startsWith("/api/portfolio")) return jsonResponse(200, PORTFOLIO);
    if (u.startsWith("/api/support/tickets")) return jsonResponse(200, TICKETS);
    if (u.startsWith("/api/origination/metrics")) return jsonResponse(200, METRICS);
    if (u.startsWith("/api/applications?")) return jsonResponse(200, APPS);
    return jsonResponse(404, { error: "not_found" });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const called = (part: string) => fetchMock.mock.calls.some((c) => String(c[0]).includes(part));

describe("HomeView", () => {
  it("is titled Overview and welcomes by first name", () => {
    renderAs(<HomeView />, staffMe(["admin"]));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Overview");
    expect(screen.getByText(/Welcome back, Ann\./)).toBeInTheDocument();
    expect(greeting(new Date("2026-11-12T05:00:00Z"))).toBe("Good morning"); // 08:00 in Kampala
  });

  it("shows the money in the loan book as four cards", async () => {
    renderAs(<HomeView />, staffMe(["admin"]));
    expect(await screen.findByText("UGX 125M")).toBeInTheDocument();
    for (const label of ["Total money lent", "Outstanding balance", "Total repaid", "Overdue amount"]) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("UGX 61.5M")).toBeInTheDocument();
    expect(screen.getByText("UGX 4.2M")).toBeInTheDocument();
  });

  it("links what needs attention to the work", async () => {
    renderAs(<HomeView />, staffMe(["admin"]));
    await waitFor(() => expect(screen.getByRole("link", { name: /Open applications/ })).toHaveAttribute("href", "/requests"));
    expect(screen.getByRole("link", { name: /Overdue loans/ })).toHaveAttribute("href", "/loans?status=overdue");
  });

  it("lists the latest applications", async () => {
    renderAs(<HomeView />, staffMe(["admin"]));
    const table = await screen.findByRole("table");
    await waitFor(() => expect(within(table).getAllByText("Pending review").length).toBeGreaterThan(0));
    expect(called("/api/applications?")).toBe(true);
  });

  it("is axe clean", async () => {
    const { container } = renderAs(<HomeView />, staffMe(["admin"]));
    await screen.findByText("UGX 125M");
    await expectNoAxeViolations(container);
  });
});
