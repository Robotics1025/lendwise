import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decidedApp, submittedApp } from "@/test/fixtures";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

const fetchApplication = vi.fn();
const submitDecision = vi.fn();
vi.mock("@/lib/api-client", () => ({
  fetchApplication: (...args: unknown[]) => fetchApplication(...args),
  submitDecision: (...args: unknown[]) => submitDecision(...args),
}));

import { ApplicationReview } from "./ApplicationReview";

const REASON = "Income verified against payslips.";

function renderReview() {
  return render(<ApplicationReview applicationId="app-123" actorId="officer-1" />);
}

async function confirmDecision(user: ReturnType<typeof userEvent.setup>, button: RegExp, reason = REASON) {
  const box = screen.getByLabelText(/reason/i);
  await user.clear(box);
  await user.type(box, reason);
  await user.click(screen.getByRole("button", { name: button }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: /record/i }));
}

beforeEach(() => {
  fetchApplication.mockReset();
  submitDecision.mockReset();
});

describe("ApplicationReview", () => {
  it("renders application details with UGX formatting", async () => {
    fetchApplication.mockResolvedValue({ ok: true, data: submittedApp() });
    renderReview();
    expect(await screen.findByText(/1,500,000/)).toBeInTheDocument();
    expect(screen.getByText("6 months")).toBeInTheDocument();
    expect(screen.getByText("salary-advance")).toBeInTheDocument();
  });

  it("blocks decisions with a reason shorter than 10 characters", async () => {
    const user = userEvent.setup();
    fetchApplication.mockResolvedValue({ ok: true, data: submittedApp() });
    renderReview();
    await screen.findByRole("button", { name: /approve/i });

    await user.click(screen.getByRole("button", { name: /approve/i }));
    expect(screen.getByText(/reason is required/i)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/reason/i), "short");
    await user.click(screen.getByRole("button", { name: /reject/i }));
    expect(screen.getByText(/reason must be at least 10 characters/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/reason/i)).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(submitDecision).not.toHaveBeenCalled();
  });

  it("shows a confirmation summary (actor, outcome, reason) and Esc cancels without submitting", async () => {
    const user = userEvent.setup();
    fetchApplication.mockResolvedValue({ ok: true, data: submittedApp() });
    renderReview();
    await user.type(await screen.findByLabelText(/reason/i), REASON);
    await user.click(screen.getByRole("button", { name: /reject/i }));
    const dialog = screen.getByRole("dialog", { name: /confirm rejection/i });
    expect(within(dialog).getByText("officer-1")).toBeInTheDocument();
    expect(within(dialog).getByText("Rejected")).toBeInTheDocument();
    expect(within(dialog).getByText(REASON)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /go back/i })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(submitDecision).not.toHaveBeenCalled();
  });

  it("records a decision and then shows it read-only", async () => {
    const user = userEvent.setup();
    fetchApplication.mockResolvedValue({ ok: true, data: submittedApp() });
    submitDecision.mockResolvedValue({
      ok: true,
      data: decidedApp({ decision: { outcome: "approve", actor_id: "officer-1", reason: REASON, decided_at: "2026-10-22T09:00:00Z" } }),
    });
    renderReview();
    await screen.findByLabelText(/reason/i);
    await confirmDecision(user, /approve/i);

    expect(await screen.findByText(/decision recorded: approved\./i)).toBeInTheDocument();
    expect(submitDecision).toHaveBeenCalledWith("app-123", { outcome: "approve", reason: REASON }, expect.any(String));
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });

  it("reuses the same Idempotency-Key when retrying after a transient failure", async () => {
    const user = userEvent.setup();
    fetchApplication.mockResolvedValue({ ok: true, data: submittedApp() });
    submitDecision
      .mockResolvedValueOnce({ ok: false, status: 502, error: { error: "backend_unavailable" } })
      .mockResolvedValueOnce({ ok: false, status: 0, error: { error: "network_error" } })
      .mockResolvedValueOnce({ ok: true, data: decidedApp() });
    renderReview();
    await screen.findByLabelText(/reason/i);
    await confirmDecision(user, /approve/i);

    const retry = await screen.findByRole("button", { name: /retry recording decision/i });
    await user.click(retry);
    // Re-confirming the identical decision via the dialog must also reuse the key.
    await screen.findByRole("button", { name: /retry recording decision/i });
    await user.click(screen.getByRole("button", { name: /approve/i }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /record/i }));

    await waitFor(() => expect(submitDecision).toHaveBeenCalledTimes(3));
    const keys = submitDecision.mock.calls.map((c) => c[2]);
    expect(keys[0]).toMatch(/^.{8,128}$/);
    expect(new Set(keys).size).toBe(1);
  });

  it("uses a new Idempotency-Key when the reason is changed after a failure", async () => {
    const user = userEvent.setup();
    fetchApplication.mockResolvedValue({ ok: true, data: submittedApp() });
    submitDecision
      .mockResolvedValueOnce({ ok: false, status: 503, error: { error: "unavailable" } })
      .mockResolvedValueOnce({ ok: true, data: decidedApp() });
    renderReview();
    await screen.findByLabelText(/reason/i);
    await confirmDecision(user, /approve/i);
    await screen.findByRole("button", { name: /retry recording decision/i });
    await confirmDecision(user, /approve/i, "A completely different reason.");
    await waitFor(() => expect(submitDecision).toHaveBeenCalledTimes(2));
    expect(submitDecision.mock.calls[0][2]).not.toBe(submitDecision.mock.calls[1][2]);
  });

  it("disables controls while the decision is pending", async () => {
    const user = userEvent.setup();
    fetchApplication.mockResolvedValue({ ok: true, data: submittedApp() });
    let resolve!: (v: unknown) => void;
    submitDecision.mockReturnValue(new Promise((r) => (resolve = r)));
    renderReview();
    await screen.findByLabelText(/reason/i);
    await confirmDecision(user, /reject/i);
    expect(screen.getByRole("button", { name: /approve/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /reject/i })).toBeDisabled();
    expect(screen.getByLabelText(/reason/i)).toBeDisabled();
    resolve({ ok: true, data: decidedApp() });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/decision recorded: rejected/i));
  });

  it("renders an already-decided application read-only with no action buttons", async () => {
    fetchApplication.mockResolvedValue({ ok: true, data: decidedApp() });
    renderReview();
    expect(await screen.findByRole("heading", { name: /decision recorded: approved/i })).toBeInTheDocument();
    expect(screen.getByText("officer-other")).toBeInTheDocument();
    expect(screen.getByText("Income verified and within policy limits.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve|reject|record/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/reason/i)).not.toBeInTheDocument();
  });

  it("after a 409 re-fetches and shows the existing decision instead of a generic error", async () => {
    const user = userEvent.setup();
    fetchApplication
      .mockResolvedValueOnce({ ok: true, data: submittedApp() })
      .mockResolvedValueOnce({ ok: true, data: decidedApp() });
    submitDecision.mockResolvedValue({ ok: false, status: 409, error: { error: "state_conflict", detail: "already decided" } });
    renderReview();
    await screen.findByLabelText(/reason/i);
    await confirmDecision(user, /reject/i);

    expect(await screen.findByText(/already decided by officer-other/i)).toBeInTheDocument();
    expect(fetchApplication).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("heading", { name: /decision recorded: approved/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve|reject|retry/i })).not.toBeInTheDocument();
  });

  it("shows the business-rule detail on 422 and does not offer a retry", async () => {
    const user = userEvent.setup();
    fetchApplication.mockResolvedValue({ ok: true, data: submittedApp() });
    submitDecision.mockResolvedValue({
      ok: false,
      status: 422,
      error: { error: "business_rule_violation", detail: "an officer cannot decide their own application" },
    });
    renderReview();
    await screen.findByLabelText(/reason/i);
    await confirmDecision(user, /approve/i);
    expect(await screen.findByText(/cannot decide their own application/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });
});
