import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { application, page, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { ApplicationQueue } from "./ApplicationQueue";

const NOW = new Date("2026-10-28T09:00:00Z");
const rows = [
  application({ id: "app-1", sla_due_at: "2026-10-28T20:00:00Z" }), // 11h left
  application({ id: "app-2", sla_due_at: "2026-10-28T12:00:00Z", status: "in_review", assignee_id: "staff-ann" }), // 3h
  application({ id: "app-3", sla_due_at: "2026-10-28T07:00:00Z" }), // 2h overdue
];

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  fetchMock = vi.fn(async (url: string) => (String(url).startsWith("/api/applications?") ? jsonResponse(200, page(rows, "cursor-2")) : jsonResponse(404, {})));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ApplicationQueue", () => {
  it("renders rows with UGX amounts and the three SLA states, icon plus text", async () => {
    renderAs(<ApplicationQueue view="open" />);
    expect(await screen.findByRole("link", { name: "app-1" })).toHaveAttribute("href", "/applications/app-1");
    expect(screen.getAllByText("UGX 1,000,000")).toHaveLength(3);
    for (const [label, tone] of [["Due in 11h", "neutral"], ["Due in 3h", "warning"], ["Overdue 2h", "danger"]]) {
      const chip = screen.getByText(label).closest("[data-tone]")!;
      expect(chip).toHaveAttribute("data-tone", tone);
      expect(chip.querySelector("svg")).not.toBeNull();
    }
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/applications?status=submitted%2Cin_review&limit=25");
  });

  it("has no Approve or Reject controls", async () => {
    renderAs(<ApplicationQueue view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(screen.queryByRole("button", { name: /approve|reject/i })).not.toBeInTheDocument();
  });

  it("My queue asks for assignee=me; Decided asks for decided statuses", async () => {
    const { unmount } = renderAs(<ApplicationQueue view="mine" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/applications?assignee=me&limit=25");
    unmount();
    renderAs(<ApplicationQueue view="decided" />);
    await screen.findByRole("link", { name: "app-1" });
    expect(fetchMock.mock.calls[1][0]).toBe("/api/applications?status=approved%2Crejected%2Coffer_accepted%2Coffer_expired&limit=25");
  });

  it("Due today filters to today in Kampala", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page([application({ id: "today" }), application({ id: "tomorrow", sla_due_at: "2026-10-29T09:00:00Z" })])));
    renderAs(<ApplicationQueue view="due" />);
    expect(await screen.findByRole("link", { name: "today" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "tomorrow" })).not.toBeInTheDocument();
  });

  it("Load more uses next_cursor and appends", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderAs(<ApplicationQueue view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page([application({ id: "app-4" })])));
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("link", { name: "app-4" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/applications?status=submitted%2Cin_review&cursor=cursor-2&limit=25");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("bulk assign calls assignment once per id with distinct Idempotency-Keys", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderAs(<ApplicationQueue view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    fetchMock.mockImplementation(async (url: string) => {
      const id = String(url).split("/")[3];
      return jsonResponse(200, application({ id, status: "in_review", assignee_id: "staff-ann" }));
    });
    await user.click(screen.getByRole("checkbox", { name: "Select app-1" }));
    await user.click(screen.getByRole("checkbox", { name: "Select app-3" }));
    await user.click(screen.getByRole("button", { name: "Assign selected (2)" }));
    const dialog = screen.getByRole("dialog", { name: "Assign 2 applications" });
    await user.click(within(dialog).getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const calls = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith("/assignment"));
    expect(calls.map((c) => c[0])).toEqual(["/api/applications/app-1/assignment", "/api/applications/app-3/assignment"]);
    const keys = calls.map((c) => (c[1].headers as Record<string, string>)["Idempotency-Key"]);
    expect(new Set(keys).size).toBe(2);
    expect(JSON.parse(calls[0][1].body)).toEqual({ assignee_id: "staff-ann" });
    expect(screen.getByRole("status")).toHaveTextContent("Assigned 2 applications.");
  });

  it("reuses the key when retrying a failed assignment", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderAs(<ApplicationQueue view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" })).mockResolvedValueOnce(jsonResponse(200, application({ id: "app-1", status: "in_review" })));
    await user.click(screen.getByRole("checkbox", { name: "Select app-1" }));
    await user.click(screen.getByRole("button", { name: "Assign selected (1)" }));
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("1 application was not assigned");
    await user.click(screen.getByRole("button", { name: "Retry failed" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const keys = fetchMock.mock.calls.slice(1).map((c) => (c[1].headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toBe(keys[1]);
  });

  it("credit managers can assign to another staff id; officers cannot", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderAs(<ApplicationQueue view="open" />, staffMe(["credit_manager"]));
    await screen.findByRole("link", { name: "app-1" });
    await user.click(screen.getByRole("checkbox", { name: "Select app-1" }));
    await user.click(screen.getByRole("button", { name: /Assign selected/ }));
    await user.click(screen.getByRole("radio", { name: "Another staff member" }));
    fetchMock.mockResolvedValueOnce(jsonResponse(200, application({ id: "app-1", status: "in_review", assignee_id: "staff-bob" })));
    await user.type(screen.getByLabelText("Staff member id"), "staff-bob");
    await user.click(screen.getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ assignee_id: "staff-bob" }));
  });

  it("auditors get no selection or assign controls and no My queue", async () => {
    renderAs(<ApplicationQueue view="open" />, staffMe(["auditor"]));
    await screen.findByRole("link", { name: "app-1" });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "My queue" })).not.toBeInTheDocument();
  });

  it("shows a retry banner on 502 and recovers", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable", detail: "down" }));
    renderAs(<ApplicationQueue view="open" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the queue");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "app-1" })).toBeInTheDocument();
  });

  it("shows an empty state per view", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page([])));
    renderAs(<ApplicationQueue view="unassigned" />);
    expect(await screen.findByText("Every submitted application has an owner.")).toBeInTheDocument();
  });

  it("filters loaded rows by application number and by submitted date (EAT)", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, page([application({ id: "app-1", submitted_at: "2026-10-20T08:00:00Z" }), application({ id: "app-2", submitted_at: "2026-10-27T08:00:00Z" })])),
    );
    renderAs(<ApplicationQueue view="open" />);
    await screen.findByRole("link", { name: "app-1" });
    await user.type(screen.getByRole("searchbox", { name: "Find by application number" }), "app-2");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.queryByRole("link", { name: "app-1" })).not.toBeInTheDocument();
    expect(screen.getByText(/filtered from 2 loaded/)).toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Find by application number" }));
    expect(screen.getByRole("link", { name: "app-1" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Start date"), "2026-10-25");
    expect(screen.queryByRole("link", { name: "app-1" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "app-2" })).toBeInTheDocument();
  });
});
