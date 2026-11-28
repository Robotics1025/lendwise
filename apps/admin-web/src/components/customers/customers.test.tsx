import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { borrowerLimit, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";
import { customer, customerSummary, dataRequest, loan } from "@/test/servicing-fixtures";

import { CustomerList } from "./CustomerList";
import { CustomerProfile, repaymentNumbers } from "./CustomerProfile";

let fetchMock: ReturnType<typeof vi.fn>;
function stub(handler: (url: URL) => Response) {
  fetchMock = vi.fn(async (input: RequestInfo | URL) => handler(new URL(String(input), "http://localhost")));
  vi.stubGlobal("fetch", fetchMock);
}
const called = (path: string) => fetchMock.mock.calls.some((c) => String(c[0]).startsWith(path));
afterEach(() => vi.unstubAllGlobals());

describe("CustomerList", () => {
  const people = [customerSummary(), customerSummary({ id: "acc-james", full_name: "James Okello", identity_status: "pending", phone: "**********321" })];

  it("lists customers with avatar, phone, identity and joined date, axe clean", async () => {
    stub(() => jsonResponse(200, { items: people, next_cursor: null }));
    const { container } = renderAs(<CustomerList />, staffMe(["loan_officer"]));
    const table = await screen.findByRole("table", { name: "Customers" });
    await within(table).findByText("Sarah Namutebi");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("button", { name: "Open menu for Sarah Namutebi" })).toBeInTheDocument();
    expect(within(table).getByText("To check")).toBeInTheDocument();
    expect(within(table).getAllByText("**********321").length).toBeGreaterThan(0);
    await expectNoAxeViolations(container);
  });

  it("searches by name, phone or NIN through the API and pages by cursor", async () => {
    const user = userEvent.setup();
    stub((url) => {
      if (url.searchParams.get("cursor") === "c2") return jsonResponse(200, { items: [customerSummary({ id: "acc-old", full_name: "Old Timer" })], next_cursor: null });
      if (url.searchParams.get("query") === "0772") return jsonResponse(200, { items: [people[0]], next_cursor: "c2" });
      if (url.searchParams.get("query") === "zzz") return jsonResponse(200, { items: [], next_cursor: null });
      return jsonResponse(200, { items: people, next_cursor: null });
    });
    renderAs(<CustomerList />, staffMe(["operations"]));
    await screen.findByText("James Okello");
    await user.type(screen.getByRole("searchbox", { name: "Find a customer" }), "0772");
    await waitFor(() => expect(screen.queryByText("James Okello")).not.toBeInTheDocument());
    expect(called("/api/customers?query=0772&limit=10")).toBe(true);
    await user.click(await screen.findByRole("button", { name: "Go to next page" }));
    expect(await screen.findByText("Old Timer")).toBeInTheDocument();
    expect(called("/api/customers?query=0772&cursor=c2&limit=10")).toBe(true);
    await user.click(screen.getByRole("button", { name: "Go to previous page" }));
    expect(await screen.findByText("Sarah Namutebi")).toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Find a customer" }));
    await user.type(screen.getByRole("searchbox", { name: "Find a customer" }), "zzz");
    expect(await screen.findByText("No customer matches")).toBeInTheDocument();
  });

  it("counts every customer for the title, lays out the reference columns and exports the page", async () => {
    const page2 = Array.from({ length: 3 }, (_, i) => customerSummary({ id: `acc-p${i}`, full_name: `Page Two ${i}`, identity_status: i === 0 ? "not_started" : "verified" }));
    stub((url) => {
      if (url.searchParams.get("limit") === "100")
        return url.searchParams.get("cursor") === "p2" ? jsonResponse(200, { items: page2, next_cursor: null }) : jsonResponse(200, { items: people, next_cursor: "p2" });
      return jsonResponse(200, { items: people, next_cursor: null });
    });
    const { container } = renderAs(<CustomerList />, staffMe(["loan_officer"]));
    expect(await screen.findByRole("heading", { level: 1, name: "Customers (5)" })).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("columnheader")
        .map((h) => h.textContent?.replace(/, sort or hide .*$/, ""))
        .filter(Boolean),
    ).toEqual(["Customer", "Customer ID", "ID check", "Joined", "Actions"]);
    expect(screen.getByRole("button", { name: "Open menu for James Okello" })).toBeInTheDocument();
    // The loan book feeds the "With a loan now" and "Behind on payments" cards.
    expect(called("/api/portfolio")).toBe(true);
    const url = vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await userEvent.setup().click(screen.getByRole("button", { name: "Export" }));
    expect(url).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
    await expectNoAxeViolations(container);
  });

  it("explains a rejected search and other errors", async () => {
    stub(() => jsonResponse(422, { error: "invalid_request", detail: "bad cursor" }));
    renderAs(<CustomerList />, staffMe(["loan_officer"]));
    expect(await screen.findByText(/That search wasn't accepted/)).toBeInTheDocument();
  });
});

describe("CustomerProfile", () => {
  const loans = [
    loan({
      id: "loan-now",
      status: "active",
      balance: "420000",
      payments: [
        ...loan().payments,
        {
          id: "pay-x",
          kind: "repayment",
          amount: "50000",
          status: "succeeded",
          created_at: "2026-11-02T09:00:00Z",
          updated_at: "2026-11-02T09:00:00Z",
          method: "mobile_money",
          pay_from: "**********999",
          checkout_url: null,
        },
        {
          id: "pay-card",
          kind: "repayment",
          amount: "50000",
          status: "failed",
          created_at: "2026-11-03T09:00:00Z",
          updated_at: "2026-11-03T09:00:00Z",
          method: "card",
          pay_from: null,
          checkout_url: "https://x",
        },
      ],
    }),
    loan({ id: "loan-old", status: "repaid", balance: "0", closed_at: "2026-09-01T09:00:00Z", accepted_at: "2026-06-01T09:00:00Z" }),
  ];

  function handler(overrides: Record<string, () => Response> = {}) {
    return (url: URL) => {
      for (const [path, make] of Object.entries(overrides)) if (url.pathname === path) return make();
      if (url.pathname === "/api/customers/acc-sarah") return jsonResponse(200, customer());
      if (url.pathname === "/api/loans") return jsonResponse(200, loans);
      if (url.pathname === "/api/data-requests") return jsonResponse(200, [dataRequest(), dataRequest({ id: "dr-other", borrower_id: "acc-james" })]);
      if (url.pathname === "/api/borrowers/acc-sarah/borrowing-limit") return jsonResponse(200, borrowerLimit());
      throw new Error(`Unexpected fetch ${url}`);
    };
  }

  it("lists repayment numbers other than the primary", () => {
    expect(repaymentNumbers(loans, "**********789")).toEqual(["**********999"]);
  });

  it("shows the borrower's chosen photo with its not-verified label", async () => {
    stub(handler({ "/api/customers/acc-sarah": () => jsonResponse(200, customer({ avatar_version: 2 })) }));
    renderAs(<CustomerProfile customerId="acc-sarah" />, staffMe(["credit_manager"]));
    expect(await screen.findByRole("heading", { level: 1, name: "Sarah Namutebi" })).toBeInTheDocument();
    expect(screen.getByTestId("person-avatar-photo")).toHaveAttribute("src", "/api/customers/acc-sarah/avatar?v=2");
    expect(screen.getByText("Profile photo (chosen by borrower, not verified)")).toBeInTheDocument();
  });

  it("shows initials and no photo label when the borrower has no photo", async () => {
    stub(handler());
    renderAs(<CustomerProfile customerId="acc-sarah" />, staffMe(["credit_manager"]));
    expect(await screen.findByRole("heading", { level: 1, name: "Sarah Namutebi" })).toBeInTheDocument();
    expect(screen.queryByTestId("person-avatar-photo")).toBeNull();
    expect(screen.queryByText("Profile photo (chosen by borrower, not verified)")).toBeNull();
  });

  it("shows the header, figures, identity and payment methods, axe clean", async () => {
    const user = userEvent.setup();
    stub(handler());
    const { container } = renderAs(<CustomerProfile customerId="acc-sarah" />, staffMe(["credit_manager"]));
    expect(await screen.findByRole("heading", { level: 1, name: "Sarah Namutebi" })).toBeInTheDocument();
    expect(screen.getAllByText("sarah@example.com").length).toBeGreaterThan(0);
    const figures = screen.getByRole("region", { name: "Customer figures" });
    await waitFor(() => expect(figures).toHaveTextContent("Owes nowUGX 420,000"));
    await waitFor(() => expect(figures).toHaveTextContent("Borrowing limitUGX 400,000"));
    expect(figures).toHaveTextContent("2 in total");
    expect(screen.getByText("**********67AB")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open ID check" })).toHaveAttribute("href", "/requests/id-checks/acc-sarah");
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole("tab", { name: "Payment methods" }));
    const methods = screen.getByTestId("payment-methods");
    expect(methods).toHaveTextContent("Primary");
    expect(methods).toHaveTextContent("payouts and repayments");
    expect(methods).toHaveTextContent("**********999");
    expect(methods).toHaveTextContent("Has paid by card");
    expect(called("/api/loans?borrower_id=acc-sarah")).toBe(true);
    // Credit managers don't read data requests (admin, operations, auditor do).
    expect(screen.queryByRole("tab", { name: /Data requests/ })).not.toBeInTheDocument();
    expect(called("/api/data-requests")).toBe(false);
  });

  it("shows loans with links, the limit panel and a merged timeline", async () => {
    const user = userEvent.setup();
    stub(handler());
    renderAs(<CustomerProfile customerId="acc-sarah" />, staffMe(["credit_manager"]));
    await screen.findByRole("heading", { level: 1 });
    await user.click(await screen.findByRole("tab", { name: /^Loans\s*2$/ }));
    expect(screen.getByRole("link", { name: "Loan loan-now" })).toHaveAttribute("href", "/loans/loan-now");
    expect(screen.getByText("UGX 420,000", { selector: "td span" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Applications" }));
    expect(screen.getByRole("link", { name: "Application loan-now" })).toHaveAttribute("href", "/requests/applications/loan-now");
    await user.click(screen.getByRole("tab", { name: "Borrowing limit" }));
    expect(await screen.findByTestId("limit-panel")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Timeline" }));
    const timeline = screen.getByRole("group", { name: "Customer timeline, newest first" });
    expect(timeline).toHaveTextContent("Account created");
    expect(timeline).toHaveTextContent("Identity verified");
    expect(timeline).toHaveTextContent("Repayment failed");
    expect(timeline).toHaveTextContent("Loan loan-old closed");
  });

  it("shows this borrower's data requests to roles that may read them, without the limit tab", async () => {
    const user = userEvent.setup();
    stub(handler());
    renderAs(<CustomerProfile customerId="acc-sarah" />, staffMe(["operations"]));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("tab", { name: "Borrowing limit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Applications" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("tab", { name: /^Data requests\s*1$/ }));
    expect(screen.getByTestId("data-request-dr-1")).toHaveTextContent("Copy of my data");
    expect(screen.queryByTestId("data-request-dr-other")).not.toBeInTheDocument();
  });

  it("shows empty loans and a loans error with Retry", async () => {
    const user = userEvent.setup();
    let fail = true;
    stub(handler({ "/api/loans": () => (fail ? jsonResponse(502, { error: "backend_unavailable", detail: "" }) : jsonResponse(200, [])) }));
    renderAs(<CustomerProfile customerId="acc-sarah" />, staffMe(["auditor"]));
    await screen.findByRole("heading", { level: 1 });
    await user.click(await screen.findByRole("tab", { name: /^Loans/ }));
    expect(await screen.findByText("Couldn't load this customer's loans")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No loans yet")).toBeInTheDocument();
  });

  it("says when no borrower has that id", async () => {
    stub(() => jsonResponse(404, { error: "not_found", detail: "customer not found" }));
    renderAs(<CustomerProfile customerId="acc-none" />, staffMe(["auditor"]));
    expect(await screen.findByText("No borrower with that id")).toBeInTheDocument();
    expect(called("/api/loans")).toBe(false);
  });
});

describe("CustomerQuickView", () => {
  it("shows who, what they owe and how to reach them, and links to the full profile", async () => {
    const { CustomerQuickView } = await import("./CustomerQuickView");
    const current = loan({ id: "loan-now", status: "active", balance: "234000", days_overdue: 9, amount_overdue: "78000", borrower_id: "acc-sarah" });
    stub((url) => {
      if (url.pathname === "/api/customers/acc-sarah") return jsonResponse(200, customer());
      if (url.pathname === "/api/loans") return jsonResponse(200, [current]);
      return jsonResponse(404, { error: "not_found" });
    });
    const onOpenLoan = vi.fn();
    const { container } = renderAs(<CustomerQuickView customerId="acc-sarah" onOpenLoan={onOpenLoan} />, staffMe(["operations"]));
    expect(await screen.findByRole("heading", { level: 2, name: "Sarah Namutebi" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Paid").closest("div")).toHaveTextContent("UGX"));
    expect(screen.getByText("Late").closest("div")).toHaveTextContent("9 days");
    expect(screen.getByRole("link", { name: /Open full profile/ })).toHaveAttribute("href", "/customers/acc-sarah");
    await userEvent.setup().click(screen.getByRole("button", { name: /Open this loan/ }));
    expect(onOpenLoan).toHaveBeenCalledWith("loan-now");
    await expectNoAxeViolations(container);
  });
});
