import type { LimitPolicyView, Me } from "@lendwise/api-types";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listLimitPolicies: vi.fn(),
  draftLimitPolicy: vi.fn(),
  reviseLimitPolicy: vi.fn(),
  publishLimitPolicy: vi.fn(),
}));
const alerts = vi.hoisted(() => ({
  alertDone: vi.fn(async () => undefined),
  working: vi.fn(async <T,>(_label: string, fn: () => Promise<T>) => fn()),
}));

vi.mock("@/lib/client-api", () => api);
vi.mock("@/lib/alerts", () => alerts);

import { MeProvider } from "@/components/shell/MeContext";

import { Levels } from "./Levels";

const ADMIN: Me = {
  id: "admin-1",
  roles: ["admin"],
  email: "admin@lendwise.ug",
  phone_number: null,
  email_verified: true,
  display_name: "Admin One",
  mobile_money_number: null,
  onboarding_completed: true,
  identity_status: "verified",
  profile: null,
  avatar_version: null,
};

const LIVE_POLICY: LimitPolicyView = {
  version: 1,
  status: "published",
  author_id: "admin-1",
  approver_id: "admin-2",
  created_at: "2026-12-01T00:00:00Z",
  published_at: "2026-12-01T01:00:00Z",
  start_level: 1,
  default_after_days: 30,
  min_amount: "50000",
  levels: [
    { level: 1, limit: "100000", monthly_interest_rate: "2.5", fee_percent: "0", late_fee_percent: "2" },
    { level: 2, limit: "250000", monthly_interest_rate: "2.4", fee_percent: "0", late_fee_percent: "2" },
  ],
};

const OWN_DRAFT: LimitPolicyView = {
  ...LIVE_POLICY,
  version: 2,
  status: "draft",
  author_id: ADMIN.id,
  approver_id: null,
  published_at: null,
};

function renderLevels(me: Me = ADMIN) {
  return render(
    <MeProvider me={me}>
      <Levels />
    </MeProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Levels single-admin publishing", () => {
  it("drafts and immediately publishes when an admin edits a live level", async () => {
    const user = userEvent.setup();
    api.listLimitPolicies.mockResolvedValue({ ok: true, status: 200, data: [LIVE_POLICY] });
    api.draftLimitPolicy.mockResolvedValue({ ok: true, status: 201, data: OWN_DRAFT });
    api.publishLimitPolicy.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...OWN_DRAFT, status: "published", approver_id: ADMIN.id, published_at: "2026-12-30T00:00:00Z" },
    });

    renderLevels();
    const editButtons = await screen.findAllByRole("button", { name: "Edit level" });
    await user.click(editButtons[0]);

    const saveBtn = screen.getByRole("button", { name: "Save & publish" });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(api.draftLimitPolicy).toHaveBeenCalledTimes(1);
      expect(api.publishLimitPolicy).toHaveBeenCalledTimes(1);
    });
    expect(api.publishLimitPolicy).toHaveBeenCalledWith(2, expect.stringMatching(/^publish-/));
    expect(alerts.alertDone).toHaveBeenCalledWith("Levels published", "Every customer now gets the new limits and prices.");
    expect(api.listLimitPolicies).toHaveBeenCalledTimes(2);
  });

  it("shows Unpublished changes and lets the draft author publish it directly", async () => {
    const user = userEvent.setup();
    api.listLimitPolicies.mockResolvedValue({ ok: true, status: 200, data: [LIVE_POLICY, OWN_DRAFT] });
    api.publishLimitPolicy.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...OWN_DRAFT, status: "published", approver_id: ADMIN.id, published_at: "2026-12-30T00:00:00Z" },
    });

    renderLevels();
    expect(await screen.findByText("Unpublished changes")).toBeInTheDocument();
    expect(screen.queryByText(/Another admin must publish/)).not.toBeInTheDocument();

    const publishBtn = screen.getByRole("button", { name: "Publish changes" });
    await user.click(publishBtn);

    await waitFor(() => {
      expect(api.publishLimitPolicy).toHaveBeenCalledWith(2, expect.stringMatching(/^publish-/));
    });
    expect(alerts.alertDone).toHaveBeenCalledWith("Levels published", "Every customer now gets the new limits and prices.");
  });

  it("closes the dialog, refreshes, and displays the publish error if publishing fails after saving the draft", async () => {
    const user = userEvent.setup();
    api.listLimitPolicies
      .mockResolvedValueOnce({ ok: true, status: 200, data: [LIVE_POLICY] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [LIVE_POLICY, OWN_DRAFT] });
    api.draftLimitPolicy.mockResolvedValue({ ok: true, status: 201, data: OWN_DRAFT });
    api.publishLimitPolicy.mockResolvedValue({
      ok: false,
      status: 502,
      code: "backend_unavailable",
      detail: null,
      message: "The lending service could not be reached. Try again shortly.",
    });

    renderLevels();
    const editButtons = await screen.findAllByRole("button", { name: "Edit level" });
    await user.click(editButtons[0]);
    await user.click(screen.getByRole("button", { name: "Save & publish" }));

    expect(await screen.findByText("The lending service could not be reached. Try again shortly.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish changes" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(alerts.alertDone).not.toHaveBeenCalled();
  });
});
