import type { StaffSupportTicket, StaffSupportTicketDetail, SupportMessage } from "@lendwise/api-types";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mergeMessages } from "@/lib/support";
import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { SupportInbox } from "./SupportInbox";
import { SupportThread } from "./SupportThread";

function ticket(overrides: Partial<StaffSupportTicket> = {}): StaffSupportTicket {
  return {
    id: "t-1",
    reference: "LW-7K2Q9P",
    category: "repayment",
    subject: "Paid but the app still shows overdue",
    status: "open",
    created_at: "2026-11-11T07:00:00Z",
    updated_at: "2026-11-12T09:55:00Z",
    last_message: { author: "borrower", body: "I paid 50,000 by MTN this morning.", created_at: "2026-11-12T09:55:00Z" },
    unread_count: 0,
    borrower_id: "acc-sarah",
    staff_unread_count: 2,
    ...overrides,
  };
}

const MESSAGES: SupportMessage[] = [
  { id: "m1", author: "borrower", author_name: null, body: "I paid 50,000 by MTN this morning.", created_at: "2026-11-11T07:00:00Z" },
  { id: "m2", author: "system", author_name: null, body: "Thanks, we have your request. Our team usually replies within a few hours.", created_at: "2026-11-11T07:00:01Z" },
  { id: "m3", author: "staff", author_name: "Ann Mukasa", body: "Thanks Sarah, checking with the provider now.", created_at: "2026-11-12T08:00:00Z" },
];

function detail(overrides: Partial<StaffSupportTicketDetail> = {}): StaffSupportTicketDetail {
  return { ...ticket(), messages: MESSAGES, ...overrides };
}

async function expectAxeClean(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.startsWith("/api/support/tickets?")) return jsonResponse(200, { items: [ticket(), ticket({ id: "t-2", reference: "LW-AB12CD", subject: "Change my number", category: "account", staff_unread_count: 0, last_message: null })], next_cursor: null });
    if (u.startsWith("/api/support/tickets/")) return jsonResponse(200, detail());
    throw new Error(`unexpected ${u}`);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("SupportInbox", () => {
  it("lists conversations with unread badges, linked to the thread, and is axe clean", async () => {
    const { container } = renderAs(<SupportInbox status="open" />, staffMe(["operations"]));
    const first = await screen.findByRole("link", { name: /Paid but the app still shows overdue/ });
    expect(first).toHaveAttribute("href", "/support/t-1");
    expect(first).toHaveTextContent("2 new unread messages");
    expect(first).toHaveTextContent("Borrower: I paid 50,000");
    expect(screen.getByRole("link", { name: /Change my number/ })).toHaveTextContent("No messages yet");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/support/tickets?status=open&limit=20");
    const tabs = screen.getByRole("navigation", { name: "Conversation status" });
    expect(within(tabs).getByRole("link", { name: /^Open/ })).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: /^Open/ })).toHaveTextContent("1 with unread messages");
    expect(within(tabs).getByRole("link", { name: "Closed" })).toHaveAttribute("href", "/support?status=closed");
    await expectAxeClean(container);
  });

  it("asks for the tab's status", async () => {
    renderAs(<SupportInbox status="closed" />);
    await screen.findAllByRole("link", { name: /Paid but/ });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/support/tickets?status=closed&limit=20");
  });

  it("has an empty state and an error state with retry", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [], next_cursor: null }));
    const { unmount } = renderAs(<SupportInbox status="answered" />);
    expect(await screen.findByText(/No conversations are waiting on the borrower/)).toBeInTheDocument();
    unmount();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<SupportInbox status="open" />);
    expect(await screen.findByText("Couldn't load conversations")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: /Paid but/ })).toBeInTheDocument();
  });

  it("refreshes the list quietly while it is open", async () => {
    renderAs(<SupportInbox status="open" pollMs={30} />);
    await screen.findByRole("link", { name: /Paid but/ });
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(screen.queryByTestId("loading")).not.toBeInTheDocument();
  });

  it("pages with Load more", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [ticket()], next_cursor: "c2" }));
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [ticket({ id: "t-9", subject: "Older one" })], next_cursor: null }));
    renderAs(<SupportInbox status="open" />);
    await user.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("link", { name: /Older one/ })).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/support/tickets?status=open&limit=20&cursor=c2");
  });
});

describe("SupportThread", () => {
  it("shows the chat: borrower and staff bubbles, the system note centred, and is axe clean", async () => {
    const { container } = renderAs(<SupportThread ticketId="t-1" />, staffMe(["operations"]));
    expect(await screen.findByRole("heading", { name: "Paid but the app still shows overdue" })).toBeInTheDocument();
    const log = screen.getByRole("log", { name: "Messages in LW-7K2Q9P" });
    expect(within(log).getByText("I paid 50,000 by MTN this morning.")).toBeInTheDocument();
    expect(within(log).getByText("Ann Mukasa")).toBeInTheDocument();
    expect(within(log).getByText(/LendWise, automatic message:/)).toBeInTheDocument();
    expect(within(log).getByText("11 Nov 2026")).toBeInTheDocument();
    expect(within(log).getByText("12 Nov 2026")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "acc-sarah" })).toHaveAttribute("href", "/customers/acc-sarah");
    expect(screen.getByRole("button", { name: "Open" })).toHaveAttribute("aria-pressed", "true");
    await expectAxeClean(container);
  });

  it("posts a reply with an Idempotency-Key and shows it in the thread", async () => {
    const user = userEvent.setup();
    const reply: SupportMessage = { id: "m4", author: "staff", author_name: "Ann Mukasa", body: "Found it: the payment is now applied.", created_at: "2026-11-12T10:00:00Z" };
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/messages") && init?.method === "POST") return jsonResponse(201, reply);
      return jsonResponse(200, detail());
    });
    renderAs(<SupportThread ticketId="t-1" />, staffMe(["loan_officer"]));
    const box = await screen.findByLabelText("Reply to the borrower");
    await user.type(box, "  Found it: the payment is now applied.  ");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Found it: the payment is now applied.")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "POST")!;
    expect(post[0]).toBe("/api/support/tickets/t-1/messages");
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({ body: "Found it: the payment is now applied." });
    expect(((post[1] as RequestInit).headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^support-/);
    expect(box).toHaveValue("");
    expect(screen.getByRole("button", { name: "Answered" })).toHaveAttribute("aria-pressed", "true");
  });

  it("does not send an empty reply, and reuses the key when retrying after a network error", async () => {
    const user = userEvent.setup();
    const posts: RequestInit[] = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/messages")) {
        posts.push(init!);
        if (posts.length === 1) throw new TypeError("network down");
        return jsonResponse(201, { id: "m5", author: "staff", author_name: "Ann", body: "Hello", created_at: "2026-11-12T10:01:00Z" });
      }
      return jsonResponse(200, detail());
    });
    renderAs(<SupportThread ticketId="t-1" />);
    await user.click(await screen.findByRole("button", { name: "Send" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Write a message first.");
    expect(posts).toHaveLength(0);
    await user.type(screen.getByLabelText("Reply to the borrower"), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Could not reach the console server/)).toBeInTheDocument();
    await user.click(screen.getByLabelText("Reply to the borrower"));
    await user.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() => expect(posts).toHaveLength(2));
    const key = (i: number) => (posts[i].headers as Record<string, string>)["Idempotency-Key"];
    expect(key(1)).toBe(key(0));
  });

  it("explains a reply to a conversation closed meanwhile", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/messages") && init?.method === "POST") return jsonResponse(409, { error: "support_ticket_closed", detail: "closed" });
      return jsonResponse(200, detail());
    });
    renderAs(<SupportThread ticketId="t-1" />);
    await user.type(await screen.findByLabelText("Reply to the borrower"), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This conversation is closed, so the reply was not sent.");
  });

  it("changes the status, and a closed conversation offers Reopen instead of the reply box", async () => {
    const user = userEvent.setup();
    let status: StaffSupportTicket["status"] = "open";
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/status")) {
        status = JSON.parse(String(init!.body)).status;
        return jsonResponse(200, ticket({ status }));
      }
      return jsonResponse(200, detail({ status }));
    });
    renderAs(<SupportThread ticketId="t-1" />, staffMe(["admin"]));
    await user.click(await screen.findByRole("button", { name: "Closed" }));
    expect(await screen.findByRole("button", { name: "Reopen conversation" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Reply to the borrower")).not.toBeInTheDocument();
    const call = fetchMock.mock.calls.find((c) => String(c[0]).endsWith("/status"))!;
    expect(call[0]).toBe("/api/support/tickets/t-1/status");
    expect(((call[1] as RequestInit).headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^support-status-/);
    await user.click(screen.getByRole("button", { name: "Reopen conversation" }));
    expect(await screen.findByLabelText("Reply to the borrower")).toBeInTheDocument();
  });

  it("auditors read the thread but cannot reply or change the status", async () => {
    const { container } = renderAs(<SupportThread ticketId="t-1" />, staffMe(["auditor"]));
    await screen.findByRole("log");
    expect(screen.getByText(/Read-only: auditors can read conversations/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Reply to the borrower")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Closed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();
    await expectAxeClean(container);
  });

  it("polls for new messages while open and appends them", async () => {
    let calls = 0;
    fetchMock.mockImplementation(async () => {
      calls += 1;
      const extra: SupportMessage[] = calls > 1 ? [{ id: "m9", author: "borrower", author_name: null, body: "Any news?", created_at: "2026-11-12T10:30:00Z" }] : [];
      return jsonResponse(200, detail({ messages: [...MESSAGES, ...extra] }));
    });
    renderAs(<SupportThread ticketId="t-1" pollMs={30} />);
    expect(await screen.findByText("Any news?")).toBeInTheDocument();
    expect(screen.getAllByText("I paid 50,000 by MTN this morning.")).toHaveLength(1);
  });

  it("does not poll a closed conversation", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, detail({ status: "closed" })));
    renderAs(<SupportThread ticketId="t-1" pollMs={20} />);
    await screen.findByRole("log");
    await new Promise((r) => setTimeout(r, 120));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("an unknown conversation says so without Retry", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "not_found" }));
    renderAs(<SupportThread ticketId="nope" />);
    expect(await screen.findByText("We couldn't find that conversation")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All conversations" })).toHaveAttribute("href", "/support");
  });
});

describe("mergeMessages", () => {
  it("keeps one copy of each message, oldest first", () => {
    const merged = mergeMessages([MESSAGES[2], MESSAGES[0]], [MESSAGES[1], MESSAGES[0]]);
    expect(merged.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
  });
});
