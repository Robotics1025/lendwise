import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { application, identityReview, page, staffMe } from "@/test/fixtures";
import { router } from "@/test/next-mocks";
import { jsonResponse, renderAs } from "@/test/render";
import { customer } from "@/test/servicing-fixtures";

import { clearBorrowerNames } from "../BorrowerName";
import { ApplicationList } from "./ApplicationList";
import { IdentityList } from "./IdentityList";
import { RequestsView } from "./RequestsView";

vi.mock("@/components/app/notify", () => ({ notify: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const NOW = new Date("2026-10-28T09:00:00Z");
const rows = [
  application({ id: "app-1", sla_due_at: "2026-10-28T20:00:00Z" }), // 11h left
  application({ id: "app-2", borrower_id: "acc-john", sla_due_at: "2026-10-28T12:00:00Z", status: "in_review", assignee_id: "staff-ann" }), // 3h
  application({ id: "app-3", sla_due_at: "2026-10-28T07:00:00Z" }), // 2h past the deadline
];

let fetchMock: ReturnType<typeof vi.fn>;
let appPages: Response[];
/** Borrower names arrive after the rows; only the tests about names turn the lookups on. */
let withNames = false;
beforeEach(() => {
  withNames = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  clearBorrowerNames();
  appPages = [jsonResponse(200, page(rows, "cursor-2"))];
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("/api/applications?")) return (appPages.length > 1 ? appPages.shift()! : appPages[0]!).clone();
    if (u.endsWith("/assignment")) {
      const id = u.split("/")[3]!;
      return jsonResponse(200, application({ id, status: "in_review", assignee_id: JSON.parse(String(init?.body)).assignee_id }));
    }
    if (withNames && u === "/api/customers/acc-sarah") return jsonResponse(200, customer());
    if (withNames && u === "/api/customers/acc-john") return jsonResponse(200, customer({ id: "acc-john", full_name: "John Ssempa" }));
    if (u.startsWith("/api/customers/")) return jsonResponse(404, { error: "not_found" });
    if (u.startsWith("/api/identity-reviews?")) return jsonResponse(200, page([identityReview(), identityReview({ account_id: "acc-2", full_name: "John Ssempa", submitted_at: "2026-10-28T07:00:00Z" })], "c2"));
    throw new Error(`unexpected ${u}`);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const setup = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const applicationCalls = () => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("/api/applications?"));

describe("ApplicationList", () => {
  it("shows the borrower's name and number, the amount on the right, and how long each has left", async () => {
    withNames = true;
    renderAs(<ApplicationList view="open" />);
    const sarah = await screen.findByRole("link", { name: "app-1" });
    expect(sarah).toHaveAttribute("href", "/requests/applications/app-1");
    // Names come from the customer lookups once they arrive.
    expect(await screen.findAllByRole("link", { name: "Sarah Namutebi" })).toHaveLength(2);
    expect(screen.getByRole("link", { name: "John Ssempa" })).toHaveAttribute("href", "/requests/applications/app-2");
    expect(screen.getAllByText("UGX 1,000,000")).toHaveLength(3);
    expect(screen.getAllByText("UGX 1,000,000")[0]!.closest("td")).toHaveClass("text-right");
    for (const [label, tone] of [
      ["Due in 11h", "neutral"],
      ["Due in 3h", "warning"],
      ["Waiting too long · 2h", "danger"],
    ]) {
      expect(screen.getByText(label).closest("[data-tone]")).toHaveAttribute("data-tone", tone);
    }
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(applicationCalls()[0]).toBe("/api/applications?status=submitted%2Cin_review&limit=25");
  });

  it("calls out applications waiting too long and links to that view", async () => {
    renderAs(<ApplicationList view="open" />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("1 application is waiting too long");
    expect(within(alert).getByRole("link", { name: "Show them" })).toHaveAttribute("href", "/requests?view=late");
  });

  it("the Waiting too long view keeps only the late ones", async () => {
    renderAs(<ApplicationList view="late" />);
    expect(await screen.findByRole("link", { name: "app-3" })).toHaveAttribute("href", "/requests/applications/app-3");
    expect(screen.queryByRole("link", { name: "app-1" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Waiting too long" })).toHaveAttribute("aria-current", "page");
  });

  it("has no decision controls", async () => {
    renderAs(<ApplicationList view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(screen.queryByRole("button", { name: /approve|turn down|reject/i })).not.toBeInTheDocument();
  });

  it("My queue asks for assignee=me; Decided asks for decided statuses", async () => {
    const { unmount } = renderAs(<ApplicationList view="mine" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(applicationCalls()[0]).toBe("/api/applications?assignee=me&limit=25");
    unmount();
    renderAs(<ApplicationList view="decided" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(applicationCalls()[1]).toBe("/api/applications?status=approved%2Crejected%2Coffer_accepted%2Coffer_expired&limit=25");
  });

  it("Due today keeps today in Kampala", async () => {
    appPages = [jsonResponse(200, page([application({ id: "today", sla_due_at: "2026-10-28T13:00:00Z" }), application({ id: "tomorrow", sla_due_at: "2026-10-29T09:00:00Z" })]))];
    renderAs(<ApplicationList view="due" />);
    expect(await screen.findByRole("link", { name: "today" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "tomorrow" })).not.toBeInTheDocument();
  });

  it("searches the loaded rows by name or number", async () => {
    withNames = true;
    const user = setup();
    renderAs(<ApplicationList view="open" />);
    await screen.findByRole("link", { name: "John Ssempa" });
    await user.type(screen.getByRole("searchbox", { name: "Search loaded applications" }), "john");
    expect(screen.queryByRole("link", { name: "Sarah Namutebi" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "John Ssempa" })).toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Search loaded applications" }));
    await user.type(screen.getByRole("searchbox", { name: "Search loaded applications" }), "app-3");
    expect(screen.getAllByRole("link", { name: "Sarah Namutebi" })).toHaveLength(1);
  });

  it("Load more uses next_cursor and appends", async () => {
    const user = setup();
    appPages = [jsonResponse(200, page(rows, "cursor-2")), jsonResponse(200, page([application({ id: "app-4", borrower_id: "acc-x" })]))];
    renderAs(<ApplicationList view="open" />, staffMe(["auditor"]));
    await screen.findByRole("link", { name: "app-1" });
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("link", { name: "app-4" })).toBeInTheDocument();
    expect(applicationCalls()[1]).toBe("/api/applications?status=submitted%2Cin_review&cursor=cursor-2&limit=25");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("assigns selected rows: one call per id with its own Idempotency-Key", async () => {
    const user = setup();
    renderAs(<ApplicationList view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    await user.click(screen.getByRole("checkbox", { name: "Select app-1" }));
    await user.click(screen.getByRole("checkbox", { name: "Select app-3" }));
    await user.click(screen.getByRole("button", { name: "Assign selected (2)" }));
    const dialog = screen.getByRole("alertdialog", { name: "Assign 2 applications" });
    await user.click(within(dialog).getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    const calls = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith("/assignment"));
    expect(calls.map((c) => c[0])).toEqual(["/api/applications/app-1/assignment", "/api/applications/app-3/assignment"]);
    const keys = calls.map((c) => (c[1].headers as Record<string, string>)["Idempotency-Key"]);
    expect(new Set(keys).size).toBe(2);
    expect(JSON.parse(calls[0]![1].body)).toEqual({ assignee_id: "staff-ann" });
  });

  it("reuses the key when retrying a failed assignment", async () => {
    const user = setup();
    renderAs(<ApplicationList view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    const real = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    let first = true;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/assignment") && first) {
        first = false;
        return jsonResponse(502, { error: "backend_unavailable" });
      }
      return real(url, init);
    });
    await user.click(screen.getByRole("checkbox", { name: "Select app-1" }));
    await user.click(screen.getByRole("button", { name: "Assign selected (1)" }));
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(await within(screen.getByRole("alertdialog")).findByText("1 application was not assigned")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry failed" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    const keys = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith("/assignment")).map((c) => (c[1].headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("credit managers can assign to another staff id", async () => {
    const user = setup();
    renderAs(<ApplicationList view="open" />, staffMe(["credit_manager"]));
    await screen.findByRole("link", { name: "app-1" });
    await user.click(screen.getByRole("checkbox", { name: "Select app-1" }));
    await user.click(screen.getByRole("button", { name: /Assign selected/ }));
    await user.click(screen.getByRole("radio", { name: "Another staff member" }));
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(screen.getByText(/Enter the staff member's id/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Staff member id"), "staff-bob");
    await user.click(screen.getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(JSON.parse(fetchMock.mock.calls.find((c) => String(c[0]).endsWith("/assignment"))![1].body)).toEqual({ assignee_id: "staff-bob" }));
  });

  it("auditors get no selection, no assign and no My queue", async () => {
    renderAs(<ApplicationList view="open" />, staffMe(["auditor"]));
    await screen.findByRole("link", { name: "app-1" });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "My queue" })).not.toBeInTheDocument();
  });

  it("shows Retry on 502 and recovers", async () => {
    const user = setup();
    appPages = [jsonResponse(502, { error: "backend_unavailable", detail: "down" }), jsonResponse(200, page(rows))];
    renderAs(<ApplicationList view="open" />);
    expect(await screen.findByText("Couldn't load all open applications")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "app-1" })).toBeInTheDocument();
  });

  it("shows the view's empty state, and is accessible", async () => {
    appPages = [jsonResponse(200, page([]))];
    const { container } = renderAs(<ApplicationList view="unassigned" />);
    expect(await screen.findByText("Every new application has an owner.")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});

describe("IdentityList", () => {
  it("lists IDs to check oldest first, with how long each has waited", async () => {
    renderAs(<IdentityList status="pending" />);
    const sarah = await screen.findByRole("link", { name: "Sarah Namutebi" });
    expect(sarah).toHaveAttribute("href", "/requests/id-checks/acc-sarah");
    expect(screen.getByRole("link", { name: "John Ssempa" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/identity-reviews?status=pending&limit=25");
    expect(screen.getByText("Waiting too long · 47h").closest("[data-tone]")).toHaveAttribute("data-tone", "danger");
    expect(screen.getByText("2h").closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
    expect(screen.getByRole("link", { name: "To check" })).toHaveAttribute("aria-current", "page");
  });

  it("Verified and Rejected query their status", async () => {
    renderAs(<IdentityList status="rejected" />);
    await screen.findByRole("link", { name: "Sarah Namutebi" });
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/identity-reviews?status=rejected&limit=25");
  });

  it("has empty and error states", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page([])));
    const { unmount } = renderAs(<IdentityList status="pending" />);
    expect(await screen.findByText(/No IDs are waiting/)).toBeInTheDocument();
    unmount();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<IdentityList status="pending" />);
    expect(await screen.findByText("Couldn't load id checks: to check")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("RequestsView", () => {
  it("has a tab per kind of work and puts the tab in the URL", async () => {
    const user = setup();
    const { container } = renderAs(<RequestsView tab="applications" view="open" idStatus="pending" />);
    expect(screen.getByRole("heading", { level: 1, name: "Requests" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Loan applications/ })).toHaveAttribute("aria-selected", "true");
    await screen.findByRole("link", { name: "app-1" });
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole("tab", { name: /ID checks/ }));
    expect(router.push).toHaveBeenCalledWith("/requests?tab=id-checks", { scroll: false });
    expect(await screen.findByRole("link", { name: "Sarah Namutebi" })).toHaveAttribute("href", "/requests/id-checks/acc-sarah");
  });
});
