import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notify } from "@/components/app/notify";
import { expectNoAxeViolations } from "@/test/axe";
import { page, staffMe, staffMember } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { SELF_MESSAGE, StaffManager } from "./StaffManager";
import { celebrate } from "@/components/app/SuccessOverlay";

vi.mock("@/components/app/SuccessOverlay", async (real) => ({ ...(await real<object>()), celebrate: vi.fn() }));

const admin = staffMe(["admin"], { id: "staff-ann" });
const members = [
  staffMember({ id: "staff-ann", full_name: "Ann Mukasa", email: "ann@lendwise.ug", roles: ["admin"] }),
  staffMember(),
  staffMember({ id: "staff-cat", full_name: "Cate Achieng", email: "cate@lendwise.ug", roles: ["auditor"], activated_at: null, last_sign_in_at: null }),
];

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (!init?.method) return jsonResponse(200, page(members, "next-1"));
    if (init.method === "POST") return jsonResponse(201, staffMember({ id: "staff-new", ...JSON.parse(String(init.body)), activated_at: null, last_sign_in_at: null }));
    const id = String(url).split("/").pop();
    return jsonResponse(200, { ...members.find((m) => m.id === id), ...JSON.parse(String(init.body)) });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const writes = () => fetchMock.mock.calls.filter((c) => c[1]?.method);
const row = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

describe("StaffManager", () => {
  it("lists staff from GET /v1/staff with roles and status, axe clean", async () => {
    const { container } = renderAs(<StaffManager />, admin);
    expect(await screen.findByText("Bob Okello")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/staff?limit=50");
    expect(within(row("Cate Achieng")).getByText("Invite sent")).toBeInTheDocument();
    expect(within(row("Bob Okello")).getByText("Active")).toBeInTheDocument();
    expect(within(row("Bob Okello")).getByText("Loan officer")).toBeInTheDocument();
    expect(within(row("Ann Mukasa")).getByText("You")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("finds staff by name or email", async () => {
    const user = userEvent.setup();
    renderAs(<StaffManager />, admin);
    await screen.findByText("Bob Okello");
    await user.type(screen.getByRole("searchbox", { name: "Find staff by name or email" }), "cate@");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
  });

  it("invites with an Idempotency-Key and a normalised email", async () => {
    const user = userEvent.setup();
    renderAs(<StaffManager />, admin);
    await user.click(await screen.findByRole("button", { name: "Invite staff" }));
    const dialog = screen.getByRole("dialog", { name: "Invite staff" });
    await user.click(within(dialog).getByRole("button", { name: "Send invite" }));
    expect(within(dialog).getByText("Choose at least one role.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Work email"), " Dan@LendWise.ug ");
    await user.type(within(dialog).getByLabelText("Full name"), "Dan Kato");
    await user.click(within(dialog).getByRole("checkbox", { name: /Credit manager/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /Loan officer/ }));
    await user.click(within(dialog).getByRole("button", { name: "Send invite" }));
    await waitFor(() => expect(celebrate).toHaveBeenCalledWith(expect.objectContaining({ title: "Invite sent", description: expect.stringContaining("dan@lendwise.ug") })));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/staff");
    expect(JSON.parse(init.body)).toEqual({ email: "dan@lendwise.ug", full_name: "Dan Kato", roles: ["loan_officer", "credit_manager"] });
    expect(init.headers["Idempotency-Key"]).toMatch(/^.{8,128}$/);
    expect(await screen.findByText("Dan Kato")).toBeInTheDocument();
  });

  it("shows email_in_use on the email field", async () => {
    const user = userEvent.setup();
    renderAs(<StaffManager />, admin);
    await user.click(await screen.findByRole("button", { name: "Invite staff" }));
    fetchMock.mockResolvedValueOnce(jsonResponse(409, { error: "email_in_use", detail: "taken" }));
    await user.type(screen.getByLabelText("Work email"), "bob@lendwise.ug");
    await user.type(screen.getByLabelText("Full name"), "Bob Again");
    await user.click(screen.getByRole("checkbox", { name: /Auditor/ }));
    await user.click(screen.getByRole("button", { name: "Send invite" }));
    expect(await screen.findByText(/already uses this email/)).toBeInTheDocument();
    expect(screen.getByLabelText("Work email")).toHaveAttribute("aria-invalid", "true");
  });

  it("changes roles through a confirmation and PATCHes {roles}", async () => {
    const user = userEvent.setup();
    const toast = vi.spyOn(notify, "success");
    renderAs(<StaffManager />, admin);
    await user.click(await screen.findByRole("button", { name: "Edit roles for Bob Okello" }));
    await user.click(screen.getByRole("button", { name: "Review change…" }));
    expect(screen.getByText("Nothing has changed.")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /Credit manager/ }));
    await user.click(screen.getByRole("button", { name: "Review change…" }));
    const confirm = screen.getByRole("alertdialog", { name: "Save the role change?" });
    expect(within(confirm).getByText("Credit manager")).toBeInTheDocument();
    await user.click(within(confirm).getByRole("button", { name: "Save roles" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][0]).toBe("/api/staff/staff-bob");
    expect(writes()[0][1].method).toBe("PATCH");
    expect(JSON.parse(writes()[0][1].body)).toEqual({ roles: ["loan_officer", "credit_manager"] });
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Roles updated for Bob Okello"));
  });

  it("explains the self-protection 409 cannot_modify_self when removing your own admin role", async () => {
    const user = userEvent.setup();
    renderAs(<StaffManager />, admin);
    await user.click(await screen.findByRole("button", { name: "Edit roles for Ann Mukasa" }));
    await user.click(screen.getByRole("checkbox", { name: /Auditor/ }));
    await user.click(screen.getByRole("checkbox", { name: /^Admin/ }));
    expect(screen.getByText(/removing your own Admin role/)).toBeInTheDocument();
    fetchMock.mockResolvedValueOnce(jsonResponse(409, { error: "cannot_modify_self", detail: "Admins cannot remove their own admin role." }));
    await user.click(screen.getByRole("button", { name: "Review change…" }));
    await user.click(screen.getByRole("button", { name: "Save roles" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(SELF_MESSAGE);
  });

  it("deactivates after confirmation, and shows cannot_modify_self for yourself", async () => {
    const user = userEvent.setup();
    renderAs(<StaffManager />, admin);
    await user.click(await screen.findByRole("button", { name: "Deactivate Bob Okello" }));
    const dialog = screen.getByRole("alertdialog", { name: "Deactivate Bob Okello?" });
    expect(dialog).toHaveTextContent(/signed out everywhere/);
    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));
    await waitFor(() => expect(JSON.parse(writes()[0][1].body)).toEqual({ active: false }));
    await waitFor(() => expect(within(row("Bob Okello")).getByText("Deactivated")).toBeInTheDocument());

    fetchMock.mockResolvedValueOnce(jsonResponse(409, { error: "cannot_modify_self", detail: "Admins cannot deactivate themselves." }));
    await user.click(screen.getByRole("button", { name: "Deactivate Ann Mukasa" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Deactivate" }));
    expect(await within(screen.getByRole("alertdialog")).findByRole("alert")).toHaveTextContent(SELF_MESSAGE);
  });

  it("loads more with the cursor and has a retry state", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<StaffManager />, admin);
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    await screen.findByText("Bob Okello");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page([staffMember({ id: "staff-dee", full_name: "Dee Nansubuga" })])));
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Dee Nansubuga")).toBeInTheDocument();
    expect(fetchMock.mock.calls.at(-1)![0]).toBe("/api/staff?limit=50&cursor=next-1");
  });
});
