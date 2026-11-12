import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";
import { customer, customerSummary, loan, loanDetail, staffPayment } from "@/test/servicing-fixtures";

import { clearBorrowerNames } from "../BorrowerName";
import { LoanList } from "./LoanList";
import { LoanPage, mergePayments } from "./LoanPage";

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;
let fetchMock: ReturnType<typeof vi.fn>;
function stub(handler: Handler) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(new URL(String(input), "http://localhost"), init));
  vi.stubGlobal("fetch", fetchMock);
}
const writes = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "POST");

beforeEach(() => clearBorrowerNames());
afterEach(() => vi.unstubAllGlobals());

const BOOK = [
  loan({ id: "loan-a", status: "awaiting_payout", payout_status: "held", borrower_id: "acc-a", accepted_at: "2026-11-10T08:00:00Z" }),
  loan({ id: "loan-b", status: "payout_failed", payout_status: "failed", borrower_id: "acc-b", accepted_at: "2026-11-09T08:00:00Z" }),
  loan({ id: "loan-c", status: "active", days_overdue: 0, borrower_id: "acc-c", accepted_at: "2026-11-08T08:00:00Z" }),
  loan({ id: "loan-d", status: "active", days_overdue: 9, amount_overdue: "140000", borrower_id: "acc-sarah", accepted_at: "2026-11-07T08:00:00Z" }),
  loan({ id: "loan-e", status: "repaid", balance: "0", next_due_date: null, next_due_amount: null, borrower_id: "acc-e", accepted_at: "2026-11-06T08:00:00Z" }),
];

function bookHandler(extra?: Handler): Handler {
  return (url, init) => {
    if (url.pathname === "/api/loans") {
      const status = url.searchParams.get("status");
      const borrower = url.searchParams.get("borrower_id");
      let items = BOOK;
      if (status) items = items.filter((l) => l.status === status);
      if (borrower) items = items.filter((l) => l.borrower_id === borrower);
      return jsonResponse(200, items);
    }
    if (url.pathname.startsWith("/api/customers/")) {
      const id = decodeURIComponent(url.pathname.split("/").pop()!);
      return jsonResponse(200, customer({ id, full_name: id === "acc-sarah" ? "Sarah Namutebi" : `Borrower ${id}` }));
    }
    if (extra) return extra(url, init);
    throw new Error(`Unexpected fetch ${url}`);
  };
}

describe("LoanList", () => {
  it("lists the loan book with counts, borrower names and status chips, axe clean", async () => {
    stub(bookHandler());
    const { container } = renderAs(<LoanList />, staffMe(["loan_officer"]));
    const table = await screen.findByRole("table", { name: "All loans" });
    expect(within(table).getAllByRole("row")).toHaveLength(6);
    expect(within(table).getByText("Overdue · 9 days")).toBeInTheDocument();
    expect(within(table).getByText("Payout failed")).toBeInTheDocument();
    expect(await within(table).findByText("Sarah Namutebi")).toBeInTheDocument();
    const pill = within(screen.getByRole("group", { name: "Loan status" })).getByRole("button", { name: /^Overdue/ });
    expect(pill).toHaveAttribute("aria-pressed", "false");
    expect(pill).toHaveTextContent("Overdue1");
    expect(screen.getByText(/Showing/)).toHaveTextContent("Showing 1–5 of 5");
    await expectNoAxeViolations(container);
  });

  it("filters by status with the backend status query; overdue is active with days overdue", async () => {
    const user = userEvent.setup();
    stub(bookHandler());
    renderAs(<LoanList />, staffMe(["auditor"]));
    await screen.findByRole("table", { name: "All loans" });
    const group = screen.getByRole("group", { name: "Loan status" });
    await user.click(within(group).getByRole("button", { name: /^Overdue/ }));
    const table = await screen.findByRole("table", { name: "Overdue" });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("status=active"))).toBe(true);
    await user.click(within(group).getByRole("button", { name: /^Payout failed/ }));
    expect(await screen.findByRole("table", { name: "Payout failed" })).toHaveTextContent("loan-b");
  });

  it("opens on the status from the address and shows an empty state", async () => {
    stub((url) => (url.pathname === "/api/loans" ? jsonResponse(200, url.searchParams.get("status") ? [] : BOOK) : jsonResponse(200, customer())));
    renderAs(<LoanList initialFilter="repaid" />, staffMe(["loan_officer"]));
    expect(await screen.findByText("Repaid: nothing here")).toBeInTheDocument();
  });

  it("searches by loan reference locally and by borrower name through the customer search", async () => {
    const user = userEvent.setup();
    stub(
      bookHandler((url) => {
        if (url.pathname === "/api/customers") return jsonResponse(200, { items: url.searchParams.get("query") === "sarah" ? [customerSummary()] : [], next_cursor: null });
        throw new Error(`Unexpected fetch ${url}`);
      }),
    );
    renderAs(<LoanList />, staffMe(["credit_manager"]));
    await screen.findByRole("table", { name: "All loans" });
    const box = screen.getByRole("searchbox", { name: "Find a loan" });
    await user.type(box, "loan-c{Enter}");
    await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2));
    expect(screen.getByRole("table")).toHaveTextContent("loan-c");
    await user.clear(box);
    await user.type(box, "sarah{Enter}");
    await waitFor(() => expect(screen.getByRole("table")).toHaveTextContent("loan-d"));
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("borrower_id=acc-sarah"))).toBe(true);
    await user.clear(box);
    await user.type(box, "nobody{Enter}");
    expect(await screen.findByText("No loan matches your search")).toBeInTheDocument();
  });

  it("pages 25 rows at a time", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 30 }, (_, i) => loan({ id: `loan-${String(i).padStart(3, "0")}`, borrower_id: "acc-sarah", accepted_at: `2026-10-${String(30 - i).padStart(2, "0")}T08:00:00Z` }));
    stub((url) => (url.pathname === "/api/loans" ? jsonResponse(200, many) : jsonResponse(200, customer())));
    renderAs(<LoanList />, staffMe(["loan_officer"]));
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(26);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(6);
    expect(screen.getByText(/Showing/)).toHaveTextContent("Showing 26–30 of 30");
  });

  it("shows the error with Retry", async () => {
    const user = userEvent.setup();
    let fail = true;
    stub((url) => (url.pathname === "/api/loans" ? (fail ? jsonResponse(502, { error: "backend_unavailable", detail: "down" }) : jsonResponse(200, BOOK)) : jsonResponse(200, customer())));
    renderAs(<LoanList />, staffMe(["loan_officer"]));
    expect(await screen.findByText("Couldn't load loans")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });
});

describe("LoanPage", () => {
  const card = loan({
    id: "loan-d",
    days_overdue: 9,
    amount_overdue: "140000",
    payments: [
      ...loan().payments,
      { id: "pay-card-1", kind: "repayment", amount: "140000", status: "failed", created_at: "2026-11-01T09:00:00Z", updated_at: "2026-11-01T09:30:00Z", method: "card", pay_from: null, checkout_url: "https://checkout.example/x" },
      { id: "pay-rep-2", kind: "repayment", amount: "140000", status: "unknown", created_at: "2026-11-02T09:00:00Z", updated_at: "2026-11-02T09:00:30Z", method: "mobile_money", pay_from: "**********111", checkout_url: null },
    ],
  });
  const detail = loanDetail(card, [
    staffPayment({ id: "pay-rep-2", status: "unknown", msisdn: "**********111", created_at: "2026-11-02T09:00:00Z", loan_id: "loan-d" }),
    staffPayment({ id: "pay-card-1", status: "failed", method: "card", msisdn: "", reason: "checkout expired", created_at: "2026-11-01T09:00:00Z", loan_id: "loan-d" }),
    staffPayment({ id: "pay-rep-1", loan_id: "loan-d" }),
    staffPayment({ id: "pay-out-1", kind: "payout", amount: "490000", msisdn: "**********456", created_at: "2026-10-01T08:00:00Z", loan_id: "loan-d" }),
  ]);

  it("merges both payment lists: number, method and reason", () => {
    const merged = mergePayments(detail);
    expect(merged.find((p) => p.id === "pay-card-1")).toMatchObject({ method: "card", reason: "checkout expired", checkout_url: "https://checkout.example/x" });
    expect(merged.find((p) => p.id === "pay-rep-2")).toMatchObject({ pay_from: "**********111", status: "unknown" });
  });

  it("shows the summary, payment timeline, schedule and journal for a reader without actions, axe clean", async () => {
    const user = userEvent.setup();
    stub((url) => (url.pathname === "/api/loans/loan-d" ? jsonResponse(200, detail) : jsonResponse(200, customer())));
    const { container } = renderAs(<LoanPage loanId="loan-d" />, staffMe(["auditor"]));
    expect(await screen.findByRole("heading", { level: 1, name: "Loan loan-d" })).toBeInTheDocument();
    const figures = screen.getByRole("region", { name: "Loan figures" });
    expect(figures).toHaveTextContent("PrincipalUGX 500,000");
    expect(figures).toHaveTextContent("Received by borrowerUGX 490,000");
    expect(figures).toHaveTextContent("BalanceUGX 420,000");
    expect(figures).toHaveTextContent("Paid so farUGX 140,000");
    expect(figures).toHaveTextContent("9 days · UGX 140,000");
    const timeline = screen.getByRole("list", { name: "Payments, newest first" });
    expect(within(timeline).getByTestId("payment-pay-card-1")).toHaveTextContent("Card");
    expect(within(timeline).getByTestId("payment-pay-card-1")).toHaveTextContent(/Card checkout expired/);
    expect(within(timeline).getByTestId("payment-pay-rep-2")).toHaveTextContent("From **********111");
    expect(within(timeline).getByTestId("payment-pay-out-1")).toHaveTextContent("To **********456");
    expect(screen.queryByRole("button", { name: /Check with provider/ })).not.toBeInTheDocument();
    expect(await screen.findByText("Sarah Namutebi")).toBeInTheDocument();
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole("tab", { name: "Schedule (4)" }));
    expect(within(screen.getByRole("table", { name: "Instalment schedule" })).getAllByRole("row")).toHaveLength(5);
    await user.click(screen.getByRole("tab", { name: "Journal (1)" }));
    expect(screen.getByText("Loan paid out")).toBeInTheDocument();
  });

  it("lets operations reconcile an open payment after confirming, with an Idempotency-Key", async () => {
    const user = userEvent.setup();
    const after = loanDetail(card, detail.payments.map((p) => (p.id === "pay-rep-2" ? { ...p, status: "succeeded" as const } : p)));
    stub((url, init) => {
      if (init?.method === "POST") return jsonResponse(200, after);
      return url.pathname === "/api/loans/loan-d" ? jsonResponse(200, detail) : jsonResponse(200, customer());
    });
    renderAs(<LoanPage loanId="loan-d" />, staffMe(["operations"]));
    const check = await screen.findByRole("button", { name: /Check with provider.*repayment pay-rep-2/ });
    expect(screen.getAllByRole("button", { name: /Check with provider/ })).toHaveLength(1);
    await user.click(check);
    const dialog = screen.getByRole("dialog", { name: "Check this payment with the provider?" });
    expect(dialog).toHaveTextContent("never sends a new reference");
    await user.click(within(dialog).getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/loans/loan-d/payments/pay-rep-2/reconcile");
    expect(init.headers["Idempotency-Key"]).toMatch(/^reconcile-/);
    expect(await screen.findByText(/the repayment is now succeeded/)).toBeInTheDocument();
  });

  it("gates Release payout to operations and explains a refusal while payouts are off", async () => {
    const user = userEvent.setup();
    const held = loanDetail(loan({ id: "loan-a", status: "awaiting_payout", payout_status: "held", payments: [{ id: "pay-out-9", kind: "payout", amount: "490000", status: "held", created_at: "2026-11-10T08:00:00Z", updated_at: "2026-11-10T08:00:00Z", method: "mobile_money", pay_from: null, checkout_url: null }] }));
    stub((url, init) => {
      if (init?.method === "POST") return jsonResponse(422, { error: "invalid_request", detail: "payouts are switched off; a human must approve enabling them" });
      return url.pathname === "/api/loans/loan-a" ? jsonResponse(200, held) : jsonResponse(200, customer());
    });
    const view = renderAs(<LoanPage loanId="loan-a" />, staffMe(["loan_officer"]));
    expect(await screen.findByText(/Operations staff can release it/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Release payout/ })).not.toBeInTheDocument();
    view.unmount();

    renderAs(<LoanPage loanId="loan-a" />, staffMe(["operations"]));
    await user.click(await screen.findByRole("button", { name: "Release payout…" }));
    const dialog = screen.getByRole("dialog", { name: "Release the payout?" });
    expect(dialog).toHaveTextContent("UGX 490,000");
    expect(within(dialog).getByRole("button", { name: "Go back" })).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Release payout" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("payouts are switched off");
    expect(writes()[0][0]).toBe("/api/loans/loan-a/payout");
  });

  it("retries a failed payout and reuses the key after a network error", async () => {
    const user = userEvent.setup();
    const failed = loanDetail(loan({ id: "loan-b", status: "payout_failed", payout_status: "failed" }));
    let calls = 0;
    stub((url, init) => {
      if (init?.method === "POST") {
        calls += 1;
        return calls === 1 ? jsonResponse(504, { error: "backend_timeout", detail: "slow" }) : jsonResponse(200, failed.loan);
      }
      return url.pathname === "/api/loans/loan-b" ? jsonResponse(200, failed) : jsonResponse(200, customer());
    });
    renderAs(<LoanPage loanId="loan-b" />, staffMe(["operations"]));
    await user.click(await screen.findByRole("button", { name: "Retry payout…" }));
    const dialog = screen.getByRole("dialog", { name: "Retry the failed payout?" });
    await user.click(within(dialog).getByRole("button", { name: "Retry payout" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Confirming again is safe");
    await user.click(within(dialog).getByRole("button", { name: "Retry payout" }));
    expect(await screen.findByText(/Payout sent again with a new reference/)).toBeInTheDocument();
    const keys = writes().map((c) => c[1].headers["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("shows not found without Retry", async () => {
    stub(() => jsonResponse(404, { error: "not_found", detail: "loan x not found" }));
    renderAs(<LoanPage loanId="x" />, staffMe(["auditor"]));
    expect(await screen.findByText("Couldn't load this loan")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });
});
