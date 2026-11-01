"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

import { RESET_TOKEN_KEY } from "./reset-token";

const RESEND_COOLDOWN_SECONDS = 60;

/** Recovery step 2 from the design: the 6-digit code. A match gives a short-lived reset token. */
export function ResetCodeForm({ email }: { email: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [resendStatus, setResendStatus] = useState<string | null>(null);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code from the email.");
      event.currentTarget.querySelector<HTMLInputElement>("#recovery-code")?.focus();
      return;
    }
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/auth/verify-reset-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      if (response.ok) {
        const { reset_token } = (await response.json()) as { reset_token: string };
        try {
          sessionStorage.setItem(RESET_TOKEN_KEY, reset_token);
        } catch {
          setError("Your browser blocked this step. Allow site storage, then try again.");
          return;
        }
        toast.success("Code verified", "Now choose a new password.");
        router.replace("/forgot-password/new");
        return;
      }
      const message =
        response.status === 422
          ? "That code is wrong or has expired. Check the email, or send a new code."
          : "We couldn't check the code just now. Please try again in a moment.";
      setError(message);
      toast.error("Verification failed", message);
    } catch {
      setError("We couldn't check the code just now. Please try again in a moment.");
      toast.error("Verification failed", "Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    setResendStatus(null);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error(String(response.status));
      setResendStatus("We sent a new code. Check your inbox and spam folder.");
      toast.success("New code sent", "Check your inbox and spam folder.");
      setSecondsLeft(RESEND_COOLDOWN_SECONDS);
      setCode("");
    } catch {
      setResendStatus("We couldn't send a new code just now. Please try again in a minute.");
      toast.error("Couldn't send a new code", "Please try again in a minute.");
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col">
      <p className="af-step-sub mt-0">
        Enter the six-digit code sent to <span className="font-semibold text-[var(--af-heading)]">{email}</span>.
      </p>
      <label htmlFor="recovery-code" className="af-step-label mt-[31px]">
        Verification code
      </label>
      <input
        id="recovery-code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="●  ●  ●  ●  ●  ●"
        className="af-step-input mt-[10px] tracking-[0.5em]"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "recovery-code-error" : undefined}
      />
      {error ? (
        <p id="recovery-code-error" role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="mt-[16px]">
        <button type="button" className="af-step-link font-semibold" onClick={resend} disabled={secondsLeft > 0}>
          {secondsLeft > 0 ? `Resend code in ${secondsLeft}s` : "Resend code"}
        </button>
        <p role="status" className="mt-1 min-h-5 text-[13px] text-[var(--af-step-muted)]">
          {resendStatus}
        </p>
      </div>
      <button type="submit" className="af-step-button mt-[6px] gap-2" disabled={pending}>
        {pending ? <Spinner /> : null}
        {pending ? "Checking…" : "Verify code"}
      </button>
    </form>
  );
}
