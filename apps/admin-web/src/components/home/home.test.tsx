import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OriginationMetrics, Portfolio } from "@lendwise/api-types";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { identityReview, page, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { HomeView } from "./HomeView";
import { PortfolioView } from "./Portfolio";
import { summarise } from "./SubmittedChart";

const METRICS: OriginationMetrics = {
  open_applications: 14,
  sla_breaches: 2,
  approval_rate_30d: "66.7",
  median_hours_to_decision_30d: "4.0",
  p90_hours_to_decision_30d: "24.8",
  submitted_per_day: [
    { date: "2026-10-22", count: 3 },
    { date: "2026-10-23", count: 5 },
    { date: "2026-10-24", count: 9 },
    { date: "2026-10-25", count: 2 },
    { date: "2026-10-26", count: 6 },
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

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.startsWith("/api/identity-reviews?status=pending")) return jsonResponse(200, page([identityReview(), identityReview()], "next"));
    if (u.startsWith("/api/identity-reviews?")) return jsonResponse(200, page([identityReview()]));
    if (u.startsWith("/api/portfolio")) return jsonResponse(200, PORTFOLIO);
    return jsonResponse(200, METRICS);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("HomeView", () => {
  it("shows the loan book with exact figures, each card linking onwards", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    const book = await screen.findByRole("list", { name: "Loan book" });
    expect(within(book).getByRole("link", { name: /^Money lent\s*UGX 125,000,000/ })).toHaveAttribute("href", "/loans");
    expect(within(book).getByRole("link", { name: /^Outstanding\s*UGX 61,500,000/ })).toBeInTheDocument();
    expect(within(book).getByRole("link", { name: /^Repaid\s*UGX 70,250,000/ })).toHaveAttribute("href", "/payments?kind=repayment");
    expect(within(book).getByRole("link", { name: /^Overdue\s*UGX 4,200,000\s*5 loans behind/ })).toHaveAttribute("href", "/collections");
    expect(within(book).getByRole("link", { name: /^Active loans\s*30\s*40 loans in total/ })).toBeInTheDocument();
  });

  it("today's queue links to ID checks, applications, payouts and overdue loans", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    const queue = await screen.findByRole("region", { name: "Today's queue" });
    expect(await within(queue).findByRole("link", { name: /2\+\s*ID checks to review/ })).toHaveAttribute("href", "/id-checks?status=pending");
    expect(within(queue).getByRole("link", { name: /14\s*Applications awaiting a decision\s*2 past the SLA/ })).toHaveAttribute("href", "/applications?view=open");
    expect(await within(queue).findByRole("link", { name: /3\s*Payouts to watch\s*1 failed/ })).toHaveAttribute("href", "/payments?kind=payout");
    expect(within(queue).getByRole("link", { name: /5\s*Overdue loans\s*UGX 4,200,000 overdue/ })).toHaveAttribute("href", "/collections");
  });

  it("charts overdue money by days late with a summary and a data table", async () => {
    const user = userEvent.setup();
    renderAs(<HomeView />, staffMe(["operations"]));
    const chart = await screen.findByRole("img", { name: /^Overdue UGX by days late/ });
    expect(chart.getAttribute("aria-label")).toContain("1-7 days UGX 1,200,000 · 3 loans");
    const section = chart.closest("section")!;
    await user.click(within(section).getByRole("button", { name: "Show data table" }));
    expect(within(section).getByRole("table", { name: "Overdue by days late" }).querySelectorAll("tr")).toHaveLength(3);
  });

  it("is axe clean", async () => {
    const { container } = renderAs(<HomeView />, staffMe(["credit_manager"]));
    await screen.findByRole("list", { name: "Loan book" });
    await screen.findByRole("region", { name: "Applications" });
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it("section cards link each stat row to the filtered list", async () => {
    renderAs(<HomeView />, staffMe(["loan_officer"]));
    const ids = await screen.findByRole("region", { name: "ID checks" });
    expect(ids.querySelector('a[href="/id-checks?status=verified"]')).toHaveTextContent("1Verified");
    const apps = screen.getByRole("region", { name: "Applications" });
    expect(apps.querySelector('a[href="/applications?view=decided"]')).toHaveTextContent("4.0h");
  });

  it("null metrics say 'Not enough data yet'", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.startsWith("/api/identity-reviews")) return jsonResponse(200, page([]));
      if (u.startsWith("/api/portfolio")) return jsonResponse(200, PORTFOLIO);
      return jsonResponse(200, { ...METRICS, approval_rate_30d: null, median_hours_to_decision_30d: null, p90_hours_to_decision_30d: null });
    });
    renderAs(<HomeView />);
    expect(await screen.findAllByText("Not enough data yet")).toHaveLength(3);
  });

  it("the submissions chart is an image with a summary label and a data table toggle", async () => {
    const user = userEvent.setup();
    renderAs(<HomeView />);
    const chart = await screen.findByRole("img", { name: /Applications submitted per day/ });
    expect(chart.getAttribute("aria-label")).toBe(summarise(METRICS.submitted_per_day));
    const section = chart.closest("section")!;
    await user.click(within(section).getByRole("button", { name: "Show data table" }));
    const rows = screen.getByRole("table", { name: "Applications submitted per day" }).querySelectorAll("tbody tr");
    expect(Array.from(rows).map((r) => r.textContent)).toEqual(["22 Oct3", "23 Oct5", "24 Oct9", "25 Oct2", "26 Oct6"]);
  });

  it("a portfolio failure stays in its own section with Retry", async () => {
    const user = userEvent.setup();
    let fail = true;
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.startsWith("/api/portfolio")) {
        if (fail) {
          fail = false;
          return jsonResponse(502, { error: "backend_unavailable" });
        }
        return jsonResponse(200, PORTFOLIO);
      }
      if (u.startsWith("/api/identity-reviews")) return jsonResponse(200, page([]));
      return jsonResponse(200, METRICS);
    });
    renderAs(<HomeView />, staffMe(["auditor"]));
    expect(await screen.findByText("Couldn't load the portfolio")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Applications" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("list", { name: "Loan book" })).toBeInTheDocument();
  });

  it("product managers see no portfolio or ID check figures; errors retry", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<HomeView />, staffMe(["product_manager"]));
    expect(await screen.findByText("Couldn't load the dashboard")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("region", { name: "Applications" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "ID checks" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Loan book" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Today's queue" })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => /identity-reviews|portfolio/.test(String(c[0])))).toBe(false);
  });
});

describe("PortfolioView", () => {
  it("switches currency when the book holds more than one", async () => {
    const user = userEvent.setup();
    const kes = { ...PORTFOLIO.currencies[0], currency: "KES", disbursed_total: "900000" };
    fetchMock.mockResolvedValue(jsonResponse(200, { ...PORTFOLIO, currencies: [...PORTFOLIO.currencies, kes] }));
    renderAs(<PortfolioView />);
    expect(await screen.findByRole("link", { name: /^Money lent\s*UGX 125,000,000/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "KES" }));
    expect(screen.getByRole("button", { name: "KES" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: /^Money lent\s*KES/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Loans by status: Awaiting payout 2; Payout failed 1; Active 30; Repaid 7/ })).toBeInTheDocument();
  });

  it("says so before the first payout", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ...PORTFOLIO, loan_count: 0, loans_by_status: {}, currencies: [] }));
    renderAs(<PortfolioView />);
    expect(await screen.findByText(/No loans have been paid out yet/)).toBeInTheDocument();
  });
});
