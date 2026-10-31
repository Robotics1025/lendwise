import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonResponse, routeFetch } from "@/test/http";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh: vi.fn() }) }));

const { SignupForm } = await import("./SignupForm");
const { VerifyCodeForm } = await import("./VerifyCodeForm");
const { SetPasswordForm } = await import("./SetPasswordForm");
const { ForgotPasswordForm } = await import("./ForgotPasswordForm");
const { ResetCodeForm } = await import("./ResetCodeForm");
const { ResetPasswordForm } = await import("./ResetPasswordForm");
const { SigninForm } = await import("./SigninForm");
const { ResendEmail } = await import("./ResendEmail");

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ME = { id: "a", roles: ["borrower"], email: "jane@example.com", email_verified: true, display_name: null, mobile_money_number: null };

describe("SignupForm (Figma design: email, then a code)", () => {
  it("asks only for the email, plus Apple and Google", () => {
    render(<SignupForm />);
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Apple" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue with google/i })).toBeInTheDocument();
  });

  it("explains a bad email next to the field and sends nothing", async () => {
    const fetchMock = routeFetch({ "/api/auth/signup": () => jsonResponse(202, {}) });
    render(<SignupForm />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "jane" } });
    fireEvent.click(screen.getByRole("button", { name: "Send verification email" }));
    expect(await screen.findByText("Enter a valid email address, like name@example.com.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the code and moves to the code screen", async () => {
    const fetchMock = routeFetch({ "/api/auth/signup": () => jsonResponse(202, { status: "verification_sent" }) });
    render(<SignupForm />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " Jane@Example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send verification email" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/signup/verify?email=jane%40example.com"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ email: "jane@example.com" });
  });

  it("keeps the form and offers a retry when the service is down", async () => {
    routeFetch({ "/api/auth/signup": () => jsonResponse(502, { error: "backend_unavailable", detail: "x" }) });
    render(<SignupForm />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send verification email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't send the code just now");
    expect(push).not.toHaveBeenCalled();
  });

  it("disables Google with an explanation when Firebase isn't configured", () => {
    render(<SignupForm />);
    expect(screen.getByRole("button", { name: /continue with google/i })).toBeDisabled();
    expect(screen.getByText(/Google sign-in isn't set up yet/)).toBeInTheDocument();
  });

  it("explains that Apple sign-in isn't available yet", async () => {
    render(<SignupForm />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Apple" }));
    expect(await screen.findByText(/Apple sign-in isn't available yet/)).toBeInTheDocument();
  });
});

describe("VerifyCodeForm", () => {
  it("needs 6 digits, then signs in with the code and moves on to the password", async () => {
    const fetchMock = routeFetch({ "/api/auth/verify-email-code": () => jsonResponse(200, { me: ME }) });
    render(<VerifyCodeForm email="jane@example.com" />);
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    expect(await screen.findByText("Enter the 6-digit code from the email.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "12a34 56" } });
    expect(screen.getByLabelText("6-digit code")).toHaveValue("123456");
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/signup/password"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ email: "jane@example.com", code: "123456" });
  });

  it("says when the code is wrong, and can send a new one", async () => {
    routeFetch({
      "/api/auth/verify-email-code": () => jsonResponse(422, { error: "invalid_or_expired_code", detail: "x" }),
      "/api/auth/resend-verification": () => jsonResponse(202, {}),
    });
    render(<VerifyCodeForm email="jane@example.com" />);
    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    expect(await screen.findByText(/That code is wrong or has expired/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Didn’t receive it? Resend code" }));
    expect(await screen.findByText(/We sent a new code/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Resend in \d+s/ })).toBeDisabled();
  });
});

describe("SetPasswordForm", () => {
  it("checks the password, saves it and goes to onboarding", async () => {
    const fetchMock = routeFetch({ "/api/me/password": () => jsonResponse(200, ME) });
    render(<SetPasswordForm />);
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Use at least 10 characters.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-horse-1" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "correct-horse-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ password: "correct-horse-1" });
  });

  it("asks to start again when the sign-up session has ended", async () => {
    routeFetch({ "/api/me/password": () => jsonResponse(401, { error: "authentication_required", detail: "x" }) });
    render(<SetPasswordForm />);
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-horse-1" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "correct-horse-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Start again with your email");
  });
});

describe("SigninForm", () => {
  function fill(email: string, password: string) {
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
    fireEvent.click(screen.getByRole("button", { name: "Login" }));
  }

  it("sends 'remember' as ticked; it starts unticked", async () => {
    const fetchMock = routeFetch({ "/api/auth/login": () => jsonResponse(200, { me: { ...ME, onboarding_completed: true } }) });
    render(<SigninForm next="/" />);
    const remember = screen.getByRole("checkbox", { name: "Remember me" });
    expect(remember).not.toBeChecked();
    fireEvent.click(remember);
    fill("jane@example.com", "correct-horse-1");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      email: "jane@example.com",
      password: "correct-horse-1",
      remember: true,
    });
  });

  it("links Forgot password to the recovery screens", () => {
    render(<SigninForm next="/" />);
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
  });

  it("signs in and goes to onboarding when it isn't finished", async () => {
    routeFetch({ "/api/auth/login": () => jsonResponse(200, { me: { ...ME, onboarding_completed: false } }) });
    render(<SigninForm next="/apply" />);
    fill("jane@example.com", "correct-horse-1");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
  });

  it("goes to the requested page when onboarding is done", async () => {
    routeFetch({ "/api/auth/login": () => jsonResponse(200, { me: { ...ME, onboarding_completed: true } }) });
    render(<SigninForm next="/apply" />);
    fill("jane@example.com", "correct-horse-1");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/apply"));
  });

  it("says the same thing for a wrong password or an unknown email", async () => {
    routeFetch({ "/api/auth/login": () => jsonResponse(401, { error: "invalid_credentials", detail: "x" }) });
    render(<SigninForm next="/" />);
    fill("nobody@example.com", "wrong-password");
    expect(await screen.findByRole("alert")).toHaveTextContent("That email and password don't match an account.");
  });

  it("offers to resend the confirmation email when the address isn't confirmed", async () => {
    routeFetch({ "/api/auth/login": () => jsonResponse(403, { error: "email_not_verified", detail: "x" }) });
    render(<SigninForm next="/" />);
    fill("jane@example.com", "correct-horse-1");
    expect(await screen.findByRole("alert")).toHaveTextContent("Confirm your email first");
    expect(screen.getByRole("button", { name: "Resend confirmation email" })).toBeInTheDocument();
  });
});

describe("ResendEmail", () => {
  it("sends, then waits 60 seconds before allowing another send", async () => {
    vi.useFakeTimers();
    const fetchMock = routeFetch({ "/api/auth/resend-verification": () => jsonResponse(202, {}) });
    render(<ResendEmail email="jane@example.com" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Resend confirmation email" }));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /resend in 60s/i })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Sent. Check your inbox and spam folder.");
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByRole("button", { name: "Resend confirmation email" })).toBeEnabled();
  });
});

describe("Password recovery", () => {
  beforeEach(() => sessionStorage.clear());

  it("sends the reset code and moves to the code screen", async () => {
    const fetchMock = routeFetch({ "/api/auth/forgot-password": () => jsonResponse(202, { status: "reset_code_sent" }) });
    render(<ForgotPasswordForm />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "jane" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));
    expect(await screen.findByText("Enter a valid email address, like name@example.com.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "Jane@Example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/forgot-password/verify?email=jane%40example.com"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ email: "jane@example.com" });
  });

  it("a correct code keeps the reset token in this tab and moves on", async () => {
    routeFetch({ "/api/auth/verify-reset-code": () => jsonResponse(200, { reset_token: "tok-1", expires_at: "2026-11-01T10:00:00Z" }) });
    render(<ResetCodeForm email="jane@example.com" />);
    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/forgot-password/new"));
    expect(sessionStorage.getItem("lw-reset-token")).toBe("tok-1");
  });

  it("a wrong code is explained and nothing is stored", async () => {
    routeFetch({ "/api/auth/verify-reset-code": () => jsonResponse(422, { error: "invalid_or_expired_code", detail: "x" }) });
    render(<ResetCodeForm email="jane@example.com" />);
    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    expect(await screen.findByText(/That code is wrong or has expired/)).toBeInTheDocument();
    expect(sessionStorage.getItem("lw-reset-token")).toBeNull();
  });

  it("sets the new password with the token and signs in", async () => {
    sessionStorage.setItem("lw-reset-token", "tok-1");
    const fetchMock = routeFetch({ "/api/auth/reset-password": () => jsonResponse(200, { me: ME }) });
    render(<ResetPasswordForm />);
    fireEvent.change(await screen.findByLabelText("New password"), { target: { value: "correct-horse-2" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "correct-horse-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ reset_token: "tok-1", password: "correct-horse-2" });
    expect(sessionStorage.getItem("lw-reset-token")).toBeNull();
  });

  it("an expired or missing reset offers a new code", async () => {
    render(<ResetPasswordForm />);
    expect(await screen.findByText("This reset has expired")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Send a new code" })).toHaveAttribute("href", "/forgot-password");
  });
});
