import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { borrowerLimit, limitPolicy, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { BorrowerLimitPanel } from "./BorrowerLimitPanel";
import { LimitPolicies } from "./LimitPolicies";

let fetchMock: ReturnType<typeof vi.fn>;
const writes = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "POST" || c[1]?.method === "PATCH");
afterEach(() => vi.unstubAllGlobals());

describe("LimitPolicies", () => {
  const draft = limitPolicy({ version: 2, status: "draft", author_id: "staff-pm", approver_id: null, published_at: null, levels: [{ level: 1, limit: "150000" }, { level: 2, limit: "300000" }] });
  beforeEach(() => {
    fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST" || init?.method === "PATCH") return jsonResponse(201, { ...draft, version: 3 });
      return jsonResponse(200, [limitPolicy(), draft]);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  it("lists versions newest first with status chips and marks the seed as a placeholder", async () => {
    renderAs(<LimitPolicies />, staffMe(["auditor"]));
    const v2 = await screen.findByTestId("policy-2");
    const v1 = screen.getByTestId("policy-1");
    expect(within(v2).getByText("Draft")).toBeInTheDocument();
    expect(within(v1).getByText("Published")).toBeInTheDocument();
    expect(within(v1).getByTestId("placeholder-chip")).toHaveTextContent("Placeholder — needs client approval");
    expect(within(v2).queryByTestId("placeholder-chip")).not.toBeInTheDocument();
    expect(v2.compareDocumentPosition(v1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(v1).getByRole("table")).toHaveTextContent("UGX 2,000,000");
    expect(screen.queryByRole("button", { name: /publish|new draft|edit/i })).not.toBeInTheDocument();
  });

  it("disables Publish for the author with an explanation (maker-checker)", async () => {
    renderAs(<LimitPolicies />, staffMe(["product_manager", "product_approver"], { id: "staff-pm" }));
    const v2 = await screen.findByTestId("policy-2");
    const publish = within(v2).getByRole("button", { name: "Publish…" });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription(/you drafted this version, so a different product approver must publish it/);
    expect(within(v2).getByRole("button", { name: "Edit draft" })).toBeInTheDocument();
  });

  it("a different approver publishes with an Idempotency-Key", async () => {
    const user = userEvent.setup();
    renderAs(<LimitPolicies />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(within(await screen.findByTestId("policy-2")).getByRole("button", { name: "Publish…" }));
    const dialog = screen.getByRole("dialog", { name: "Publish limit policy v2" });
    await user.click(within(dialog).getByRole("button", { name: "Publish policy" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/limit-policies/2/publication");
    expect(init.headers["Idempotency-Key"]).toMatch(/^limit-publish-/);
    expect(await screen.findByText(/published\. The previous version was retired/)).toBeInTheDocument();
  });

  it("a product manager drafts a policy: levels table, start level and default days", async () => {
    const user = userEvent.setup();
    renderAs(<LimitPolicies />, staffMe(["product_manager"], { id: "staff-pm" }));
    await user.click(await screen.findByRole("button", { name: "New draft policy" }));
    const dialog = screen.getByRole("dialog", { name: "New draft limit policy" });
    // Prefilled from the published policy (6 levels).
    expect(within(dialog).getByLabelText("Level 6 limit (UGX)")).toHaveValue("2000000");
    await user.click(within(dialog).getByRole("button", { name: "Remove level 6" }));
    const l5 = within(dialog).getByLabelText("Level 5 limit (UGX)");
    await user.clear(l5);
    await user.type(l5, "600000");
    await user.click(within(dialog).getByRole("button", { name: "Save draft" }));
    expect(within(dialog).getByText("Each level must be higher than the one before.")).toBeInTheDocument();
    await user.clear(l5);
    await user.type(l5, "1500000");
    await user.selectOptions(within(dialog).getByLabelText("Start level"), "2");
    const days = within(dialog).getByLabelText("Default after (days overdue)");
    await user.clear(days);
    await user.type(days, "45");
    await user.click(within(dialog).getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/limit-policies");
    expect(JSON.parse(init.body)).toEqual({
      levels: [
        { level: 1, limit: "100000" },
        { level: 2, limit: "200000" },
        { level: 3, limit: "400000" },
        { level: 4, limit: "700000" },
        { level: 5, limit: "1500000" },
      ],
      start_level: 2,
      default_after_days: 45,
    });
  });

  it("the author edits their draft with PATCH", async () => {
    const user = userEvent.setup();
    renderAs(<LimitPolicies />, staffMe(["product_manager"], { id: "staff-pm" }));
    await user.click(within(await screen.findByTestId("policy-2")).getByRole("button", { name: "Edit draft" }));
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][0]).toBe("/api/limit-policies/2");
    expect(writes()[0][1].method).toBe("PATCH");
  });

  it("says limits aren't set up when nothing is published, and has empty and error states", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, [draft]));
    const { unmount } = renderAs(<LimitPolicies />, staffMe(["auditor"]));
    expect(await screen.findByTestId("limits-not-set-up")).toHaveTextContent("Borrowing limits aren't set up yet");
    unmount();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, []));
    const second = renderAs(<LimitPolicies />, staffMe(["auditor"]));
    expect(await screen.findByText("No limit policy yet")).toBeInTheDocument();
    second.unmount();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<LimitPolicies />, staffMe(["auditor"]));
    expect(await screen.findByText("Couldn't load the limit policies")).toBeInTheDocument();
  });
});

describe("BorrowerLimitPanel and Adjust limit", () => {
  beforeEach(() => {
    fetchMock = vi.fn(async () => jsonResponse(200, { ...borrowerLimit({ limit: "550000", source: "manual", level: null }), history: undefined }));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("shows the limit, source, status and the history timeline", () => {
    renderAs(<BorrowerLimitPanel borrowerId="acc-sarah" load={{ kind: "loaded", limit: borrowerLimit() }} onRetry={() => {}} onAdjusted={() => {}} />, staffMe(["loan_officer"]));
    expect(screen.getByTestId("panel-limit")).toHaveTextContent("UGX 400,000");
    expect(screen.getByText("Policy · level 3")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    const history = within(screen.getByTestId("limit-history")).getAllByRole("listitem");
    expect(history[0]).toHaveTextContent("Promoted after on-time repayment");
    expect(history[0]).toHaveTextContent(/UGX 200,000.*to UGX 400,000/);
    expect(screen.queryByRole("button", { name: "Adjust limit" })).not.toBeInTheDocument();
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
    const confirm = screen.getByRole("dialog", { name: "Confirm the new limit" });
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
    expect(screen.getByText(/Limit set to UGX 550,000/)).toBeInTheDocument();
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
    expect(await screen.findByRole("alert")).toHaveTextContent("Confirming again is safe");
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
    expect(screen.getAllByText("Loading borrowing limit…").length).toBeGreaterThan(0);
    first.unmount();
    const second = renderAs(<BorrowerLimitPanel borrowerId="a" load={{ kind: "empty" }} onRetry={() => {}} onAdjusted={() => {}} />);
    expect(screen.getByText("No borrowing limit yet")).toBeInTheDocument();
    second.unmount();
    renderAs(<BorrowerLimitPanel borrowerId="a" load={{ kind: "not_set_up" }} onRetry={() => {}} onAdjusted={() => {}} />);
    expect(screen.getByTestId("limits-not-set-up")).toHaveTextContent("Borrowing limits aren't set up yet");
  });
});
