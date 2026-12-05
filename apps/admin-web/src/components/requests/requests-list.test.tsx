import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { application, identityReview, page, staffMe } from "@/test/fixtures";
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
  application({ id: "app-2", borrower_id: "acc-john", sla_due_at: "2026-10-28T12:00:00Z", status: "in_review" }), // 3h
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
    if (withNames && u === "/api/customers/acc-sarah") return jsonResponse(200, customer());
    if (withNames && u === "/api/customers/acc-john") return jsonResponse(200, customer({ id: "acc-john", full_name: "John Ssempa" }));
    if (u.startsWith("/api/customers/")) return jsonResponse(404, { error: "not_found" });
    if (u.startsWith("/api/loans")) return jsonResponse(200, []);
    if (u.startsWith("/api/identity-reviews?status=pending"))
      return jsonResponse(200, page([identityReview(), identityReview({ account_id: "acc-2", full_name: "John Ssempa", submitted_at: "2026-10-28T07:00:00Z" })]));
    if (u.startsWith("/api/identity-reviews?status=verified")) return jsonResponse(200, page([identityReview({ account_id: "acc-3", full_name: "Grace Akello", status: "verified" })]));
    if (u.startsWith("/api/identity-reviews?status=rejected")) return jsonResponse(200, page([identityReview({ account_id: "acc-4", full_name: "Mary Achieng", status: "rejected" })]));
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
  it("shows applicant, amount, date applied and a status pill, as in the design", async () => {
    withNames = true;
    renderAs(<ApplicationList view="open" />);
    expect(await screen.findAllByRole("link", { name: "Sarah Namutebi" })).toHaveLength(2);
    expect(screen.getByRole("link", { name: "John Ssempa" })).toHaveAttribute("href", "/requests/applications/app-2");
    expect(screen.getByText("3+ applications")).toBeInTheDocument();
    expect(screen.getAllByText("1,000,000")).toHaveLength(3);
    expect(screen.getAllByText("27 Oct 2026")).toHaveLength(3);
    expect(screen.getAllByText("Pending review")).toHaveLength(3);
    expect(screen.getByRole("columnheader", { name: /Amount \(UGX\)/ })).toBeInTheDocument();
    expect(applicationCalls()[0]).toBe("/api/applications?status=submitted%2Cin_review%2Capproved%2Crejected%2Coffer_accepted%2Coffer_expired&limit=25");
  });

  it("the Waiting too long view keeps only the late ones", async () => {
    renderAs(<ApplicationList view="late" />);
    expect(await screen.findByRole("link", { name: "app-3" })).toHaveAttribute("href", "/requests/applications/app-3");
    expect(screen.queryByRole("link", { name: "app-1" })).not.toBeInTheDocument();
  });

  it("has no decision controls", async () => {
    renderAs(<ApplicationList view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(screen.queryByRole("button", { name: /approve|turn down|reject/i })).not.toBeInTheDocument();
  });

  it("Decided asks for decided statuses", async () => {
    renderAs(<ApplicationList view="decided" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(applicationCalls()[0]).toBe("/api/applications?status=approved%2Crejected%2Coffer_accepted%2Coffer_expired&limit=25");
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
    expect(applicationCalls()[1]).toContain("cursor=cursor-2");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("has no assignment: no selection, no Assign button and no My queue", async () => {
    renderAs(<ApplicationList view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /assign/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "My queue" })).not.toBeInTheDocument();
  });

  it("shows Retry on 502 and recovers", async () => {
    const user = setup();
    appPages = [jsonResponse(502, { error: "backend_unavailable", detail: "down" }), jsonResponse(200, page(rows))];
    renderAs(<ApplicationList view="open" />);
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "app-1" })).toBeInTheDocument();
  });

  it("shows the empty state, and is accessible", async () => {
    appPages = [jsonResponse(200, page([]))];
    const { container } = renderAs(<ApplicationList view="open" />);
    expect(await screen.findByText("No applications yet")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});

describe("IdentityList", () => {
  it("shows processing checks, outcomes and every record with a View link", async () => {
    renderAs(<IdentityList status="pending" />);
    expect(await screen.findByText("2 checks processing")).toBeInTheDocument();
    expect(screen.getByText("4 verification records")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View Sarah Namutebi" })).toHaveAttribute("href", "/requests/id-checks/acc-sarah");
    expect(screen.getAllByText("Processing").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not completed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("0772123456")).toHaveLength(4);
  });

  it("filters by tab", async () => {
    const user = setup();
    renderAs(<IdentityList status="pending" />);
    await screen.findByText("4 verification records");
    await user.click(screen.getByRole("button", { name: "Verified" }));
    expect(screen.getByText("1 verification record")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View Grace Akello" })).toBeInTheDocument();
  });

  it("has an error state with Retry", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<IdentityList status="pending" />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("RequestsView", () => {
  it("shows applications or identity checks from the URL, each with its own heading", async () => {
    const { container, unmount } = renderAs(<RequestsView tab="applications" view="open" idStatus="pending" />);
    expect(screen.getByRole("heading", { level: 1, name: "Loan applications" })).toBeInTheDocument();
    await screen.findByRole("link", { name: "app-1" });
    await expectNoAxeViolations(container);
    unmount();
    renderAs(<RequestsView tab="id-checks" view="open" idStatus="pending" />);
    expect(screen.getByRole("heading", { level: 1, name: "Identity verification" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "View Sarah Namutebi" })).toHaveAttribute("href", "/requests/id-checks/acc-sarah");
  });
});
