"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { SIGNUP_NAME_KEY } from "@/lib/auth/signup-name";
import { confirmError, emailError, fullNameError, normaliseEmail, passwordError } from "@/lib/auth/validation";

import { AuthField } from "./AuthField";
import { OrDivider } from "./OrDivider";
import { SocialButtons } from "./SocialButtons";

type Errors = {
  name?: string | null;
  email?: string | null;
  password?: string | null;
  confirm?: string | null;
  terms?: string | null;
};

/**
 * The design's sign-up form. Copy never reveals whether an email already has an account (the
 * backend sends that person an email instead).
 */
export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const termsRef = useRef<HTMLInputElement>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    const next: Errors = {
      name: fullNameError(name),
      email: emailError(email),
      password: passwordError(password),
      confirm: confirmError(password, confirm),
      terms: terms ? null : "Agree to the Terms and Privacy Policy to continue.",
    };
    setErrors(next);
    setFormError(null);
    if (next.name) return nameRef.current?.focus();
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    if (next.confirm) return confirmRef.current?.focus();
    if (next.terms) return termsRef.current?.focus();

    setPending(true);
    try {
      const address = normaliseEmail(email);
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, password }),
      });
      if (response.ok) {
        try {
          localStorage.setItem(SIGNUP_NAME_KEY, name.trim());
        } catch {
          // Storage can be blocked; onboarding simply asks for the name again.
        }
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
    <div className="flex flex-col">
      <form noValidate onSubmit={submit} className="flex flex-col">
        <div className="flex flex-col gap-[15px]">
          <AuthField
            ref={nameRef}
            variant="figma"
            label="Full name"
            name="name"
            autoComplete="name"
            placeholder="Enter your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={errors.name}
          />
          <AuthField
            ref={emailRef}
            variant="figma"
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            placeholder="email@mail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
          />
          <AuthField
            ref={passwordRef}
            variant="figma"
            label="Password"
            type="password"
            name="new-password"
            autoComplete="new-password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
          />
          <AuthField
            ref={confirmRef}
            variant="figma"
            label="Confirm password"
            type="password"
            name="confirm-password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={errors.confirm}
          />
        </div>
        <label className="mt-[25px] flex cursor-pointer items-center gap-[5px] text-[14px] font-medium text-[var(--af-label)]">
          <input
            ref={termsRef}
            type="checkbox"
            className="af-check"
            checked={terms}
            onChange={(e) => setTerms(e.target.checked)}
            aria-invalid={errors.terms ? true : undefined}
            aria-describedby={errors.terms ? "terms-error" : undefined}
          />
          I agree to the Terms &amp; Privacy Policy
        </label>
        {errors.terms ? (
          <p id="terms-error" className="mt-1.5 text-sm text-danger">
            {errors.terms}
          </p>
        ) : null}
        {formError ? (
          <p role="alert" className="mt-5 rounded-[10px] bg-danger-wash px-4 py-3 text-sm text-danger">
            {formError}
          </p>
        ) : null}
        <button type="submit" className="af-primary mt-8" disabled={pending}>
          {pending ? "Creating your account…" : "Create Account"}
        </button>
      </form>
      <div className="mt-[22px]">
        <OrDivider />
      </div>
      <div className="mt-[17px]">
        <SocialButtons next="/onboarding" />
      </div>
    </div>
  );
}
