import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonResponse, routeFetch } from "@/test/http";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh: vi.fn() }) }));

const { SignupForm } = await import("./SignupForm");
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

describe("SignupForm (Figma design)", () => {
  function fillAll(overrides: Partial<Record<"name" | "email" | "password" | "confirm", string>> = {}) {
    const v = { name: "Jane Achieng", email: "Jane@Example.com", password: "correct-horse-1", confirm: "correct-horse-1", ...overrides };
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: v.name } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: v.email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: v.password } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: v.confirm } });
  }

  beforeEach(() => localStorage.clear());

  it("shows every field, the terms box, and Apple and Google", () => {
    render(<SignupForm />);
    for (const label of ["Full name", "Email", "Password", "Confirm password"]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole("checkbox", { name: /terms & privacy policy/i })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Continue with Apple" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue with google/i })).toBeInTheDocument();
  });

  it("explains every problem next to its field and focuses the first", async () => {
    render(<SignupForm />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "jane" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(await screen.findByText("Enter your full name.")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid email address, like name@example.com.")).toBeInTheDocument();
    expect(screen.getByText("Use at least 10 characters.")).toBeInTheDocument();
    expect(screen.getByText("Type your password again.")).toBeInTheDocument();
    expect(screen.getByText("Agree to the Terms and Privacy Policy to continue.")).toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toHaveFocus();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
  });

  it("needs the terms box ticked before sending anything", async () => {
    const fetchMock = routeFetch({ "/api/auth/signup": () => jsonResponse(202, {}) });
    render(<SignupForm />);
    fillAll();
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(await screen.findByText("Agree to the Terms and Privacy Policy to continue.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /terms/i })).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates the account, keeps the name for onboarding, and moves to the check-your-email screen", async () => {
    const fetchMock = routeFetch({ "/api/auth/signup": () => jsonResponse(202, { status: "verification_sent" }) });
    render(<SignupForm />);
    fillAll({ name: "  Jane Achieng " });
    fireEvent.click(screen.getByRole("checkbox", { name: /terms/i }));
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/signup/check-email?email=jane%40example.com"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      email: "jane@example.com",
      password: "correct-horse-1",
    });
    expect(localStorage.getItem("lw-signup-name")).toBe("Jane Achieng");
  });

  it("keeps the form and offers a retry when the service is down", async () => {
    routeFetch({ "/api/auth/signup": () => jsonResponse(502, { error: "backend_unavailable", detail: "x" }) });
    render(<SignupForm />);
    fillAll();
    fireEvent.click(screen.getByRole("checkbox", { name: /terms/i }));
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't create your account just now");
    expect(push).not.toHaveBeenCalled();
    expect(localStorage.getItem("lw-signup-name")).toBeNull();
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

  it("explains that password reset is coming", () => {
    render(<SigninForm next="/" />);
    const forgot = screen.getByRole("button", { name: "Forgot password?" });
    fireEvent.click(forgot);
    expect(forgot).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Password reset is coming soon/)).toBeInTheDocument();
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
