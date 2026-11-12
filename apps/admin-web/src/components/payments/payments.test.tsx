import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";
import { customer, loan, loanDetail, staffPayment } from "@/test/servicing-fixtures";

import { clearBorrowerNames } from "../BorrowerName";
import { PaymentList } from "./PaymentList";

let fetchMock: ReturnType<typeof vi.fn>;
function stub(handler: (url: URL, init?: RequestInit) => Response) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(new URL(String(input), "http://localhost"), init));
  vi.stubGlobal("fetch", fetchMock);
}
const paymentCalls = () => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("/api/payments"));

beforeEach(() => clearBorrowerNames());
afterEach(() => vi.unstubAllGlobals());

const ROWS = [
  staffPayment({ id: "p-unknown", status: "unknown", loan_id: "loan-1", created_at: "2026-11-10T09:00:00Z" }),
  staffPayment({ id: "p-card", status: "failed", method: "card", msisdn: "", reason: "amount mismatch", loan_id: "loan-2", created_at: "2026-11-09T09:00:00Z" }),
  staffPayment({ id: "p-payout", kind: "payout", amount: "490000", status: "succeeded", loan_id: "loan-3", msisdn: "**********456", created_at: "2026-11-08T09:00:00Z" }),
];

function handler(page2 = false) {
  return (url: URL) => {
    if (url.pathname === "/api/payments") {
      if (url.searchParams.get("offset") === "50") return jsonResponse(200, { items: [staffPayment({ id: "p-old", created_at: "2026-10-01T09:00:00Z" })], next_offset: null });
      const status = url.searchParams.get("status");
      const kind = url.searchParams.get("kind");
      const items = ROWS.filter((p) => (!status || p.status === status) && (!kind || p.kind === kind));
      return jsonResponse(200, { items, next_offset: page2 && !status && !kind ? 50 : null });
    }
    if (url.pathname.startsWith("/api/customers/")) return jsonResponse(200, customer());
    throw new Error(`Unexpected fetch ${url}`);
  };
}

describe("PaymentList", () => {
  it("lists payouts and repayments with method, number, provider status and reason, axe clean", async () => {
    stub(handler());
    const { container } = renderAs(<PaymentList />, staffMe(["auditor"]));
    const table = await screen.findByRole("table", { name: "Payments" });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    const card = screen.getByTestId("payment-row-p-card");
    expect(card).toHaveTextContent("Card");
    expect(card).toHaveTextContent("Provider reported a different amount or currency; nothing was credited");
    expect(screen.getByTestId("payment-row-p-payout")).toHaveTextContent("**********456");
    expect(screen.getByRole("region", { name: "Loaded payments by status" })).toHaveTextContent("Unknown, check again1");
    expect(screen.queryByRole("button", { name: /Check again/ })).not.toBeInTheDocument();
    await waitFor(() => expect(within(table).getAllByText("Sarah Namutebi").length).toBeGreaterThan(0));
    await expectNoAxeViolations(container);
  });

  it("filters kind and status through the API and method in the browser", async () => {
    const user = userEvent.setup();
    stub(handler());
    renderAs(<PaymentList />, staffMe(["loan_officer"]));
    await screen.findByRole("table", { name: "Payments" });
    await user.selectOptions(screen.getByLabelText("Kind"), "payout");
    await waitFor(() => expect(paymentCalls().at(-1)).toBe("/api/payments?kind=payout&limit=50"));
    expect(within(await screen.findByRole("table")).getAllByRole("row")).toHaveLength(2);
    await user.selectOptions(screen.getByLabelText("Kind"), "");
    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    await waitFor(() => expect(paymentCalls().at(-1)).toBe("/api/payments?status=failed&limit=50"));
    await user.selectOptions(screen.getByLabelText("Status"), "");
    await screen.findByTestId("payment-row-p-payout");
    await user.selectOptions(screen.getByLabelText("Method"), "card");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
    expect(screen.getByTestId("payment-row-p-card")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Status"), "pending");
    expect(await screen.findByText("No payment matches these filters")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByTestId("payment-row-p-payout")).toBeInTheDocument();
  });

  it("loads the next offset page", async () => {
    const user = userEvent.setup();
    stub(handler(true));
    renderAs(<PaymentList />, staffMe(["loan_officer"]));
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByTestId("payment-row-p-old")).toBeInTheDocument();
    expect(paymentCalls().at(-1)).toBe("/api/payments?limit=50&offset=50");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("operations check an unknown payment again and the row updates", async () => {
    const user = userEvent.setup();
    const after = loanDetail(loan({ id: "loan-1" }), [{ ...ROWS[0], status: "succeeded" }]);
    stub((url, init) => (init?.method === "POST" ? jsonResponse(200, after) : handler()(url)));
    renderAs(<PaymentList />, staffMe(["operations"]));
    const buttons = await screen.findAllByRole("button", { name: /Check again/ });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0]);
    const dialog = screen.getByRole("dialog", { name: "Check this payment with the provider?" });
    await user.click(within(dialog).getByRole("button", { name: "Check again" }));
    expect(await screen.findByText(/the repayment is now succeeded/)).toBeInTheDocument();
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === "POST")!;
    expect(post[0]).toBe("/api/loans/loan-1/payments/p-unknown/reconcile");
    expect(within(screen.getByTestId("payment-row-p-unknown")).getByText("Succeeded")).toBeInTheDocument();
  });

  it("shows empty and error states", async () => {
    let fail = true;
    stub((url) => (url.pathname === "/api/payments" ? (fail ? jsonResponse(403, { error: "forbidden", detail: "requires one of the roles" }) : jsonResponse(200, { items: [], next_offset: null })) : jsonResponse(200, customer())));
    const view = renderAs(<PaymentList />, staffMe(["loan_officer"]));
    expect(await screen.findByText("Couldn't load payments")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    view.unmount();
    fail = false;
    renderAs(<PaymentList />, staffMe(["loan_officer"]));
    expect(await screen.findByText("No payments yet")).toBeInTheDocument();
  });
});
