import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { SetPasswordForm } from "./SetPasswordForm";
import { SigninForm } from "./SigninForm";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  router.replace.mockReset();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("SigninForm", () => {
  it("has email and password only, and validates before calling the server", async () => {
    const user = userEvent.setup();
    render(<SigninForm next="/applications" />);
    expect(screen.queryByText(/google/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sign up|create an account/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText(/enter a work email/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Work email")).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the normalised email and goes to next", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { me: { id: "s1", roles: ["loan_officer"] } }));
    render(<SigninForm next="/applications?view=mine" />);
    await user.type(screen.getByLabelText("Work email"), " Ann@LendWise.ug ");
    await user.type(screen.getByLabelText("Password"), "correct-horse-1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/applications?view=mine"));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/auth/login");
    expect(JSON.parse(init.body)).toEqual({ email: "ann@lendwise.ug", password: "correct-horse-1" });
  });

  it.each([
    [401, { error: "invalid_credentials" }, /don't match a staff account/],
    [403, { error: "account_disabled" }, /deactivated/],
    [403, { error: "email_not_verified" }, /invite link/],
    [502, { error: "backend_unavailable" }, /try again in a moment/],
  ])("explains a %s %j", async (status, body, message) => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(status, body));
    render(<SigninForm next="/" />);
    await user.type(screen.getByLabelText("Work email"), "ann@lendwise.ug");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("SetPasswordForm", () => {
  it("checks length and confirmation, then signs in", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { me: { id: "s1" } }));
    render(<SetPasswordForm token="invite-token-1234567890" />);
    await user.type(screen.getByLabelText("New password"), "short");
    await user.click(screen.getByRole("button", { name: /set password/i }));
    expect(screen.getByText("Use at least 10 characters.")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("New password"));
    await user.type(screen.getByLabelText("New password"), "correct-horse-1");
    await user.type(screen.getByLabelText("Confirm password"), "correct-horse-2");
    await user.click(screen.getByRole("button", { name: /set password/i }));
    expect(screen.getByText(/don't match/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText("Confirm password"));
    await user.type(screen.getByLabelText("Confirm password"), "correct-horse-1");
    await user.click(screen.getByRole("button", { name: /set password/i }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ token: "invite-token-1234567890", password: "correct-horse-1" });
  });

  it("explains an expired invite", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(422, { error: "invalid_or_expired_token", detail: "Expired." }));
    render(<SetPasswordForm token="invite-token-1234567890" />);
    await user.type(screen.getByLabelText("New password"), "correct-horse-1");
    await user.type(screen.getByLabelText("Confirm password"), "correct-horse-1");
    await user.click(screen.getByRole("button", { name: /set password/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/expired or was already used/);
  });
});
