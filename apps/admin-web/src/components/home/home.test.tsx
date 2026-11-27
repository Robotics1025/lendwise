import type { OriginationMetrics, Portfolio } from "@lendwise/api-types";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

const stat = (label: string) => screen.getByRole("heading", { name: label }).closest<HTMLElement>('[data-slot="stat-card"]')!;
const called = (part: string) => fetchMock.mock.calls.some((c) => String(c[0]).includes(part));

describe("HomeView", () => {
  it("is titled Overview and greets by first name", () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Overview");
    expect(screen.getByText(/, Ann\. Here's what's happening today\./)).toBeInTheDocument();
    expect(greeting(new Date("2026-11-12T05:00:00Z"))).toBe("Good morning"); // 08:00 in Kampala
    expect(greeting(new Date("2026-11-12T12:00:00Z"))).toBe("Good afternoon");
    expect(greeting(new Date("2026-11-12T16:00:00Z"))).toBe("Good evening");
  });

  it("a credit manager sees loans to approve, IDs to check and chats as stat cards that link to the work", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    expect(await within(stat("Loans to approve")).findByText("14")).toBeInTheDocument();
    expect(within(stat("Loans to approve")).getByText("2 late")).toBeInTheDocument();
    expect(within(stat("Loans to approve")).getByRole("link")).toHaveAttribute("href", "/requests?view=open");
    expect(await within(stat("IDs to check")).findByText("2+")).toBeInTheDocument();
    expect(within(stat("IDs to check")).getByRole("link")).toHaveAttribute("href", "/requests?tab=id-checks&status=pending");
    expect(await within(stat("Chats to answer")).findByText("3")).toBeInTheDocument();
    expect(within(stat("Chats to answer")).getByText("1 new")).toBeInTheDocument();
    // Only operations can resend money.
    expect(screen.queryByRole("heading", { name: "Money not sent" })).not.toBeInTheDocument();
  });

  it("outlines only one card: late requests come first", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    await within(stat("Loans to approve")).findByText("14");
    await within(stat("Chats to answer")).findByText("3");
    const loud = Array.from(document.querySelectorAll('[data-slot="stat-card"] > *')).filter((el) => el.className.includes("border-2"));
    expect(loud).toHaveLength(1);
    expect(loud[0]).toHaveTextContent("Loans to approve");
  });

  it("quick actions follow the roles", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    const actions = screen.getByRole("region", { name: "Quick actions" });
    expect(within(actions).getByRole("link", { name: "Review loan requests" })).toHaveAttribute("href", "/requests?view=open");
    expect(within(actions).getByRole("link", { name: "Check new IDs" })).toHaveAttribute("href", "/requests?tab=id-checks&status=pending");
    expect(within(actions).getAllByRole("link").length).toBeLessThanOrEqual(4);
  });

  it("shows the latest requests, ID checks and chats as a list", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    expect(await screen.findByRole("heading", { name: "Latest" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /New chat message\s*Question A1/ })).toHaveAttribute("href", "/chats/A1");
    expect(screen.getAllByRole("link", { name: /New loan request/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /ID sent for checking\s*Sarah Namutebi/ })).toHaveAttribute("href", "/requests/id-checks/acc-sarah");
    expect(screen.getByRole("link", { name: "View all requests" })).toHaveAttribute("href", "/requests");
  });

  it("people who only answer chats get a View all link to Chats", async () => {
    renderAs(<HomeView />, staffMe(["admin"]));
    expect(await screen.findByRole("link", { name: "View all chats" })).toHaveAttribute("href", "/chats");
    // Admins read no money.
    expect(screen.queryByRole("heading", { name: "Lent out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Loans by state" })).not.toBeInTheDocument();
  });

  it("charts new requests per day with a summary", async () => {
    renderAs(<HomeView />, staffMe(["auditor"]));
    expect(await screen.findByRole("img", { name: /^New loan requests per day, 10 Nov 3, 11 Nov 5, 12 Nov 9\.$/ })).toBeInTheDocument();
    expect(screen.getByText("17 in the last 3 days")).toBeInTheDocument();
  });

  it("operations see money not sent and chats, not loans or IDs", async () => {
    renderAs(<HomeView />, staffMe(["operations"]));
    expect(await within(stat("Money not sent")).findByText("1")).toBeInTheDocument();
    expect(within(stat("Money not sent")).getByRole("link")).toHaveAttribute("href", "/loans?status=payout_failed");
    expect(screen.getByRole("link", { name: "Resend failed payouts" })).toHaveAttribute("href", "/loans?status=payout_failed");
    expect(screen.queryByRole("heading", { name: "Loans to approve" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "IDs to check" })).not.toBeInTheDocument();
    expect(called("/api/origination/metrics")).toBe(false);
    expect(called("/api/identity-reviews")).toBe(false);
  });

  it("shows the money as stat cards and loans by state as a donut with percentages", async () => {
    renderAs(<HomeView />, staffMe(["auditor"]));
    await waitFor(() => expect(stat("Lent out")).toHaveTextContent("UGX 125,000,000"));
    expect(within(stat("Lent out")).getByText("56% back")).toBeInTheDocument();
    expect(stat("Still owed")).toHaveTextContent("UGX 61,500,000");
    expect(stat("Paid late")).toHaveTextContent("UGX 4,200,000");
    expect(within(stat("Paid late")).getByText("5 people")).toBeInTheDocument();
    expect(within(stat("Paid late")).getByRole("link")).toHaveAttribute("href", "/loans?status=overdue");

    const states = screen.getByRole("region", { name: "Loans by state" });
    expect(within(states).getByRole("img", { name: "Loans by state: Repaying 25, Paid off 7, Late 5, Money being sent 2, Money not sent 1." })).toBeInTheDocument();
    const legend = within(states)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(legend).toEqual(["Repaying63%, 25 loans", "Paid off18%, 7 loans", "Late13%, 5 loans", "Money being sent5%, 2 loans", "Money not sent3%, 1 loans"]);
    expect(within(states).getByRole("link", { name: "View all loans" })).toHaveAttribute("href", "/loans");
  });

  it("a money failure stays in its section with Retry", async () => {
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
      return u.startsWith("/api/applications?") ? jsonResponse(200, APPS) : jsonResponse(200, METRICS);
    });
    renderAs(<HomeView />, staffMe(["auditor"]));
    expect(await screen.findByText("Couldn't load the money figures")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(stat("Lent out")).toHaveTextContent("UGX 125,000,000"));
  });

  it("a count that fails says so and keeps its link", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.startsWith("/api/origination/metrics")) return jsonResponse(502, { error: "backend_unavailable" });
      return u.startsWith("/api/portfolio") ? jsonResponse(200, PORTFOLIO) : jsonResponse(200, page([]));
    });
    renderAs(<HomeView />, staffMe(["loan_officer"]));
    expect(await within(stat("Loans to approve")).findByText("Not available")).toBeInTheDocument();
    expect(within(stat("Loans to approve")).getByRole("link")).toHaveAttribute("href", "/requests?view=open");
  });

  it("product managers see no queue and no money, and are pointed to their pages", () => {
    renderAs(<HomeView />, staffMe(["product_manager"]));
    expect(screen.getByRole("heading", { name: "Nothing needs you right now" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Levels" })).toHaveAttribute("href", "/settings/limits");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is axe clean", async () => {
    const { container } = renderAs(<HomeView />, staffMe(["credit_manager", "operations"]));
    await screen.findByRole("link", { name: /New chat message/ });
    await expectNoAxeViolations(container);
  });
});
