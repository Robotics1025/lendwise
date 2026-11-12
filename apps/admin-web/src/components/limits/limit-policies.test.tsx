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
  const draft = limitPolicy({ version: 2, status: "draft", author_id: "staff-pm", approver_id: null, published_at: null, levels: [{ level: 1, limit: "150000" }, { level: 2, limit: "300000" }] });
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
    expect(within(v1).getByText("Published")).toBeInTheDocument();
    expect(within(v1).getByTestId("placeholder-chip")).toHaveTextContent("Placeholder, needs client approval");
    expect(within(v2).queryByTestId("placeholder-chip")).not.toBeInTheDocument();
    expect(v2.compareDocumentPosition(v1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(v1).getByRole("table")).toHaveTextContent("UGX 2,000,000");
    expect(screen.queryByRole("button", { name: /publish|new draft|edit/i })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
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
    const dialog = screen.getByRole("alertdialog", { name: "Publish limit policy 2?" });
    expect(within(dialog).getByText("Checker (you)")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Publish policy" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/limit-policies/2/publication");
    expect(init.headers["Idempotency-Key"]).toMatch(/^limit-publish-/);
    await waitFor(() => expect(celebrate).toHaveBeenCalledWith(expect.objectContaining({ title: "Limit policy published", description: expect.stringContaining("previous version was retired") })));
  });

  it("a product manager drafts a policy: levels, start level and default days", async () => {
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
