import type { Portfolio } from "@lendwise/api-types";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { lateBars, Reports, statusBars } from "./Reports";

/** Test data only, not real lending figures. */
const BOOK: Portfolio = {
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
  fetchMock = vi.fn(async () => jsonResponse(200, BOOK));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const stat = (label: string) => screen.getByRole("heading", { name: label }).closest<HTMLElement>("[data-slot=stat-card]")!;

describe("Reports", () => {
  it("shows the bars in plain words with exact labels", () => {
    expect(lateBars(BOOK.currencies[0]).map((b) => [b.label, b.display])).toEqual([
      ["1–7 days", "UGX 1,200,000, 3 loans"],
      ["8–30 days", "UGX 1,000,000, 1 loan"],
      ["31+ days", "UGX 2,000,000, 1 loan"],
    ]);
    expect(statusBars(BOOK).map((b) => `${b.label} ${b.display}`)).toEqual(["Money being sent 2", "Money not sent 1", "Repaying 30", "Paid off 7"]);
  });

  it("shows what was lent, owed, paid back and late, with the charts, axe clean", async () => {
    const { container } = renderAs(<Reports />, staffMe(["auditor"]));
    expect(await screen.findByRole("region", { name: "Lent out" })).toHaveTextContent("UGX 125,000,000");
    expect(stat("Still owed")).toHaveTextContent("UGX 61,500,000");
    expect(stat("Paid back")).toHaveTextContent("UGX 70,250,000");
    expect(within(stat("Late")).getByText("5 loans")).toBeInTheDocument();
    expect(within(stat("Late")).getByRole("link", { name: "See late payers" })).toHaveAttribute("href", "/loans?tab=late");
    expect(within(stat("Paid back")).getByRole("link", { name: "See repayments" })).toHaveAttribute("href", "/loans?tab=payments&kind=repayment");
    expect(screen.getByRole("img", { name: /^Loans by status: Money being sent 2; Money not sent 1; Repaying 30; Paid off 7/ })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("switches currency when the book holds more than one", async () => {
    const user = userEvent.setup();
    const kes = { ...BOOK.currencies[0], currency: "KES", disbursed_total: "900000" };
    fetchMock.mockResolvedValue(jsonResponse(200, { ...BOOK, currencies: [...BOOK.currencies, kes] }));
    renderAs(<Reports />, staffMe(["auditor"]));
    expect(await screen.findByRole("region", { name: "Lent out" })).toHaveTextContent("UGX 125,000,000");
    await user.click(screen.getByRole("button", { name: "KES" }));
    expect(screen.getByRole("button", { name: "KES" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Lent out" })).toHaveTextContent("KES 900,000");
  });

  it("says so before the first payout, and shows a failed load with Retry", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ...BOOK, loan_count: 0, loans_by_status: {}, currencies: [] }));
    const first = renderAs(<Reports />, staffMe(["auditor"]));
    expect(await screen.findByText("No loans have been paid out yet")).toBeInTheDocument();
    first.unmount();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<Reports />, staffMe(["auditor"]));
    expect(await screen.findByText("Couldn't load the reports")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
  it("downloads every late loan with its follow-up as a CSV", async () => {
    const item = {
      loan_id: "loan-x",
      borrower_id: "acc-1",
      currency: "UGX",
      days_overdue: 9,
      bucket: "8-30",
      amount_overdue: "20000",
      balance: "60000",
      next_due_date: "2026-11-03",
      next_due_amount: "20000",
      pay_to: "*******456",
    };
    const follow = [
      {
        loan_id: "loan-x",
        assignee: { staff_id: "s-1", staff_name: "Ann", at: "2026-11-11T09:00:00Z" },
        last_at: "2026-11-11T09:00:00Z",
        last_channel: "call",
        last_outcome: "reached",
        promise: { amount: "20000", currency: "UGX", by: "2026-11-14", made_at: "2026-11-11T09:00:00Z", state: "waiting", paid_since: "0" },
      },
    ];
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/api/collections") return jsonResponse(200, { items: [item], next_offset: null });
      if (url.pathname === "/api/follow-ups") return jsonResponse(200, follow);
      return jsonResponse(200, BOOK);
    });
    let csv = "";
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      void (blob as Blob).text().then((t) => (csv = t));
      return "blob:x";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const user = userEvent.setup();
    renderAs(<Reports />, staffMe(["auditor"]));
    await user.click(await screen.findByRole("button", { name: "Download late loans" }));
    await vi.waitFor(() => expect(csv).toContain("loan-x,acc-1,UGX,9,8-30,20000,60000,2026-11-03,Ann,2026-11-11,call,reached,20000,2026-11-14,waiting"));
    expect(csv.split("\r\n")[0]).toContain("Followed up by");
  });
});
