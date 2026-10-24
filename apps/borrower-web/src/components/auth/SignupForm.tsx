"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { confirmError, emailError, normaliseEmail, passwordError } from "@/lib/auth/validation";

import { AuthField } from "./AuthField";
import { GoogleButton } from "./GoogleButton";
import { LegalLine } from "./LegalLine";
import { OrDivider } from "./OrDivider";

type Errors = { email?: string | null; password?: string | null; confirm?: string | null };

/**
 * Mailtrap-style sign-up: Google first, then "Sign up with your email" expands into the form in
 * place. Copy never reveals whether an email already has an account (the backend sends that
 * person an email instead).
 */
export function SignupForm() {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (expanded) emailRef.current?.focus();
  }, [expanded]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    const next: Errors = {
      email: emailError(email),
      password: passwordError(password),
      confirm: confirmError(password, confirm),
    };
    setErrors(next);
    setFormError(null);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    if (next.confirm) return confirmRef.current?.focus();

    setPending(true);
    try {
      const address = normaliseEmail(email);
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, password }),
      });
      if (response.ok) {
        router.push(`/signup/check-email?email=${encodeURIComponent(address)}`);
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { detail?: unknown };
      setFormError(
        response.status === 422 && typeof body.detail === "string"
          ? body.detail
          : "We couldn't create your account just now. Please try again in a moment.",
      );
    } catch {
      setFormError("We couldn't create your account just now. Please try again in a moment.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <LegalLine action="creating" />
      <GoogleButton next="/onboarding" />
      <OrDivider />
      {expanded ? (
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <AuthField
            ref={emailRef}
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
          />
          <AuthField
            ref={passwordRef}
            label="Password"
            type="password"
            name="new-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint="At least 10 characters. A short phrase is easy to remember and hard to guess."
            error={errors.password}
          />
          <AuthField
            ref={confirmRef}
            label="Confirm password"
            type="password"
            name="confirm-password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={errors.confirm}
          />
          {formError ? (
            <p role="alert" className="rounded-button bg-danger-wash px-4 py-3 text-sm text-danger">
              {formError}
            </p>
          ) : null}
          <button type="submit" className="btn-primary w-full" disabled={pending}>
            {pending ? "Creating your account…" : "Create account"}
          </button>
        </form>
      ) : (
        <button type="button" className="btn-primary w-full" onClick={() => setExpanded(true)}>
          Sign up with your email
        </button>
      )}
      <p className="text-center text-sm text-text-muted">
        Use an email address you check regularly. We&apos;ll send a link to confirm it.
      </p>
    </div>
  );
}
