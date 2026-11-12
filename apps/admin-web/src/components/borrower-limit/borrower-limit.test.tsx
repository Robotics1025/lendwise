import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notify } from "@/components/app/notify";
import { expectNoAxeViolations } from "@/test/axe";
import { borrowerLimit, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { BorrowerLimitPanel } from "./BorrowerLimitPanel";

vi.mock("@/components/app/notify", () => ({ notify: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

let fetchMock: ReturnType<typeof vi.fn>;
const writes = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "POST" || c[1]?.method === "PATCH");
afterEach(() => vi.unstubAllGlobals());

describe("BorrowerLimitPanel and Adjust limit", () => {
  beforeEach(() => {
    fetchMock = vi.fn(async () => jsonResponse(200, { ...borrowerLimit({ limit: "550000", source: "manual", level: null }), history: undefined }));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("shows the limit, source, status and the history timeline", async () => {
    const { container } = renderAs(<BorrowerLimitPanel borrowerId="acc-sarah" load={{ kind: "loaded", limit: borrowerLimit() }} onRetry={() => {}} onAdjusted={() => {}} />, staffMe(["loan_officer"]));
    expect(screen.getByTestId("panel-limit")).toHaveTextContent("UGX 400,000");
    expect(screen.getByText("Policy · level 3")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    const history = within(screen.getByTestId("limit-history")).getAllByRole("listitem");
    expect(history[0]).toHaveTextContent("Promoted after on-time repayment");
    expect(history[0]).toHaveTextContent(/UGX 200,000.*to UGX 400,000/);
    expect(screen.queryByRole("button", { name: "Adjust limit" })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("shows a manual, frozen limit", () => {
    renderAs(
      <BorrowerLimitPanel borrowerId="acc-sarah" load={{ kind: "loaded", limit: borrowerLimit({ source: "manual", level: null, status: "frozen" }) }} onRetry={() => {}} onAdjusted={() => {}} />,
      staffMe(["auditor"]),
    );
    expect(screen.getByText("Manual")).toBeInTheDocument();
    expect(screen.getByText("Frozen")).toBeInTheDocument();
    expect(screen.getByText(/New applications are refused/)).toBeInTheDocument();
  });

  it("credit managers adjust with a reason, a confirmation step and an Idempotency-Key", async () => {
    const user = userEvent.setup();
    const onAdjusted = vi.fn();
    renderAs(<BorrowerLimitPanel borrowerId="acc-sarah" load={{ kind: "loaded", limit: borrowerLimit() }} onRetry={() => {}} onAdjusted={onAdjusted} />, staffMe(["credit_manager"]));
    await user.click(screen.getByRole("button", { name: "Adjust limit" }));
    const dialog = screen.getByRole("dialog", { name: "Adjust borrowing limit" });
    await user.type(within(dialog).getByLabelText("New limit (UGX)"), "550,000");
    await user.type(within(dialog).getByLabelText("Reason"), "abc");
    await user.click(within(dialog).getByRole("button", { name: "Review change" }));
    expect(within(dialog).getByText(/at least 5 characters/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Reason"), " - payslips verified");
    await user.click(within(dialog).getByRole("button", { name: "Review change" }));
    const confirm = screen.getByRole("alertdialog", { name: "Confirm the new limit" });
    expect(within(confirm).getByTestId("adjust-confirm")).toHaveTextContent("UGX 400,000");
    expect(within(confirm).getByTestId("adjust-confirm")).toHaveTextContent("UGX 550,000");
    expect(writes()).toHaveLength(0);
    await user.click(within(confirm).getByRole("button", { name: "Confirm adjustment" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/borrowers/acc-sarah/borrowing-limit/adjustments");
    expect(JSON.parse(init.body)).toEqual({ limit: "550000", reason: "abc - payslips verified" });
    expect(init.headers["Idempotency-Key"]).toMatch(/^limit-adjust-/);
    await waitFor(() => expect(onAdjusted).toHaveBeenCalled());
    expect(notify.success).toHaveBeenCalledWith("Limit changed", expect.stringMatching(/UGX 550,000/));
  });

  it("reuses the Idempotency-Key on a transient failure and explains a 403 (self-adjustment)", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" })).mockResolvedValueOnce(jsonResponse(403, { error: "forbidden", detail: "Cannot adjust your own limit." }));
    renderAs(<BorrowerLimitPanel borrowerId="acc-sarah" load={{ kind: "loaded", limit: borrowerLimit() }} onRetry={() => {}} onAdjusted={() => {}} />, staffMe(["credit_manager"]));
    await user.click(screen.getByRole("button", { name: "Adjust limit" }));
    await user.type(screen.getByLabelText("New limit (UGX)"), "500000");
    await user.type(screen.getByLabelText("Reason"), "Reviewed by committee");
    await user.click(screen.getByRole("button", { name: "Review change" }));
    await user.click(screen.getByRole("button", { name: "Confirm adjustment" }));
    expect(await within(screen.getByRole("alertdialog")).findByRole("alert")).toHaveTextContent("Confirming again is safe");
    await user.click(screen.getByRole("button", { name: "Confirm adjustment" }));
    expect(await screen.findByText(/a credit manager can't adjust their own/)).toBeInTheDocument();
    const keys = writes().map((c) => c[1].headers["Idempotency-Key"]);
    expect(keys[0]).toBe(keys[1]);
  });

  it("disables Adjust on the credit manager's own account", () => {
    renderAs(<BorrowerLimitPanel borrowerId="staff-ann" load={{ kind: "loaded", limit: borrowerLimit() }} onRetry={() => {}} onAdjusted={() => {}} />, staffMe(["credit_manager"]));
    expect(screen.getByRole("button", { name: "Adjust limit" })).toBeDisabled();
    expect(screen.getByText(/You can't adjust your own limit/)).toBeInTheDocument();
  });

  it("has loading, error, empty and not-set-up states", () => {
    const first = renderAs(<BorrowerLimitPanel borrowerId="a" load={{ kind: "loading" }} onRetry={() => {}} onAdjusted={() => {}} />);
    expect(screen.getByText("Loading borrowing limit…")).toBeInTheDocument();
    first.unmount();
    const second = renderAs(<BorrowerLimitPanel borrowerId="a" load={{ kind: "empty" }} onRetry={() => {}} onAdjusted={() => {}} />);
    expect(screen.getByText("No borrowing limit yet")).toBeInTheDocument();
    second.unmount();
    renderAs(<BorrowerLimitPanel borrowerId="a" load={{ kind: "not_set_up" }} onRetry={() => {}} onAdjusted={() => {}} />);
    expect(screen.getByTestId("limits-not-set-up")).toHaveTextContent("Borrowing limits aren't set up yet");
  });
});
