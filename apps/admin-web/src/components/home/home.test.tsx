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
    if (u.startsWith("/api/identity-reviews?status=pending")) return jsonResponse(200, page([identityReview({ submitted_at: "2026-11-12T05:00:00Z" }), identityReview({ account_id: "acc-2" })], "next"));
    if (u.startsWith("/api/portfolio")) return jsonResponse(200, PORTFOLIO);
    if (u.startsWith("/api/support/tickets")) return jsonResponse(200, TICKETS);
    if (u.startsWith("/api/origination/metrics")) return jsonResponse(200, METRICS);
    if (u.startsWith("/api/applications?")) return jsonResponse(200, APPS);
    return jsonResponse(404, { error: "not_found" });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const needs = () => screen.getByRole("region", { name: "Needs you now" });
const card = (title: string) => screen.getByRole("heading", { name: title }).closest<HTMLElement>('[data-slot="task-card"]')!;
const tile = (title: string) => screen.getByRole("heading", { name: title }).closest<HTMLElement>('[data-slot="money-tile"]')!;
const called = (part: string) => fetchMock.mock.calls.some((c) => String(c[0]).includes(part));

describe("HomeView", () => {
  it("welcomes by first name", () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Welcome, Ann");
    expect(greeting(new Date("2026-11-12T05:00:00Z"))).toBe("Good morning"); // 08:00 in Kampala
    expect(greeting(new Date("2026-11-12T12:00:00Z"))).toBe("Good afternoon");
    expect(greeting(new Date("2026-11-12T16:00:00Z"))).toBe("Good evening");
  });

  it("a credit manager sees loans to approve, IDs to check and chats, each with one button", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    expect(await within(card("Loans to approve")).findByText("14")).toBeInTheDocument();
    expect(within(card("Loans to approve")).getByText("2 waiting too long. Start with those.")).toBeInTheDocument();
    expect(within(card("Loans to approve")).getByRole("link", { name: "Review requests" })).toHaveAttribute("href", "/requests?view=open");
    expect(await within(card("IDs to check")).findByText("2+")).toBeInTheDocument();
    expect(within(card("IDs to check")).getByRole("link", { name: "Check IDs" })).toHaveAttribute("href", "/requests?tab=id-checks&status=pending");
    expect(await within(card("Chats to answer")).findByText("3")).toBeInTheDocument();
    expect(within(card("Chats to answer")).getByRole("link", { name: "Answer chats" })).toHaveAttribute("href", "/chats?status=open");
    // Only operations can resend money.
    expect(within(needs()).queryByRole("heading", { name: "Money not sent" })).not.toBeInTheDocument();
  });

  it("lists the four requests waiting longest as cards with a status pill", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    const first = await screen.findByRole("link", { name: /Salary advance\s*app-2/ });
    expect(first).toHaveAttribute("href", "/requests/applications/app-2");
    expect(within(first).getByText("Being reviewed")).toBeInTheDocument();
    expect(within(first).getByText("UGX 2,500,000")).toBeInTheDocument();
    const cards = Array.from(document.querySelectorAll('[data-slot="work-card"]')).map((c) => c.getAttribute("href"));
    expect(cards).toEqual(["/requests/applications/app-2", "/requests/applications/app-1", "/requests/applications/app-3", "/requests/applications/app-4"]);
  });

  it("shows the latest requests, ID checks and chats as a timeline", async () => {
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
    // Admins read no money: no Lent out or breakdown cards.
    expect(screen.queryByRole("region", { name: "Lent out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Loans by state" })).not.toBeInTheDocument();
  });

  it("charts new requests per day with the latest day highlighted and a summary", async () => {
    renderAs(<HomeView />, staffMe(["auditor"]));
    const chart = await screen.findByRole("img", { name: /^New loan requests per day, 10 Nov 3, 11 Nov 5, 12 Nov 9\.$/ });
    expect(chart).toBeInTheDocument();
    expect(screen.getByText("17 in the last 3 days")).toBeInTheDocument();
  });

  it("operations see money not sent and chats, not loans or IDs", async () => {
    renderAs(<HomeView />, staffMe(["operations"]));
    expect(await within(card("Money not sent")).findByText("1")).toBeInTheDocument();
    expect(within(card("Money not sent")).getByRole("link", { name: "See these loans" })).toHaveAttribute("href", "/loans?status=payout_failed");
    expect(within(needs()).queryByRole("heading", { name: "Loans to approve" })).not.toBeInTheDocument();
    expect(within(needs()).queryByRole("heading", { name: "IDs to check" })).not.toBeInTheDocument();
    expect(called("/api/origination/metrics")).toBe(false);
    expect(called("/api/identity-reviews")).toBe(false);
  });

  it("shows the money: Lent out in the hero card, then paid back, still owed and late", async () => {
    renderAs(<HomeView />, staffMe(["auditor"]));
    const hero = await screen.findByRole("region", { name: "Lent out" });
    await waitFor(() => expect(hero).toHaveTextContent("UGX 125,000,000"));
    expect(within(hero).getByText("40 loans")).toBeInTheDocument();
    expect(within(hero).getByText("Sent to customers so far. 56% of it has been paid back.")).toBeInTheDocument();
    expect(within(hero).getByRole("link", { name: "See all loans" })).toHaveAttribute("href", "/loans");
    expect(within(tile("Paid back")).getByText("UGX 70,250,000")).toBeInTheDocument();
    expect(within(tile("Paid back")).getByText("56% of lent")).toBeInTheDocument();
    expect(within(tile("Still owed")).getByText("UGX 61,500,000")).toBeInTheDocument();
    expect(within(tile("Still owed")).getByText("30 loans repaying")).toBeInTheDocument();
    expect(within(tile("Late")).getByText("UGX 4,200,000")).toBeInTheDocument();
    expect(within(tile("Late")).getByText("5 people")).toBeInTheDocument();
    expect(within(hero).getByRole("link", { name: "See late payers" })).toHaveAttribute("href", "/loans?tab=late");

    // Loans by state: repaying excludes the late ones; money being sent shows because there is some.
    const states = screen.getByRole("region", { name: "Loans by state" });
    expect(within(states).getByText("40 loans in the book")).toBeInTheDocument();
    expect(within(states).getByRole("img", { name: "Loans by state: Repaying 25, Paid off 7, Late 5, Money being sent 2, Money not sent 1." })).toBeInTheDocument();
    const legend = within(states)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(legend).toEqual(["Repaying25", "Paid off7", "Late5", "Money being sent2", "Money not sent1"]);
    expect(within(states).getByRole("link", { name: "View all loans" })).toHaveAttribute("href", "/loans");
    // Auditors read but do not act: no "Needs you now".
    expect(screen.queryByRole("region", { name: "Needs you now" })).not.toBeInTheDocument();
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
    expect(await screen.findByText("UGX 70,250,000")).toBeInTheDocument();
  });

  it("a count that fails says so and keeps its button", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.startsWith("/api/origination/metrics")) return jsonResponse(502, { error: "backend_unavailable" });
      return u.startsWith("/api/portfolio") ? jsonResponse(200, PORTFOLIO) : jsonResponse(200, page([]));
    });
    renderAs(<HomeView />, staffMe(["loan_officer"]));
    expect(await within(card("Loans to approve")).findByText("Not available")).toBeInTheDocument();
    expect(within(card("Loans to approve")).getByRole("link", { name: "Review requests" })).toBeInTheDocument();
  });

  it("product managers see no queue and no money, and are pointed to their pages", () => {
    renderAs(<HomeView />, staffMe(["product_manager"]));
    expect(screen.getByRole("heading", { name: "Nothing needs you right now" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Products" })).toHaveAttribute("href", "/settings/products");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is axe clean", async () => {
    const { container } = renderAs(<HomeView />, staffMe(["credit_manager", "operations"]));
    await screen.findByText("UGX 70,250,000");
    await screen.findByRole("link", { name: /Salary advance\s*app-2/ });
    await expectNoAxeViolations(container);
  });
});
