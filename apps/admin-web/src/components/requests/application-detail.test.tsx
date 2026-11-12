import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ApplicationView } from "@lendwise/api-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notify } from "@/components/app/notify";
import { expectNoAxeViolations } from "@/test/axe";
import { application, borrowerLimit, identityReview, REASON_CODES, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";
import { customer } from "@/test/servicing-fixtures";

import { clearBorrowerNames } from "../BorrowerName";
import { ApplicationDetail } from "./ApplicationDetail";
import { celebrate } from "@/components/app/SuccessOverlay";

vi.mock("@/components/app/SuccessOverlay", async (real) => ({ ...(await real<object>()), celebrate: vi.fn() }));

vi.mock("@/components/app/notify", () => ({ notify: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const decided = (overrides: Partial<ApplicationView> = {}): ApplicationView =>
  application({
    status: "approved",
    decision: { outcome: "approve", reason_codes: ["A01"], decided_at: "2026-10-28T10:00:00Z", actor_id: "staff-other", note: "Payslips checked." },
    offer: {
      quote: { total_repayable: "1089300", amount_received: "1000000" } as never,
      issued_at: "2026-10-28T10:00:00Z",
      expires_at: "2026-11-04T10:00:00Z",
      accepted_at: null,
      confirmation_text_required: "I understand",
    },
    ...overrides,
  });

interface Routes {
  app?: Response[];
  decision?: Response[];
  identity?: Response;
  activity?: Response;
  limit?: Response;
}

let fetchMock: ReturnType<typeof vi.fn>;
function serve(routes: Routes) {
  const apps = routes.app ?? [jsonResponse(200, application())];
  const decisions = routes.decision ?? [];
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u === "/api/reason-codes") return jsonResponse(200, REASON_CODES);
    if (u.startsWith("/api/customers/")) return jsonResponse(200, customer());
    if (u.startsWith("/api/identity-reviews/")) return routes.identity?.clone() ?? jsonResponse(200, identityReview({ status: "verified" }));
    if (u.startsWith("/api/borrowers/")) return routes.limit?.clone() ?? jsonResponse(200, borrowerLimit());
    if (u.endsWith("/activity")) return routes.activity?.clone() ?? jsonResponse(200, []);
    if (u.endsWith("/decision")) return decisions.length > 1 ? decisions.shift()! : decisions[0]!;
    if (u.startsWith("/api/applications/")) return (apps.length > 1 ? apps.shift()! : apps[0]!).clone();
    throw new Error(`unexpected ${u}`);
  });
  vi.stubGlobal("fetch", fetchMock);
}
const decisionCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]).endsWith("/decision"));
const keyOf = (call: unknown[]) => ((call[1] as RequestInit).headers as Record<string, string>)["Idempotency-Key"];

beforeEach(() => {
  clearBorrowerNames();
  vi.mocked(notify.success).mockClear();
  vi.mocked(notify.error).mockClear();
  vi.mocked(notify.info).mockClear();
  serve({});
});
afterEach(() => vi.unstubAllGlobals());

async function decide(user: ReturnType<typeof userEvent.setup>, outcome: "Approve" | "Turn down", codes: string[], note = "") {
  await user.click(await screen.findByRole("radio", { name: outcome }));
  for (const c of codes) await user.click(screen.getByRole("checkbox", { name: new RegExp(`^${c} `) }));
  const box = screen.getByLabelText("Internal note");
  await user.clear(box);
  if (note) await user.type(box, note);
  await user.click(screen.getByRole("button", { name: `${outcome}…` }));
  const dialog = await screen.findByRole("alertdialog");
  await user.click(within(dialog).getByRole("button", { name: outcome }));
}

describe("ApplicationDetail", () => {
  it("shows the header: amount, status, the borrower's name and an ID badge linking to the ID check", async () => {
    const { container } = renderAs(<ApplicationDetail applicationId="app-1001" />);
    expect(await screen.findByRole("heading", { level: 1, name: /application app-1001/i })).toBeInTheDocument();
    expect(screen.getAllByText("UGX 1,000,000").length).toBeGreaterThan(0);
    const badge = await screen.findByRole("link", { name: /borrower identity/i });
    expect(badge).toHaveAttribute("href", "/requests/id-checks/acc-sarah");
    expect(badge).toHaveTextContent("ID verified");
    expect(await screen.findAllByRole("link", { name: "Sarah Namutebi" })).not.toHaveLength(0);
    expect(screen.getByRole("link", { name: "Back to requests" })).toHaveAttribute("href", "/requests");
    await expectNoAxeViolations(container);
  });

  it("Applicant shows the self-declared answers; Activity lists what happened, newest first", async () => {
    const user = userEvent.setup();
    serve({
      activity: jsonResponse(200, [
        { event_type: "ApplicationSubmitted", occurred_at: "2026-10-27T08:30:00Z", actor_id: null, summary: "Submitted by the borrower" },
        { event_type: "ApplicationAssigned", occurred_at: "2026-10-27T09:00:00Z", actor_id: "staff-ann", summary: "Assigned to staff-ann" },
      ]),
    });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await user.click(await screen.findByRole("tab", { name: "Applicant" }));
    expect(screen.getByText("Self-declared — not verified")).toBeInTheDocument();
    expect(screen.getByText("UGX 1,800,000")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Activity" }));
    const items = await within(screen.getByRole("tabpanel")).findAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Assigned to staff-ann");
    expect(items[1]).toHaveTextContent("Submitted by the borrower");
  });

  it("tabs move with the arrow keys", async () => {
    const user = userEvent.setup();
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    const overview = await screen.findByRole("tab", { name: "Overview" });
    overview.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Applicant" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Applicant" })).toHaveAttribute("aria-selected", "true");
  });

  it("needs an outcome and 1 to 4 reasons; turn-down reasons are hidden for approve", async () => {
    const user = userEvent.setup();
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await user.click(await screen.findByRole("button", { name: "Record decision…" }));
    expect(screen.getByText("Choose Approve or Turn down.")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Approve" }));
    expect(screen.queryByRole("checkbox", { name: /^R01 / })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approve…" }));
    expect(screen.getByText("Choose at least one reason.")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Turn down" }));
    for (const c of ["R01", "R02", "R03", "R04"]) await user.click(screen.getByRole("checkbox", { name: new RegExp(`^${c} `) }));
    expect(screen.getByRole("checkbox", { name: /^R05 / })).toBeDisabled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(decisionCalls()).toHaveLength(0);
  });

  it("confirms with a summary; Escape cancels without sending", async () => {
    const user = userEvent.setup();
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await user.click(await screen.findByRole("radio", { name: "Turn down" }));
    await user.click(screen.getByRole("checkbox", { name: /^R01 / }));
    await user.type(screen.getByLabelText("Internal note"), "Income too low for the repayment.");
    await user.click(screen.getByRole("button", { name: "Turn down…" }));
    const dialog = screen.getByRole("alertdialog", { name: "Turn down this application?" });
    expect(within(dialog).getByText("Turned down")).toBeInTheDocument();
    expect(within(dialog).getByText("R01")).toBeInTheDocument();
    expect(within(dialog).getByText("Income too low for the repayment.")).toBeInTheDocument();
    expect(within(dialog).getByText(/Ann Mukasa/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(decisionCalls()).toHaveLength(0);
  });

  it("sends {outcome, reason_codes, note}, toasts, then shows the record and the offer read-only", async () => {
    const user = userEvent.setup();
    serve({ decision: [jsonResponse(200, decided({ decision: { outcome: "approve", reason_codes: ["A01"], decided_at: "2026-10-28T10:00:00Z", actor_id: "staff-ann", note: "ok" } }))] });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await decide(user, "Approve", ["A01"], "  ok  ");
    expect(await screen.findByRole("heading", { name: /decision recorded: approved/i })).toBeInTheDocument();
    expect(JSON.parse(String((decisionCalls()[0]![1] as RequestInit).body))).toEqual({ outcome: "approve", reason_codes: ["A01"], note: "ok" });
    expect(celebrate).toHaveBeenCalledWith(expect.objectContaining({ title: "Loan approved" }));
    expect(screen.getByText("UGX 1,089,300")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve…|turn down…/i })).not.toBeInTheDocument();
  });

  it("reuses the Idempotency-Key on retry after transient failures", async () => {
    const user = userEvent.setup();
    serve({ decision: [jsonResponse(502, { error: "backend_unavailable" }), jsonResponse(504, { error: "backend_timeout" }), jsonResponse(200, decided())] });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await decide(user, "Approve", ["A01"]);
    await user.click(await screen.findByRole("button", { name: "Retry recording decision" }));
    await screen.findByRole("button", { name: "Retry recording decision" });
    // Confirming the same decision again through the dialog reuses the key too.
    await user.click(screen.getByRole("button", { name: "Approve…" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(decisionCalls()).toHaveLength(3));
    const keys = decisionCalls().map(keyOf);
    expect(keys[0]).toMatch(/^.{8,128}$/);
    expect(new Set(keys).size).toBe(1);
  });

  it("uses a new key when the payload changes after a failure", async () => {
    const user = userEvent.setup();
    serve({ decision: [jsonResponse(503, { error: "unavailable" }), jsonResponse(200, decided())] });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await decide(user, "Approve", ["A01"]);
    await screen.findByRole("button", { name: "Retry recording decision" });
    await decide(user, "Approve", [], "Added a note");
    await waitFor(() => expect(decisionCalls()).toHaveLength(2));
    expect(keyOf(decisionCalls()[0]!)).not.toBe(keyOf(decisionCalls()[1]!));
  });

  it("keeps the dialog busy while recording", async () => {
    const user = userEvent.setup();
    let resolve!: (r: Response) => void;
    serve({});
    const real = fetchMock.getMockImplementation() as (url: string) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string) => (String(url).endsWith("/decision") ? new Promise<Response>((r) => (resolve = r)) : real(url)));
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await decide(user, "Turn down", ["R01"]);
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByRole("button", { name: "Turn down" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    resolve(jsonResponse(200, decided({ status: "rejected", decision: { outcome: "reject", reason_codes: ["R01"], decided_at: "2026-10-28T10:00:00Z", actor_id: "staff-ann" }, offer: null })));
    expect(await screen.findByRole("heading", { name: /decision recorded: turned down/i })).toBeInTheDocument();
    expect(notify.success).toHaveBeenCalledWith("Application turned down", expect.any(String));
  });

  it("shows a decided application read-only", async () => {
    serve({ app: [jsonResponse(200, decided())] });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    expect(await screen.findByRole("heading", { name: /decision recorded: approved/i })).toBeInTheDocument();
    expect(screen.getByText("staff-other")).toBeInTheDocument();
    expect(screen.getByText("Payslips checked.")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("after a 409 conflict re-fetches and shows the existing decision", async () => {
    const user = userEvent.setup();
    serve({ app: [jsonResponse(200, application()), jsonResponse(200, decided())], decision: [jsonResponse(409, { error: "state_conflict", detail: "already decided" })] });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await decide(user, "Turn down", ["R01"]);
    expect(await screen.findByRole("heading", { name: /decision recorded: approved/i })).toBeInTheDocument();
    expect(notify.info).toHaveBeenCalledWith("Already decided", expect.stringMatching(/already decided by staff-other/));
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });

  it("explains the backend's 409 identity_not_verified with a link to the borrower's ID check", async () => {
    const user = userEvent.setup();
    serve({
      identity: jsonResponse(200, identityReview({ status: "pending" })),
      decision: [jsonResponse(409, { error: "identity_not_verified", detail: "The borrower's identity is not verified." })],
    });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    expect(await screen.findByText("ID to check")).toBeInTheDocument();
    await decide(user, "Approve", ["A01"]);
    const title = await screen.findByText("Approval refused: identity not verified");
    const box = title.closest("[role=alert]") as HTMLElement;
    expect(box).toHaveTextContent("The borrower's identity is not verified.");
    expect(within(box).getByRole("link", { name: /open this borrower's id check/i })).toHaveAttribute("href", "/requests/id-checks/acc-sarah");
    // Not mistaken for "already decided": the form stays.
    expect(screen.getByRole("radio", { name: "Approve" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry recording/i })).not.toBeInTheDocument();
  });

  it("warns before approving when the ID isn't verified", async () => {
    const user = userEvent.setup();
    serve({ identity: jsonResponse(404, { error: "not_found", detail: "none" }) });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    expect(await screen.findByText("ID not started")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Approve" }));
    expect(screen.getByText(/refuses approval until the ID check is verified/)).toBeInTheDocument();
  });

  it("shows the business-rule detail on 422 without a retry", async () => {
    const user = userEvent.setup();
    serve({ decision: [jsonResponse(422, { error: "domain_rule_violation", detail: "an officer cannot decide their own application" })] });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    await decide(user, "Approve", ["A01"]);
    expect(await screen.findByText(/cannot decide their own application/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry recording/i })).not.toBeInTheDocument();
  });

  it("auditors see it read-only", async () => {
    renderAs(<ApplicationDetail applicationId="app-1001" />, staffMe(["auditor"]));
    expect(await screen.findByText(/read-only/i)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /assign/i })).not.toBeInTheDocument();
  });

  it("shows Retry when the application can't load", async () => {
    const user = userEvent.setup();
    serve({ app: [jsonResponse(502, { error: "backend_unavailable" }), jsonResponse(200, application())] });
    renderAs(<ApplicationDetail applicationId="app-1001" />);
    expect(await screen.findByText("Couldn't load this application")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("radio", { name: "Approve" })).toBeInTheDocument();
  });

  it("shows the borrower's limit and level, warns above it and opens the limit tab", async () => {
    const user = userEvent.setup();
    renderAs(<ApplicationDetail applicationId="app-1001" />, staffMe(["loan_officer"]));
    await waitFor(() => expect(screen.getByTestId("review-limit")).toHaveTextContent("UGX 400,000"));
    expect(screen.getByText("Level 3")).toBeInTheDocument();
    expect(screen.getByTestId("above-limit")).toHaveTextContent("above this borrower's current limit of UGX 400,000");
    expect(screen.getAllByText("6 months").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: /See limit and history/ }));
    expect(screen.getByRole("tab", { name: "Borrowing limit" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByTestId("limit-panel")).toBeInTheDocument();
  });

  it("says calmly when limits aren't set up yet", async () => {
    serve({ limit: jsonResponse(503, { error: "limit_policy_missing", detail: "No policy." }) });
    renderAs(<ApplicationDetail applicationId="app-1001" />, staffMe(["loan_officer"]));
    await waitFor(() => expect(screen.getByTestId("review-limit")).toHaveTextContent("Not set up"));
    expect(screen.getByTestId("limits-not-set-up")).toBeInTheDocument();
  });
});
