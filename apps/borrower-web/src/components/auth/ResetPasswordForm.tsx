"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { confirmError, passwordError } from "@/lib/auth/validation";
import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

import { RESET_TOKEN_KEY } from "./reset-token";

/** Recovery step 3 from the design. Success signs the borrower in with the new password. */
export function ResetPasswordForm() {
  const router = useRouter();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string | null; confirm?: string | null }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    try {
      setToken(sessionStorage.getItem(RESET_TOKEN_KEY));
    } catch {
      setToken(null);
    }
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !token) return;
    const next = { password: passwordError(password), confirm: confirmError(password, confirm) };
    setErrors(next);
    setFormError(null);
    const form = event.currentTarget;
    if (next.password) return form.querySelector<HTMLInputElement>("#recovery-password")?.focus();
    if (next.confirm) return form.querySelector<HTMLInputElement>("#recovery-confirm")?.focus();
    setPending(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reset_token: token, password }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: unknown; detail?: unknown };
      if (response.ok) {
        try {
          sessionStorage.removeItem(RESET_TOKEN_KEY);
        } catch {
          // Nothing to clean up.
        }
        toast.success("Password changed", "You're signed in. Other devices were signed out.");
        router.replace("/");
        router.refresh();
        return;
      }
      if (body.error === "invalid_or_expired_token") {
        setExpired(true);
        toast.error("This reset has expired", "Ask for a new code to try again.");
        return;
      }
      const message =
        response.status === 422 && typeof body.detail === "string"
          ? body.detail
          : "We couldn't change your password just now. Please try again in a moment.";
      setFormError(message);
      toast.error("Couldn't change your password", message);
    } catch {
      setFormError("We couldn't change your password just now. Please try again in a moment.");
      toast.error("Couldn't change your password", "Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  if (token === null || expired) {
    return (
      <div role="alert" className="flex flex-col gap-4">
        <p className="af-step-title">This reset has expired</p>
        <p className="af-step-sub mt-0">A reset lasts 15 minutes and works once. Ask for a new code to try again.</p>
        <Link href="/forgot-password" className="af-step-button">
          Send a new code
        </Link>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col">
      <p className="af-step-sub mt-0">Enter and confirm your new password.</p>
      <label htmlFor="recovery-password" className="af-step-label mt-[24px]">
        New password
      </label>
      <input
        id="recovery-password"
        type="password"
        name="new-password"
        autoComplete="new-password"
        placeholder="Enter new password"
        className="af-step-input mt-[10px]"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-invalid={errors.password ? true : undefined}
        aria-describedby="recovery-password-hint"
      />
      <p id="recovery-password-hint" className={`mt-1.5 text-[12px] ${errors.password ? "text-danger" : "text-[var(--af-step-muted)]"}`}>
        {errors.password ?? "At least 10 characters."}
      </p>
      <label htmlFor="recovery-confirm" className="af-step-label mt-[10px]">
        Confirm password
      </label>
      <input
        id="recovery-confirm"
        type="password"
        name="confirm-password"
        autoComplete="new-password"
        placeholder="Re-enter new password"
        className="af-step-input mt-[10px]"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        aria-invalid={errors.confirm ? true : undefined}
        aria-describedby={errors.confirm ? "recovery-confirm-error" : undefined}
      />
      {errors.confirm ? (
        <p id="recovery-confirm-error" className="mt-1.5 text-sm text-danger">
          {errors.confirm}
        </p>
      ) : null}
      {formError ? (
        <p role="alert" className="mt-5 rounded-[10px] bg-danger-wash px-4 py-3 text-sm text-danger">
          {formError}
        </p>
      ) : null}
      <button type="submit" className="af-step-button mt-[33px] gap-2" disabled={pending || token === undefined}>
        {pending ? <Spinner /> : null}
        {pending ? "Saving…" : "Reset password"}
      </button>
    </form>
  );
}
