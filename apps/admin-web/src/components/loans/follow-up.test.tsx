import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LoanFollowUpView } from "@/lib/servicing-api";
import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { FollowUpPanel } from "./FollowUpPanel";

const EMPTY: LoanFollowUpView = { loan_id: "loan-d", assignee: null, promise: null, items: [] };
const AFTER: LoanFollowUpView = {
  loan_id: "loan-d",
  assignee: { staff_id: "staff-ann", staff_name: "Ann", at: "2026-12-11T09:00:00Z" },
  promise: { amount: "20000", currency: "UGX", by: "2026-12-13", made_at: "2026-12-11T09:00:00Z", state: "waiting", paid_since: "0" },
  items: [
    {
      id: "f-1",
      loan_id: "loan-d",
      author_id: "staff-ann",
      author_name: "Ann",
      at: "2026-12-11T09:00:00Z",
      channel: "call",
      outcome: "reached",
      reason: "waiting_for_income",
      note: "Pays on Saturday",
      promise: { amount: "20000", currency: "UGX", by: "2026-12-13", made_at: "2026-12-11T09:00:00Z", state: "waiting", paid_since: "0" },
    },
  ],
};

let fetchMock: ReturnType<typeof vi.fn>;
function stub(handler: (url: URL, init?: RequestInit) => Response) {
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(new URL(String(input), "http://localhost"), init));
  vi.stubGlobal("fetch", fetchMock);
}
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FollowUpPanel", () => {
  it("records a call with a reason and a promise, and takes the loan", async () => {
    let state = EMPTY;
    stub((url, init) => {
      if (url.pathname === "/api/loans/loan-d/follow-ups" && init?.method === "POST") {
        state = { ...AFTER, assignee: null };
        return jsonResponse(201, state);
      }
      if (url.pathname === "/api/loans/loan-d/assignee") {
        state = AFTER;
        return jsonResponse(200, state);
      }
      return jsonResponse(200, state);
    });
    const user = userEvent.setup();
    const { container } = renderAs(<FollowUpPanel loanId="loan-d" currency="UGX" />);

    expect(await screen.findByText("Nobody is on this loan yet")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add follow-up" }));
    await user.click(screen.getByRole("button", { name: "Save follow-up" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Say whether you reached them.");

    await user.click(screen.getByRole("button", { name: "Reached" }));
    await user.click(screen.getByRole("button", { name: "Waiting for income" }));
    await user.type(screen.getByLabelText("Amount (UGX)"), "20000");
    await user.type(screen.getByLabelText("By"), "2030-12-13");
    await user.type(screen.getByLabelText("Note"), "Pays on Saturday");
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole("button", { name: "Save follow-up" }));

    expect(await screen.findByText("Pays on Saturday")).toBeInTheDocument();
    expect(screen.getByText("Promise waiting")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      channel: "call",
      outcome: "reached",
      reason: "waiting_for_income",
      note: "Pays on Saturday",
      promise_amount: "20000",
      promise_by: "2030-12-13",
    });

    await user.click(screen.getByRole("button", { name: "Take it" }));
    await waitFor(() => expect(screen.getByText("you")).toBeInTheDocument());
    const put = fetchMock.mock.calls.find((c) => c[1]?.method === "PUT");
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({ staff_id: "staff-ann", staff_name: null });
  });

  it("auditors read but cannot add or take", async () => {
    stub(() => jsonResponse(200, AFTER));
    renderAs(<FollowUpPanel loanId="loan-d" currency="UGX" />, staffMe(["auditor"]));
    expect(await screen.findByText("Pays on Saturday")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add follow-up" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Take|Let go/ })).toBeNull();
  });
});
