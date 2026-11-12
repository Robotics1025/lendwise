import type { StaffSupportTicket, StaffSupportTicketDetail, SupportMessage } from "@lendwise/api-types";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notify } from "@/components/app/notify";
import { celebrate } from "@/components/app/SuccessOverlay";
import { dayLabel, mergeMessages } from "@/lib/support";
import { staffMe } from "@/test/fixtures";
import { nav, router } from "@/test/next-mocks";
import { jsonResponse, renderAs } from "@/test/render";
import { customer, loan } from "@/test/servicing-fixtures";

import { clearBorrowerNames } from "../BorrowerName";
import { ChatThread } from "./ChatThread";
import { chatIdFrom, HelpDesk } from "./HelpDesk";

vi.mock("@/components/app/notify", () => ({ notify: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/app/SuccessOverlay", () => ({ celebrate: vi.fn() }));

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

const SECOND = ticket({
  id: "t-2",
  reference: "LW-AB12CD",
  subject: "Change my number",
  category: "account",
  status: "answered",
  borrower_id: "acc-john",
  staff_unread_count: 0,
  unread_count: 0,
  updated_at: "2026-11-12T08:00:00Z",
  last_message: { author: "staff", body: "Update it under Profile.", created_at: "2026-11-12T08:00:00Z" },
});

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

/** The details pane sits beside the thread only on wide screens; tests pick the width. */
function setWide(wide: boolean) {
  window.matchMedia = ((query: string) => ({ matches: wide, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
}

const posts = () => fetchMock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "POST");

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  clearBorrowerNames();
  setWide(true);
  vi.mocked(notify.success).mockClear();
  vi.mocked(celebrate).mockClear();
  router.push.mockClear();
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u === "/api/customers/acc-john") return jsonResponse(200, customer({ id: "acc-john", full_name: "John Okello", profile: null }));
    if (u.startsWith("/api/customers/")) return jsonResponse(200, customer());
    if (u.startsWith("/api/loans?")) return jsonResponse(200, [loan({ id: "loan-2033", principal: "1000000", balance: "760000", next_due_date: "2026-11-21", next_due_amount: "380000" })]);
    if (u.startsWith("/api/support/tickets?")) {
      const status = new URLSearchParams(u.split("?")[1]).get("status");
      return jsonResponse(200, { items: [ticket(), SECOND].filter((t) => !status || t.status === status), next_cursor: null });
    }
    if (u.startsWith("/api/support/tickets/")) return jsonResponse(200, detail());
    throw new Error(`unexpected ${u}`);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  nav.pathname = "/";
  nav.search = "";
});

const inbox = () => screen.getByRole("region", { name: /Inbox$/ });
const row = (name: RegExp) => within(inbox()).getByRole("link", { name });

describe("HelpDesk inbox", () => {
  it("lists every conversation with the borrower's name, the last message, unread count or read ticks, and is axe clean", async () => {
    nav.pathname = "/chats";
    const { container } = renderAs(<HelpDesk />, staffMe(["operations"]));
    expect(await screen.findByRole("heading", { level: 1, name: /Inbox$/ })).toBeInTheDocument();
    const first = await within(inbox()).findByRole("link", { name: /Paid but the app still shows overdue/ });
    expect(first).toHaveAttribute("href", "/chats/t-1");
    expect(first).toHaveTextContent("2 unread messages");
    expect(first).toHaveTextContent("I paid 50,000");
    await waitFor(() => expect(first).toHaveTextContent("Sarah Namutebi"));
    const second = row(/Change my number/);
    expect(second).toHaveTextContent("You: Update it under Profile.");
    expect(within(second).getByRole("img", { name: "Read by the borrower" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/support/tickets?limit=20");
    const tabs = screen.getByRole("tablist", { name: "Conversation status" });
    expect(within(tabs).getByRole("tab", { name: /^All/ })).toHaveAttribute("aria-selected", "true");
    expect(within(tabs).getByRole("tab", { name: /^All/ })).toHaveTextContent("1 with unread messages");
    expect(screen.getByText("Pick a conversation")).toBeInTheDocument();
    await expectAxeClean(container);
  });

  it("filters by tab and by search, and sorts", async () => {
    const user = userEvent.setup();
    renderAs(<HelpDesk />, staffMe(["operations"]));
    await within(inbox()).findByRole("link", { name: /Change my number/ });
    await user.click(screen.getByRole("tab", { name: "Answered" }));
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => c[0] === "/api/support/tickets?status=answered&limit=20")).toBe(true));
    await waitFor(() => expect(within(inbox()).queryByRole("link", { name: /Paid but/ })).not.toBeInTheDocument());
    expect(row(/Change my number/)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /^All/ }));
    await within(inbox()).findByRole("link", { name: /Paid but/ });
    await user.type(screen.getByRole("searchbox", { name: "Search conversations" }), "LW-AB12");
    await waitFor(() => expect(within(inbox()).queryByRole("link", { name: /Paid but/ })).not.toBeInTheDocument());
    expect(row(/Change my number/)).toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Search conversations" }));
    await user.type(screen.getByRole("searchbox", { name: "Search conversations" }), "nobody at all");
    expect(await screen.findByText("No conversation matches")).toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Search conversations" }));

    await user.click(screen.getByRole("button", { name: "Sort conversations: Newest" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Oldest" }));
    await waitFor(() => {
      const links = within(inbox()).getAllByRole("link");
      expect(links[0]).toHaveAttribute("href", "/chats/t-2");
    });
  });

  it("opens on the tab named in ?status=", async () => {
    nav.search = "status=closed";
    renderAs(<HelpDesk />);
    expect(await screen.findByText("No conversations have been closed yet.")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/support/tickets?status=closed&limit=20");
  });

  it("has an error state with retry", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<HelpDesk />, staffMe(["admin"]));
    expect(await screen.findByText("Couldn't load conversations")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await within(inbox()).findByRole("link", { name: /Paid but/ })).toBeInTheDocument();
  });

  it("refreshes the list quietly while it is open", async () => {
    renderAs(<HelpDesk inboxPollMs={30} />, staffMe(["admin"]));
    await within(inbox()).findByRole("link", { name: /Paid but/ });
    await waitFor(() => expect(fetchMock.mock.calls.filter((c) => String(c[0]).startsWith("/api/support/tickets?")).length).toBeGreaterThanOrEqual(3));
    expect(screen.queryByText("Loading conversations…")).not.toBeInTheDocument();
  });

  it("pages with Load more", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [ticket()], next_cursor: "c2" }));
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { items: [ticket({ id: "t-9", subject: "Older one" })], next_cursor: null }));
    // Admins read chats but not customers, so no name lookups take the queued responses.
    renderAs(<HelpDesk />, staffMe(["admin"]));
    await user.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await within(inbox()).findByRole("link", { name: /Older one/ })).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/support/tickets?limit=20&cursor=c2");
  });
});

describe("HelpDesk conversation", () => {
  it("selecting a conversation updates the URL, shows the thread and details, and marks it read in the inbox", async () => {
    const user = userEvent.setup();
    nav.pathname = "/chats";
    const { container } = renderAs(<HelpDesk />, staffMe(["operations"]));
    await user.click(await within(inbox()).findByRole("link", { name: /Paid but/ }));
    expect(router.push).toHaveBeenCalledWith("/chats/t-1", { scroll: false });
    const log = await screen.findByRole("log", { name: "Messages in LW-7K2Q9P" });
    expect(within(log).getByText("I paid 50,000 by MTN this morning.")).toBeInTheDocument();
    expect(within(log).getByText(/LendWise, automatic message:/)).toBeInTheDocument();
    expect(within(log).getByText("Ann")).toBeInTheDocument();
    expect(within(log).getByRole("img", { name: "Read" })).toBeInTheDocument();
    // The inbox stays, with the open row marked and its unread count cleared.
    const first = row(/Paid but/);
    expect(first).toHaveAttribute("aria-current", "true");
    await waitFor(() => expect(first).not.toHaveTextContent("unread"));

    const details = screen.getByRole("complementary", { name: "Details" });
    expect(await within(details).findByRole("link", { name: "View profile" })).toHaveAttribute("href", "/customers/acc-sarah");
    expect(within(details).getByText("Kampala")).toBeInTheDocument();
    expect(within(details).getByText("Teacher")).toBeInTheDocument();
    expect(await within(details).findByText("UGX 760,000")).toBeInTheDocument();
    expect(within(details).getByText(/21 Nov 2026, UGX 380,000/)).toBeInTheDocument();
    expect(within(details).getByRole("link", { name: /UGX 1,000,000/ })).toHaveAttribute("href", "/loans/loan-2033");
    // Masked numbers cannot be dialled.
    expect(within(details).getByRole("button", { name: /Call/ })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: /Sarah Namutebi/ })).toBeInTheDocument());
    await expectAxeClean(container);
  });

  it("opens the conversation named in the URL", async () => {
    nav.pathname = "/chats/t-2";
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.startsWith("/api/support/tickets?")) return jsonResponse(200, { items: [ticket(), SECOND], next_cursor: null });
      if (u === "/api/support/tickets/t-2") return jsonResponse(200, { ...SECOND, messages: [{ id: "x", author: "staff", author_name: "Grace Akello", body: "Update it under Profile.", created_at: "2026-11-12T08:00:00Z" }] });
      return jsonResponse(404, { error: "not_found" });
    });
    renderAs(<HelpDesk />, staffMe(["admin"]));
    expect(await screen.findByRole("log", { name: "Messages in LW-AB12CD" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => c[0] === "/api/support/tickets/t-2")).toBe(true);
  });

  it("the details pane closes and comes back; on narrower screens it opens as a sheet", async () => {
    const user = userEvent.setup();
    nav.pathname = "/chats/t-1";
    renderAs(<HelpDesk />, staffMe(["operations"]));
    const details = await screen.findByRole("complementary", { name: "Details" });
    await user.click(within(details).getByRole("button", { name: "Close details" }));
    expect(screen.queryByRole("complementary", { name: "Details" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show or hide details" }));
    expect(screen.getByRole("complementary", { name: "Details" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show or hide details" }));
    expect(screen.queryByRole("complementary", { name: "Details" })).not.toBeInTheDocument();

    setWide(false);
    await user.click(screen.getByRole("button", { name: "Show or hide details" }));
    const sheet = await screen.findByRole("dialog", { name: "Customer details" });
    expect(await within(sheet).findByRole("link", { name: "View profile" })).toHaveAttribute("href", "/customers/acc-sarah");
    await user.click(within(sheet).getByRole("button", { name: "Close details" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("phones go back to the inbox", async () => {
    const user = userEvent.setup();
    nav.pathname = "/chats/t-1";
    renderAs(<HelpDesk />, staffMe(["operations"]));
    await screen.findByRole("log");
    await user.click(screen.getByRole("button", { name: "Back to inbox" }));
    expect(router.push).toHaveBeenCalledWith("/chats", { scroll: false });
    expect(screen.queryByRole("log")).not.toBeInTheDocument();
    expect(screen.getByText("Pick a conversation")).toBeInTheDocument();
  });

  it("roles that cannot read customers see the chat without a profile link", async () => {
    nav.pathname = "/chats/t-1";
    renderAs(<HelpDesk />, staffMe(["admin"]));
    const details = await screen.findByRole("complementary", { name: "Details" });
    expect(within(details).queryByRole("link", { name: "View profile" })).not.toBeInTheDocument();
    expect(within(details).getByText("acc-sarah")).toBeInTheDocument();
    expect(within(details).getByText("LW-7K2Q9P")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/customers/") || String(c[0]).startsWith("/api/loans"))).toBe(false);
  });
});

describe("ChatThread", () => {
  it("posts a reply with an Idempotency-Key, shows it in the thread and confirms with a toast", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    const reply: SupportMessage = { id: "m4", author: "staff", author_name: "Ann Mukasa", body: "Found it: the payment is now applied.", created_at: "2026-11-12T10:00:00Z" };
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/messages") && init?.method === "POST") return jsonResponse(201, reply);
      if (String(url).startsWith("/api/customers/")) return jsonResponse(200, customer());
      if (String(url).startsWith("/api/loans")) return jsonResponse(200, []);
      return jsonResponse(200, detail());
    });
    renderAs(<ChatThread ticketId="t-1" onChanged={onChanged} />, staffMe(["loan_officer"]));
    const box = await screen.findByLabelText("Reply to the borrower");
    await user.type(box, "  Found it: the payment is now applied.  ");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Found it: the payment is now applied.")).toBeInTheDocument();
    const post = posts()[0]!;
    expect(post[0]).toBe("/api/support/tickets/t-1/messages");
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({ body: "Found it: the payment is now applied." });
    expect(((post[1] as RequestInit).headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^support-/);
    expect(box).toHaveValue("");
    expect(notify.success).toHaveBeenCalledWith("Reply sent", "The borrower is told in the app.");
    expect(onChanged).toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 2, name: /Sarah Namutebi/ })).toHaveTextContent("Answered");
    // The new reply is sent but not read yet; the earlier one was read.
    expect(screen.getByRole("img", { name: "Sent" })).toBeInTheDocument();
  });

  it("does not send an empty reply, and reuses the key when retrying after a network error", async () => {
    const user = userEvent.setup();
    const sent: RequestInit[] = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/messages")) {
        sent.push(init!);
        if (sent.length === 1) throw new TypeError("network down");
        return jsonResponse(201, { id: "m5", author: "staff", author_name: "Ann", body: "Hello", created_at: "2026-11-12T10:01:00Z" });
      }
      return jsonResponse(200, detail());
    });
    renderAs(<ChatThread ticketId="t-1" />, staffMe(["admin"]));
    await user.click(await screen.findByRole("button", { name: "Send" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Write a message first.");
    expect(sent).toHaveLength(0);
    await user.type(screen.getByLabelText("Reply to the borrower"), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Could not reach the console server/)).toBeInTheDocument();
    await user.click(screen.getByLabelText("Reply to the borrower"));
    await user.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() => expect(sent).toHaveLength(2));
    const key = (i: number) => (sent[i]!.headers as Record<string, string>)["Idempotency-Key"];
    expect(key(1)).toBe(key(0));
  });

  it("explains a reply to a conversation closed meanwhile", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/messages") && init?.method === "POST") return jsonResponse(409, { error: "support_ticket_closed", detail: "closed" });
      return jsonResponse(200, detail());
    });
    renderAs(<ChatThread ticketId="t-1" />, staffMe(["admin"]));
    await user.type(await screen.findByLabelText("Reply to the borrower"), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This conversation is closed, so the reply was not sent.");
  });

  it("Solved closes the conversation with a celebration, Reopen brings the reply box back, and More actions marks it answered", async () => {
    const user = userEvent.setup();
    let status: StaffSupportTicket["status"] = "open";
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/status")) {
        status = JSON.parse(String(init!.body)).status;
        return jsonResponse(200, ticket({ status }));
      }
      return jsonResponse(200, detail({ status }));
    });
    renderAs(<ChatThread ticketId="t-1" />, staffMe(["admin"]));
    await user.click(await screen.findByRole("button", { name: "Solved" }));
    expect(await screen.findByRole("button", { name: "Reopen conversation" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Reply to the borrower")).not.toBeInTheDocument();
    const call = fetchMock.mock.calls.find((c) => String(c[0]).endsWith("/status"))!;
    expect(call[0]).toBe("/api/support/tickets/t-1/status");
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ status: "closed" });
    expect(((call[1] as RequestInit).headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^support-status-/);
    expect(celebrate).toHaveBeenCalledWith(expect.objectContaining({ title: "Conversation solved" }));
    await user.click(screen.getByRole("button", { name: "Reopen conversation" }));
    expect(await screen.findByLabelText("Reply to the borrower")).toBeInTheDocument();
    expect(notify.success).toHaveBeenCalledWith("Conversation reopened");
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Mark as answered" }));
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith("Marked as answered"));
  });

  it("auditors read the thread but cannot reply or change the status", async () => {
    const { container } = renderAs(<ChatThread ticketId="t-1" />, staffMe(["auditor"]));
    await screen.findByRole("log");
    expect(screen.getByText(/Read-only: auditors can read conversations/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Reply to the borrower")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Solved" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();
    await expectAxeClean(container);
  });

  it("does not mark the conversation read for auditors", async () => {
    const onRead = vi.fn();
    renderAs(<ChatThread ticketId="t-1" onRead={onRead} />, staffMe(["auditor"]));
    await screen.findByRole("log");
    expect(onRead).not.toHaveBeenCalled();
  });

  it("polls for new messages while open and appends them", async () => {
    let calls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).startsWith("/api/customers/")) return jsonResponse(200, customer());
      if (String(url).startsWith("/api/loans")) return jsonResponse(200, []);
      calls += 1;
      const extra: SupportMessage[] = calls > 1 ? [{ id: "m9", author: "borrower", author_name: null, body: "Any news?", created_at: "2026-11-12T10:30:00Z" }] : [];
      return jsonResponse(200, detail({ messages: [...MESSAGES, ...extra] }));
    });
    renderAs(<ChatThread ticketId="t-1" pollMs={30} />);
    expect(await screen.findByText("Any news?")).toBeInTheDocument();
    expect(screen.getAllByText("I paid 50,000 by MTN this morning.")).toHaveLength(1);
  });

  it("does not poll a closed conversation", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, detail({ status: "closed" })));
    renderAs(<ChatThread ticketId="t-1" pollMs={20} />, staffMe(["admin"]));
    await screen.findByRole("log");
    await new Promise((r) => setTimeout(r, 120));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("an unknown conversation says so without Retry and offers the way back", async () => {
    const onBack = vi.fn();
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "not_found" }));
    renderAs(<ChatThread ticketId="nope" onBack={onBack} />);
    expect(await screen.findByText("We couldn't find that conversation")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Back to inbox" }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe("helpers", () => {
  it("mergeMessages keeps one copy of each message, oldest first", () => {
    const merged = mergeMessages([MESSAGES[2]!, MESSAGES[0]!], [MESSAGES[1]!, MESSAGES[0]!]);
    expect(merged.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
  });

  it("chatIdFrom reads the conversation from the path", () => {
    expect(chatIdFrom("/chats")).toBeNull();
    expect(chatIdFrom("/chats/t-1")).toBe("t-1");
    expect(chatIdFrom("/customers/x")).toBeNull();
  });

  it("dayLabel says Today and Yesterday in Kampala", () => {
    const now = new Date("2026-11-12T10:00:00Z");
    expect(dayLabel("2026-11-12", now)).toBe("Today");
    expect(dayLabel("2026-11-11", now)).toBe("Yesterday");
    expect(dayLabel("2026-11-02", now)).toBe("2 Nov 2026");
  });
});
