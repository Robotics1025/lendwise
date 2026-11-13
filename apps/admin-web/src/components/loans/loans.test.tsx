import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notify } from "@/components/app/notify";
import { loansHref, loanStatus, paymentMethodLine } from "@/lib/loans";
import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { router } from "@/test/next-mocks";
import { jsonResponse, renderAs } from "@/test/render";
import { collectionItem, customer, customerSummary, loan, loanDetail, staffPayment } from "@/test/servicing-fixtures";

import { clearBorrowerNames } from "../BorrowerName";
import { LoanDetail, mergePayments } from "./LoanDetail";
import { LoansView, type LoansViewState } from "./LoansView";
import { celebrate } from "@/components/app/SuccessOverlay";

vi.mock("@/components/app/SuccessOverlay", async (real) => ({ ...(await real<object>()), celebrate: vi.fn() }));

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;
let fetchMock: ReturnType<typeof vi.fn>;
function stub(handler: Handler) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(new URL(String(input), "http://localhost"), init));
  vi.stubGlobal("fetch", fetchMock);
}
const writes = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "POST");
const calls = (prefix: string) => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith(prefix));

beforeEach(() => {
  clearBorrowerNames();
  router.replace.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const BOOK = [
  loan({ id: "loan-a", status: "awaiting_payout", payout_status: "held", borrower_id: "acc-a", accepted_at: "2026-11-10T08:00:00Z" }),
  loan({ id: "loan-b", status: "payout_failed", payout_status: "failed", borrower_id: "acc-b", accepted_at: "2026-11-09T08:00:00Z" }),
  loan({ id: "loan-c", status: "active", days_overdue: 0, borrower_id: "acc-c", accepted_at: "2026-11-08T08:00:00Z" }),
  loan({ id: "loan-d", status: "active", days_overdue: 9, amount_overdue: "140000", borrower_id: "acc-sarah", accepted_at: "2026-11-07T08:00:00Z" }),
  loan({ id: "loan-e", status: "repaid", balance: "0", next_due_date: null, next_due_amount: null, borrower_id: "acc-e", accepted_at: "2026-11-06T08:00:00Z" }),
];

const PAYMENTS = [
  staffPayment({ id: "p-unknown", status: "unknown", loan_id: "loan-1", created_at: "2026-11-10T09:00:00Z" }),
  staffPayment({ id: "p-card", status: "failed", method: "card", msisdn: "", reason: "amount mismatch", loan_id: "loan-2", created_at: "2026-11-09T09:00:00Z" }),
  staffPayment({ id: "p-payout", kind: "payout", amount: "490000", status: "succeeded", loan_id: "loan-3", msisdn: "**********456", created_at: "2026-11-08T09:00:00Z" }),
];

const LATE = [
  collectionItem({ loan_id: "loan-x", days_overdue: 40, bucket: "31+", borrower_id: "acc-sarah" }),
  collectionItem({ loan_id: "loan-y", days_overdue: 12, bucket: "8-30" }),
  collectionItem({ loan_id: "loan-z", days_overdue: 3, bucket: "1-7" }),
];

function backend(extra?: Handler): Handler {
  return (url, init) => {
    if (url.pathname === "/api/loans") {
      const status = url.searchParams.get("status");
      const borrower = url.searchParams.get("borrower_id");
      let items = BOOK;
      if (status) items = items.filter((l) => l.status === status);
      if (borrower) items = items.filter((l) => l.borrower_id === borrower);
      return jsonResponse(200, items);
    }
    if (url.pathname === "/api/payments") {
      if (url.searchParams.get("offset") === "50") return jsonResponse(200, { items: [staffPayment({ id: "p-old", created_at: "2026-10-01T09:00:00Z" })], next_offset: null });
      const status = url.searchParams.get("status");
      const kind = url.searchParams.get("kind");
      const items = PAYMENTS.filter((p) => (!status || p.status === status) && (!kind || p.kind === kind));
      return jsonResponse(200, { items, next_offset: !status && !kind ? 50 : null });
    }
    if (url.pathname === "/api/collections") return jsonResponse(200, { items: LATE, next_offset: null });
    if (url.pathname.startsWith("/api/customers/")) {
      const id = decodeURIComponent(url.pathname.split("/").pop()!);
      return jsonResponse(200, customer({ id, full_name: id === "acc-sarah" ? "Sarah Namutebi" : `Borrower ${id}` }));
    }
    if (extra) return extra(url, init);
    throw new Error(`Unexpected fetch ${url}`);
  };
}

const view = (over: Partial<LoansViewState> = {}): LoansViewState => ({ tab: "all", status: "all", kind: "", ...over });

describe("plain words", () => {
  it("names loan statuses, payment methods and addresses the way staff read them", () => {
    expect(loanStatus({ status: "active", days_overdue: 9 })).toEqual({ label: "Late, 9 days", tone: "danger" });
    expect(loanStatus({ status: "payout_failed", days_overdue: 0 }).label).toBe("Money not sent");
    expect(loanStatus({ status: "repaid", days_overdue: 0 }).label).toBe("Paid off");
    expect(paymentMethodLine(staffPayment({ msisdn: "**********111" }))).toBe("Mobile money from **********111");
    expect(paymentMethodLine(staffPayment({ method: "card", msisdn: "" }))).toBe("Card");
    expect(paymentMethodLine(staffPayment({ kind: "payout", msisdn: "" }), "**********456")).toBe("Mobile money to **********456");
    expect(loansHref({ tab: "all", status: "payout_failed" })).toBe("/loans?status=payout_failed");
    expect(loansHref({ tab: "payments", kind: "payout" })).toBe("/loans?tab=payments&kind=payout");
    expect(loansHref({ tab: "late", status: "active" })).toBe("/loans?tab=late");
  });
});

describe("Loans: All loans", () => {
  it("shows the four counts and the loan book with names, amounts and plain statuses, axe clean", async () => {
    stub(backend());
    const { container } = renderAs(<LoansView initial={view()} />, staffMe(["loan_officer"]));
    const table = await screen.findByRole("table", { name: "All loans" });
    expect(within(table).getAllByRole("row")).toHaveLength(6);
    expect(within(table).getByText("Late, 9 days")).toBeInTheDocument();
    expect(within(table).getByText("Money not sent")).toBeInTheDocument();
    expect(within(table).getByText("Paid off")).toBeInTheDocument();
    expect(await within(table).findByText("Sarah Namutebi")).toBeInTheDocument();
    const glance = screen.getByRole("region", { name: "Loan book at a glance" });
    expect(within(glance).getByText("Money not sent").closest("[data-slot=stat-card]")).toHaveTextContent("1");
    expect(within(glance).getByRole("link", { name: "See late payers" })).toHaveAttribute("href", "/loans?tab=late");
    await expectNoAxeViolations(container);
  });

  it("filters by status through the backend (Late is active with days late) and keeps it in the address", async () => {
    const user = userEvent.setup();
    stub(backend());
    renderAs(<LoansView initial={view()} />, staffMe(["auditor"]));
    await screen.findByRole("table", { name: "All loans" });
    await user.click(screen.getByRole("combobox", { name: "Status" }));
    await user.click(await screen.findByRole("option", { name: "Late" }));
    const table = await screen.findByRole("table", { name: "Loans: Late" });
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(2));
    expect(calls("/api/loans").some((u) => u.includes("status=active"))).toBe(true);
    expect(router.replace).toHaveBeenLastCalledWith("/loans?status=overdue", { scroll: false });
  });

  it("opens on the status from the address and says when nobody matches", async () => {
    stub((url) => (url.pathname === "/api/loans" ? jsonResponse(200, url.searchParams.get("status") ? [] : BOOK) : jsonResponse(200, customer())));
    renderAs(<LoansView initial={view({ status: "repaid" })} />, staffMe(["loan_officer"]));
    expect(await screen.findByText("Nothing matches")).toBeInTheDocument();
  });

  it("finds loans by reference here and by customer name through the customer search", async () => {
    const user = userEvent.setup();
    stub(
      backend((url) => {
        if (url.pathname === "/api/customers") return jsonResponse(200, { items: url.searchParams.get("query") === "sarah" ? [customerSummary()] : [], next_cursor: null });
        throw new Error(`Unexpected fetch ${url}`);
      }),
    );
    renderAs(<LoansView initial={view()} />, staffMe(["credit_manager"]));
    await screen.findByRole("table", { name: "All loans" });
    const box = screen.getByRole("searchbox", { name: "Find a loan" });
    await user.type(box, "loan-c");
    await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2));
    expect(screen.getByRole("table")).toHaveTextContent("loan-c");
    await user.clear(box);
    await user.type(box, "sarah");
    await waitFor(() => expect(screen.getByRole("table")).toHaveTextContent("loan-d"));
    await waitFor(() => expect(calls("/api/loans").some((u) => u.includes("borrower_id=acc-sarah"))).toBe(true));
    await user.clear(box);
    await user.type(box, "nobody");
    expect(await screen.findByText("Nothing matches")).toBeInTheDocument();
    // Types three searches; slow under a full parallel run.
  }, 15_000);

  it("pages 10 loans at a time", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 30 }, (_, i) => loan({ id: `loan-${String(i).padStart(3, "0")}`, accepted_at: `2026-10-${String(30 - i).padStart(2, "0")}T08:00:00Z` }));
    stub((url) => (url.pathname === "/api/loans" ? jsonResponse(200, many) : jsonResponse(200, customer())));
    renderAs(<LoansView initial={view()} />, staffMe(["loan_officer"]));
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(11);
    expect(screen.getByRole("heading", { level: 2, name: "All loans (30)" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Page 3" }));
    expect(screen.getByText("Showing 21–30 of 30")).toBeInTheDocument();
  });

  it("shows a failed load with Retry", async () => {
    const user = userEvent.setup();
    let fail = true;
    stub((url) => (url.pathname === "/api/loans" ? (fail ? jsonResponse(502, { error: "backend_unavailable", detail: "down" }) : jsonResponse(200, BOOK)) : jsonResponse(200, customer())));
    renderAs(<LoansView initial={view()} />, staffMe(["loan_officer"]));
    expect(await screen.findByText("Couldn't load all loans")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table", { name: "All loans" })).toBeInTheDocument();
  });
});

describe("Loans: Payments", () => {
  it("lists payouts and repayments with method, number, status and reason; read-only roles get no actions", async () => {
    stub(backend());
    const { container } = renderAs(<LoansView initial={view({ tab: "payments" })} />, staffMe(["auditor"]));
    const table = await screen.findByRole("table", { name: "Payments" });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(table).toHaveTextContent("Provider reported a different amount or currency; nothing was credited");
    expect(table).toHaveTextContent("Mobile money to **********456");
    expect(table).toHaveTextContent("Needs checking");
    expect(screen.queryByRole("button", { name: /Check now/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load more" })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("filters what and status through the API and the method in the browser, and loads more", async () => {
    const user = userEvent.setup();
    stub(backend());
    renderAs(<LoansView initial={view({ tab: "payments", kind: "payout" })} />, staffMe(["loan_officer"]));
    await waitFor(() => expect(calls("/api/payments").some((u) => u.includes("kind=payout"))).toBe(true));
    expect(within(await screen.findByRole("table", { name: "Payments" })).getAllByRole("row")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /Filter/ }));
    await user.click(screen.getByRole("combobox", { name: "What" }));
    await user.click(await screen.findByRole("option", { name: "Payouts and repayments" }));
    expect(router.replace).toHaveBeenLastCalledWith("/loans?tab=payments", { scroll: false });
    await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(4));
    await user.click(screen.getByRole("combobox", { name: "Paid with" }));
    await user.click(await screen.findByRole("option", { name: "Card" }));
    await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(calls("/api/payments").some((u) => u.includes("offset=50"))).toBe(true));
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("lets operations ask the provider again, with an Idempotency-Key and a toast", async () => {
    const user = userEvent.setup();
    const toast = vi.spyOn(notify, "success");
    stub(
      backend((url, init) => {
        if (init?.method === "POST") return jsonResponse(200, loanDetail(loan({ id: "loan-1" }), [{ ...PAYMENTS[0], status: "succeeded" }]));
        throw new Error(`Unexpected fetch ${url}`);
      }),
    );
    renderAs(<LoansView initial={view({ tab: "payments" })} />, staffMe(["operations"]));
    const check = await screen.findByRole("button", { name: /Check now.*repayment p-unknown/ });
    expect(screen.getAllByRole("button", { name: /Check now/ })).toHaveLength(1);
    await user.click(check);
    const dialog = screen.getByRole("alertdialog", { name: "Check this payment with the provider?" });
    await user.click(within(dialog).getByRole("button", { name: "Check now" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][0]).toBe("/api/loans/loan-1/payments/p-unknown/reconcile");
    expect(writes()[0][1].headers["Idempotency-Key"]).toMatch(/^reconcile-/);
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Checked with the provider", "Repayment is now: Done"));
    expect(await within(screen.getByRole("table")).findAllByText("Done")).not.toHaveLength(0);
  });
});

describe("Loans: Late payers", () => {
  it("lists who is late, how late and by how much, filters by how late, axe clean", async () => {
    const user = userEvent.setup();
    stub(backend());
    const { container } = renderAs(<LoansView initial={view({ tab: "late" })} />, staffMe(["auditor"]));
    const table = await screen.findByRole("table", { name: "Late payers" });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(table).toHaveTextContent("40 days late");
    expect(await within(table).findByText("Sarah Namutebi")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Reminders go out by themselves");
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole("combobox", { name: "How late" }));
    await user.click(await screen.findByRole("option", { name: "8 to 30 days" }));
    await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2));
    expect(screen.getByRole("table")).toHaveTextContent("12 days late");
  });

  it("switching tabs updates the address", async () => {
    const user = userEvent.setup();
    stub(backend());
    renderAs(<LoansView initial={view()} />, staffMe(["loan_officer"]));
    await screen.findByRole("table", { name: "All loans" });
    await user.click(screen.getByRole("tab", { name: /Late payers/ }));
    expect(router.replace).toHaveBeenLastCalledWith("/loans?tab=late", { scroll: false });
    expect(await screen.findByRole("table", { name: "Late payers" })).toBeInTheDocument();
  });
});

describe("Loan detail", () => {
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

  it("shows what is owed, the figures, payments, schedule and journal to a reader without actions, axe clean", async () => {
    const user = userEvent.setup();
    stub((url) => (url.pathname === "/api/loans/loan-d" ? jsonResponse(200, detail) : jsonResponse(200, customer())));
    const { container } = renderAs(<LoanDetail loanId="loan-d" />, staffMe(["auditor"]));
    expect(await screen.findByRole("heading", { level: 1, name: "Loan loan-d" })).toBeInTheDocument();
    expect(screen.getByText("Late, 9 days")).toBeInTheDocument();
    const figures = screen.getByRole("region", { name: "Loan figures" });
    expect(within(figures).getByRole("region", { name: "Still owed" })).toHaveTextContent("UGX 420,000");
    expect(figures).toHaveTextContent("Money sentUGX 490,000");
    expect(figures).toHaveTextContent("Paid so farUGX 140,000");
    expect(figures).toHaveTextContent("9 days behind");
    expect(await screen.findByRole("link", { name: "Sarah Namutebi" })).toHaveAttribute("href", "/customers/acc-sarah");
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole("tab", { name: /Payments/ }));
    const payments = screen.getByRole("heading", { name: "Payments" }).closest("[data-slot=card]") as HTMLElement;
    expect(payments).toHaveTextContent("Repayment: UGX 140,000, failed");
    expect(payments).toHaveTextContent("Card checkout expired (unpaid after 30 minutes)");
    expect(payments).toHaveTextContent("Mobile money from **********111");
    expect(payments).toHaveTextContent("Mobile money to **********456");
    expect(screen.queryByRole("button", { name: /Check with provider/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Schedule/ }));
    expect(within(screen.getByRole("table", { name: "Payment schedule" })).getAllByRole("row")).toHaveLength(5);
    await user.click(screen.getByRole("tab", { name: /Journal/ }));
    expect(screen.getByText("Loan paid out")).toBeInTheDocument();
  });

  it("lets operations check an open payment with the provider after confirming", async () => {
    const user = userEvent.setup();
    const after = loanDetail(card, detail.payments.map((p) => (p.id === "pay-rep-2" ? { ...p, status: "succeeded" as const } : p)));
    stub((url, init) => {
      if (init?.method === "POST") return jsonResponse(200, after);
      return url.pathname === "/api/loans/loan-d" ? jsonResponse(200, detail) : jsonResponse(200, customer());
    });
    renderAs(<LoanDetail loanId="loan-d" />, staffMe(["operations"]));
    await user.click(await screen.findByRole("tab", { name: /Payments/ }));
    const check = screen.getByRole("button", { name: /Check with provider.*repayment pay-rep-2/ });
    expect(screen.getAllByRole("button", { name: /Check with provider/ })).toHaveLength(1);
    await user.click(check);
    const dialog = screen.getByRole("alertdialog", { name: "Check this payment with the provider?" });
    expect(dialog).toHaveTextContent("never sends a new reference");
    await user.click(within(dialog).getByRole("button", { name: "Check now" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][0]).toBe("/api/loans/loan-d/payments/pay-rep-2/reconcile");
    await waitFor(() => expect(screen.queryByRole("button", { name: /Check with provider/ })).not.toBeInTheDocument());
  });

  it("only operations can send held money; a refusal while sending is off stays in the dialog", async () => {
    const user = userEvent.setup();
    const held = loanDetail(loan({ id: "loan-a", status: "awaiting_payout", payout_status: "held", payments: [{ id: "pay-out-9", kind: "payout", amount: "490000", status: "held", created_at: "2026-11-10T08:00:00Z", updated_at: "2026-11-10T08:00:00Z", method: "mobile_money", pay_from: null, checkout_url: null }] }));
    stub((url, init) => {
      if (init?.method === "POST") return jsonResponse(422, { error: "invalid_request", detail: "payouts are switched off; a human must approve enabling them" });
      return url.pathname === "/api/loans/loan-a" ? jsonResponse(200, held) : jsonResponse(200, customer());
    });
    const first = renderAs(<LoanDetail loanId="loan-a" />, staffMe(["loan_officer"]));
    expect(await screen.findByText(/Operations staff can send it/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Send the money/ })).not.toBeInTheDocument();
    first.unmount();

    renderAs(<LoanDetail loanId="loan-a" />, staffMe(["operations"]));
    await user.click(await screen.findByRole("button", { name: "Send the money" }));
    const dialog = screen.getByRole("alertdialog", { name: "Send the money now?" });
    expect(dialog).toHaveTextContent("UGX 490,000");
    await user.click(within(dialog).getByRole("button", { name: "Send money" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("sending is switched off");
    expect(writes()[0][0]).toBe("/api/loans/loan-a/payout");
  });

  it("sends failed money again and reuses the key after a network error", async () => {
    const user = userEvent.setup();
    const failed = loanDetail(loan({ id: "loan-b", status: "payout_failed", payout_status: "failed" }));
    let n = 0;
    stub((url, init) => {
      if (init?.method === "POST") {
        n += 1;
        return n === 1 ? jsonResponse(504, { error: "backend_timeout", detail: "slow" }) : jsonResponse(200, failed.loan);
      }
      return url.pathname === "/api/loans/loan-b" ? jsonResponse(200, failed) : jsonResponse(200, customer());
    });
    renderAs(<LoanDetail loanId="loan-b" />, staffMe(["operations"]));
    await user.click(await screen.findByRole("button", { name: "Send the money again" }));
    const dialog = screen.getByRole("alertdialog", { name: "Send the money again?" });
    await user.click(within(dialog).getByRole("button", { name: "Send again" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Confirming again is safe");
    await user.click(within(dialog).getByRole("button", { name: "Send again" }));
    await waitFor(() => expect(celebrate).toHaveBeenCalledWith(expect.objectContaining({ title: "Money sent again", description: expect.stringContaining("new reference") })));
    const keys = writes().map((c) => c[1].headers["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("shows not found without Retry", async () => {
    stub(() => jsonResponse(404, { error: "not_found", detail: "loan x not found" }));
    renderAs(<LoanDetail loanId="x" />, staffMe(["auditor"]));
    expect(await screen.findByText("Couldn't load this loan")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });
});
