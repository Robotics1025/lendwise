import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { limitPolicy, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { LimitPolicies } from "./LimitPolicies";
import { celebrate } from "@/components/app/SuccessOverlay";

vi.mock("@/components/app/SuccessOverlay", async (real) => ({ ...(await real<object>()), celebrate: vi.fn() }));

let fetchMock: ReturnType<typeof vi.fn>;
const writes = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "POST" || c[1]?.method === "PATCH");
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("LimitPolicies", () => {
  const draft = limitPolicy({
    version: 2,
    status: "draft",
    author_id: "staff-pm",
    approver_id: null,
    published_at: null,
    levels: [
      { level: 1, limit: "150000", monthly_interest_rate: "2.8", fee_percent: "1", late_fee_percent: "0" },
      { level: 2, limit: "300000", monthly_interest_rate: "2.5", fee_percent: "1", late_fee_percent: "0" },
    ],
  });
  beforeEach(() => {
    fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST" || init?.method === "PATCH") return jsonResponse(201, { ...draft, version: 3 });
      return jsonResponse(200, [limitPolicy(), draft]);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  it("lists versions newest first with their status and marks the seed as a placeholder, axe clean", async () => {
    const { container } = renderAs(<LimitPolicies />, staffMe(["auditor"]));
    const v2 = await screen.findByTestId("policy-2");
    const v1 = screen.getByTestId("policy-1");
    expect(within(v2).getByText("Draft")).toBeInTheDocument();
    expect(within(v1).getByText("Live")).toBeInTheDocument();
    expect(within(v1).getByTestId("placeholder-chip")).toHaveTextContent("Placeholder, needs client approval");
    expect(within(v2).queryByTestId("placeholder-chip")).not.toBeInTheDocument();
    expect(v2.compareDocumentPosition(v1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(v1).getByRole("table")).toHaveTextContent("UGX 2,000,000");
    expect(within(v2).getByRole("table")).toHaveTextContent("2.8%");
    expect(within(v1).getByText("UGX 50,000")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /publish|new draft|edit/i })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("disables Publish for the author with an explanation (maker-checker)", async () => {
    renderAs(<LimitPolicies />, staffMe(["product_manager", "product_approver"], { id: "staff-pm" }));
    const v2 = await screen.findByTestId("policy-2");
    const publish = within(v2).getByRole("button", { name: "Publish…" });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription(/you drafted this version, so someone else must publish it/);
    expect(within(v2).getByRole("button", { name: "Edit draft" })).toBeInTheDocument();
  });

  it("a different approver publishes with an Idempotency-Key", async () => {
    const user = userEvent.setup();
    renderAs(<LimitPolicies />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(within(await screen.findByTestId("policy-2")).getByRole("button", { name: "Publish…" }));
    const dialog = screen.getByRole("alertdialog", { name: "Publish levels version 2?" });
    expect(within(dialog).getByText("Checker (you)")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Publish levels" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/limit-policies/2/publication");
    expect(init.headers["Idempotency-Key"]).toMatch(/^limit-publish-/);
    await waitFor(() => expect(celebrate).toHaveBeenCalledWith(expect.objectContaining({ title: "Levels published", description: expect.stringContaining("previous version was retired") })));
  });

  it("a levels manager drafts levels: limits, prices, start level and default days", async () => {
    const user = userEvent.setup();
    renderAs(<LimitPolicies />, staffMe(["product_manager"], { id: "staff-pm" }));
    await user.click(await screen.findByRole("button", { name: "New draft" }));
    const dialog = screen.getByRole("dialog", { name: "New draft levels" });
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
    const rate1 = within(dialog).getByLabelText("Level 1 interest (% a month)");
    await user.clear(rate1);
    await user.type(rate1, "3");
    await user.click(within(dialog).getByRole("button", { name: "Save draft" }));
    expect(within(dialog).getByText("The law allows at most 2.8% a month.")).toBeInTheDocument();
    await user.clear(rate1);
    await user.type(rate1, "2.8");
    const fee5 = within(dialog).getByLabelText("Level 5 fee (%)");
    await user.clear(fee5);
    await user.type(fee5, "1.5");
    await user.click(within(dialog).getByRole("combobox", { name: "Start level" }));
    await user.click(await screen.findByRole("option", { name: "Level 2" }));
    const days = within(dialog).getByLabelText("Default after (days overdue)");
    await user.clear(days);
    await user.type(days, "45");
    await user.click(within(dialog).getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/limit-policies");
    expect(JSON.parse(init.body)).toEqual({
      levels: [
        { level: 1, limit: "100000", monthly_interest_rate: "2.8", fee_percent: "0", late_fee_percent: "0" },
        { level: 2, limit: "200000", monthly_interest_rate: "2.5", fee_percent: "0", late_fee_percent: "0" },
        { level: 3, limit: "400000", monthly_interest_rate: "2.5", fee_percent: "0", late_fee_percent: "0" },
        { level: 4, limit: "700000", monthly_interest_rate: "2.5", fee_percent: "0", late_fee_percent: "0" },
        { level: 5, limit: "1500000", monthly_interest_rate: "2.5", fee_percent: "1.5", late_fee_percent: "0" },
      ],
      start_level: 2,
      default_after_days: 45,
      min_amount: "50000",
    });
  }, 20_000);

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
    expect(await screen.findByTestId("limits-not-set-up")).toHaveTextContent("Levels aren't set up yet");
    unmount();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, []));
    const second = renderAs(<LimitPolicies />, staffMe(["auditor"]));
    expect(await screen.findByText("No levels yet")).toBeInTheDocument();
    second.unmount();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<LimitPolicies />, staffMe(["auditor"]));
    expect(await screen.findByText("Couldn't load the levels")).toBeInTheDocument();
  });

  it("shows each level's price and what 4 weeks at the limit costs, with replaced versions in their own table", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, [limitPolicy({ version: 2 }), limitPolicy({ version: 1, status: "retired" })]));
    renderAs(<LimitPolicies />, staffMe(["auditor"]));
    const live = await screen.findByTestId("policy-2");
    const levels = within(live).getByRole("table", { name: "Levels of version 2" });
    // 100,000 x 2.5% x 28 / 30 = 2,333 interest, no fee (test data).
    expect(within(levels).getAllByRole("row")[1]).toHaveTextContent(/Level 1.*Start.*UGX 100,000.*2\.5%.*0%.*UGX 2,333/);
    expect(screen.queryByTestId("policy-1")).not.toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Earlier level versions" })).getByText("Version 1")).toBeInTheDocument();
  });
});
