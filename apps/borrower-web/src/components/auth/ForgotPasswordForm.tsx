"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { emailError, normaliseEmail } from "@/lib/auth/validation";
import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

/** Recovery step 1 from the design. The answer never says whether the email has an account. */
export function ForgotPasswordForm() {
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
      event.currentTarget.querySelector<HTMLInputElement>("#recovery-email")?.focus();
      return;
    }
    setPending(true);
    try {
      const address = normaliseEmail(email);
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address }),
      });
      if (response.ok) {
        toast.success("Reset code sent", `If ${address} has an account, a 6-digit code is on its way.`);
        router.push(`/forgot-password/verify?email=${encodeURIComponent(address)}`);
        return;
      }
      setFormError("We couldn't send the code just now. Please try again in a moment.");
      toast.error("Couldn't send the code", "Please try again in a moment.");
    } catch {
      setFormError("We couldn't send the code just now. Please try again in a moment.");
      toast.error("Couldn't send the code", "Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col">
      <p className="af-step-sub mt-0">Enter your registered email address.</p>
      <label htmlFor="recovery-email" className="af-step-label mt-[31px]">
        Email address
      </label>
      <input
        id="recovery-email"
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        placeholder="email@example.com"
        className="af-step-input mt-[10px]"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "recovery-email-error" : undefined}
      />
      {error ? (
        <p id="recovery-email-error" className="mt-1.5 text-sm text-danger">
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
        {pending ? "Sending…" : "Send reset code"}
      </button>
    </form>
  );
}
