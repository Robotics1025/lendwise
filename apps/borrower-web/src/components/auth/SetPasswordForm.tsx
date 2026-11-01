"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { confirmError, passwordError } from "@/lib/auth/validation";
import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

/** Sign-up step 3 from the design: a password for the account the code signed in. */
export function SetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string | null; confirm?: string | null }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const next = { password: passwordError(password), confirm: confirmError(password, confirm) };
    setErrors(next);
    setFormError(null);
    const form = event.currentTarget;
    if (next.password) return form.querySelector<HTMLInputElement>("#signup-password")?.focus();
    if (next.confirm) return form.querySelector<HTMLInputElement>("#signup-confirm")?.focus();
    setPending(true);
    try {
      const response = await fetch("/api/me/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      // 409: a password is already set (this step was finished before); carry on to setup.
      if (response.ok || response.status === 409) {
        toast.success("Account created", "Next, tell us a little about yourself.");
        router.replace("/onboarding");
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { detail?: unknown };
      const message =
        response.status === 401
          ? "Your sign-up session has ended. Start again with your email."
          : response.status === 422 && typeof body.detail === "string"
            ? body.detail
            : "We couldn't save your password just now. Please try again in a moment.";
      setFormError(message);
      toast.error("Couldn't create your account", message);
    } catch {
      setFormError("We couldn't save your password just now. Please try again in a moment.");
      toast.error("Couldn't create your account", "Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col">
      <p className="af-step-title">Create password</p>
      <p className="af-step-sub">Your email is verified. Set a secure password.</p>
      <label htmlFor="signup-password" className="af-step-label mt-[31px]">
        Password
      </label>
      <input
        id="signup-password"
        type="password"
        name="new-password"
        autoComplete="new-password"
        placeholder="Enter a strong password"
        className="af-step-input mt-[10px]"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-invalid={errors.password ? true : undefined}
        aria-describedby="signup-password-hint"
      />
      <p id="signup-password-hint" className={`mt-1.5 text-[12px] ${errors.password ? "text-danger" : "text-[var(--af-step-muted)]"}`}>
        {errors.password ?? "At least 10 characters."}
      </p>
      <label htmlFor="signup-confirm" className="af-step-label mt-[10px]">
        Confirm password
      </label>
      <input
        id="signup-confirm"
        type="password"
        name="confirm-password"
        autoComplete="new-password"
        placeholder="Re-enter your password"
        className="af-step-input mt-[10px]"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        aria-invalid={errors.confirm ? true : undefined}
        aria-describedby={errors.confirm ? "signup-confirm-error" : undefined}
      />
      {errors.confirm ? (
        <p id="signup-confirm-error" className="mt-1.5 text-sm text-danger">
          {errors.confirm}
        </p>
      ) : null}
      {formError ? (
        <p role="alert" className="mt-5 rounded-[10px] bg-danger-wash px-4 py-3 text-sm text-danger">
          {formError}
        </p>
      ) : null}
      <button type="submit" className="af-step-button mt-[25px] gap-2" disabled={pending}>
        {pending ? <Spinner /> : null}
        {pending ? "Saving…" : "Create account"}
      </button>
    </form>
  );
}
