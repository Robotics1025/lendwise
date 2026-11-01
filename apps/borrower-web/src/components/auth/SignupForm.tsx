"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { emailError, normaliseEmail } from "@/lib/auth/validation";
import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

import { OrDivider } from "./OrDivider";
import { SocialButtons } from "./SocialButtons";

/**
 * Sign-up step 1 from the design: the email address only. The backend emails a 6-digit code and
 * never says whether the address already has an account.
 */
export function SignupForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const problem = emailError(email);
    setError(problem);
    setFormError(null);
    if (problem) {
      event.currentTarget.querySelector<HTMLInputElement>("#signup-email")?.focus();
      return;
    }
    setPending(true);
    try {
      const address = normaliseEmail(email);
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address }),
      });
      if (response.ok) {
        toast.success("Verification code sent", `Check ${address} for your 6-digit code.`);
        router.push(`/signup/verify?email=${encodeURIComponent(address)}`);
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { detail?: unknown };
      const message =
        response.status === 422 && typeof body.detail === "string"
          ? body.detail
          : "We couldn't send the code just now. Please try again in a moment.";
      setFormError(message);
      toast.error("Couldn't send the code", message);
    } catch {
      setFormError("We couldn't send the code just now. Please try again in a moment.");
      toast.error("Couldn't send the code", "Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col">
      <form noValidate onSubmit={submit} className="flex flex-col">
        <p className="af-step-title">Email address</p>
        <p className="af-step-sub">We&apos;ll send a one-time code to your email.</p>
        <label htmlFor="signup-email" className="af-step-label mt-[38px]">
          Email
        </label>
        <input
          id="signup-email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          className="af-step-input mt-[10px]"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "signup-email-error" : undefined}
        />
        {error ? (
          <p id="signup-email-error" className="mt-1.5 text-sm text-danger">
            {error}
          </p>
        ) : null}
        {formError ? (
          <p role="alert" className="mt-5 rounded-[10px] bg-danger-wash px-4 py-3 text-sm text-danger">
            {formError}
          </p>
        ) : null}
        <button type="submit" className="af-step-button mt-[75px] gap-2" disabled={pending}>
          {pending ? <Spinner /> : null}
          {pending ? "Sending…" : "Send verification email"}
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
