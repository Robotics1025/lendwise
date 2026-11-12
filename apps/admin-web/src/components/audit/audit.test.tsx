import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";
import { auditEntry } from "@/test/servicing-fixtures";

import { AuditLog, actionLabel } from "./AuditLog";

let fetchMock: ReturnType<typeof vi.fn>;
function stub(handler: (url: URL) => Response) {
  fetchMock = vi.fn(async (input: RequestInfo | URL) => handler(new URL(String(input), "http://localhost")));
  vi.stubGlobal("fetch", fetchMock);
}
const urls = () => fetchMock.mock.calls.map((c) => String(c[0]));
const rows = () => within(screen.getByRole("table", { name: "Audit log entries" })).getAllByRole("row");
const row = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;
afterEach(() => vi.unstubAllGlobals());

const ACCOUNT = "3f2a1c4e-0000-4000-8000-000000000001";
const ENTRIES = [
  auditEntry({ id: "a1", action: "identity.verified", actor_id: "staff-ann" }),
  auditEntry({ id: "a2", action: "staff.roles_changed", actor_id: "staff-admin-0001", account_id: "4b000000-0000-4000-8000-000000000009", detail: { roles: "auditor,admin" } }),
  auditEntry({ id: "a3", action: "identity.rejected", actor_id: "staff-bob", detail: { reason_code: "NAME_MISMATCH" } }),
];

describe("AuditLog", () => {
  it("labels actions for people", () => {
    expect(actionLabel("identity.verified")).toBe("Identity verified");
    expect(actionLabel("staff.roles_changed")).toBe("Staff roles changed");
  });

  it("lists who did what and when, linking customer accounts only, axe clean", async () => {
    stub(() => jsonResponse(200, { items: ENTRIES, next_cursor: null }));
    const { container } = renderAs(<AuditLog />, staffMe(["credit_manager"], { id: "staff-ann" }));
    await screen.findByRole("table", { name: "Audit log entries" });
    expect(rows()).toHaveLength(4);
    const first = row("Identity verified");
    expect(within(first).getByText("You")).toBeInTheDocument();
    expect(within(first).getByRole("link", { name: /open customer/ })).toHaveAttribute("href", `/customers/${ACCOUNT}`);
    expect(within(row("Staff roles changed")).queryByRole("link")).not.toBeInTheDocument();
    expect(row("Identity rejected")).toHaveTextContent("Reason code:NAME_MISMATCH");
    await expectNoAxeViolations(container);
  });

  it("filters by account through the API and by action and person in the browser", async () => {
    const user = userEvent.setup();
    stub((url) => jsonResponse(200, { items: url.searchParams.get("account_id") ? [ENTRIES[0]] : ENTRIES, next_cursor: null }));
    renderAs(<AuditLog />, staffMe(["auditor"]));
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Filter" }));
    await user.click(screen.getByRole("combobox", { name: "What happened" }));
    await user.click(await screen.findByRole("option", { name: "Identity rejected" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    await user.click(screen.getByRole("combobox", { name: "What happened" }));
    await user.click(await screen.findByRole("option", { name: "All" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(rows()).toHaveLength(4));
    await user.type(screen.getByRole("searchbox", { name: "Done by" }), "admin");
    expect(rows()).toHaveLength(2);
    await user.clear(screen.getByRole("searchbox", { name: "Done by" }));

    const box = screen.getByLabelText("Account id");
    await user.type(box, "not-a-uuid");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByText(/Enter a full account id/)).toBeInTheDocument();
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(urls().filter((u) => u.includes("account_id"))).toHaveLength(0);
    await user.clear(box);
    await user.type(box, `${ACCOUNT}{Enter}`);
    await waitFor(() => expect(urls()).toContain(`/api/audit-log?account_id=${ACCOUNT}&limit=50`));
    await waitFor(() => expect(rows()).toHaveLength(2));
    // Many typed keys and two menus: slow when the whole suite runs in parallel.
  }, 30_000);

  it("opens filtered by ?account= and pages by cursor", async () => {
    const user = userEvent.setup();
    stub((url) => (url.searchParams.get("cursor") === "next1" ? jsonResponse(200, { items: [auditEntry({ id: "a9", action: "identity.submitted" })], next_cursor: null }) : jsonResponse(200, { items: ENTRIES, next_cursor: "next1" })));
    renderAs(<AuditLog initialAccount={ACCOUNT} />, staffMe(["admin"]));
    await screen.findByRole("table");
    expect(urls()[0]).toBe(`/api/audit-log?account_id=${ACCOUNT}&limit=50`);
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Identity submitted")).toBeInTheDocument();
    expect(urls().at(-1)).toBe(`/api/audit-log?account_id=${ACCOUNT}&cursor=next1&limit=50`);
  });

  it("shows empty and error states", async () => {
    const user = userEvent.setup();
    let fail = true;
    stub(() => (fail ? jsonResponse(504, { error: "backend_timeout", detail: "" }) : jsonResponse(200, { items: [], next_cursor: null })));
    renderAs(<AuditLog />, staffMe(["auditor"]));
    expect(await screen.findByText("Couldn't load audit log entries")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Nothing recorded yet")).toBeInTheDocument();
  });
});
