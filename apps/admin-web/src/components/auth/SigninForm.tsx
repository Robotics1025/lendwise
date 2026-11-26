"use client";

import { CircleAlert } from "lucide-react";
import { useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { navigateHard } from "@/lib/navigate";
import { emailError, normaliseEmail } from "@/lib/validation";

import { AuthField } from "./AuthField";

type Problem = "credentials" | "disabled" | "unverified" | "unavailable";

const MESSAGES: Record<Problem, string> = {
  credentials: "That email and password don't match a staff account. Check them and try again.",
  disabled: "This account has been deactivated. Ask a LendWise admin if you need access again.",
  unverified: "Finish setting up your account first: open the invite link we emailed you and choose a password.",
  unavailable: "We couldn't sign you in just now. Please try again in a moment.",
};

/** Email + password only: staff have no Google sign-in and no self sign-up. */
export function SigninForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailProblem, setEmailProblem] = useState<string | null>(null);
  const [passwordProblem, setPasswordProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    const eError = emailError(email);
    const pError = password ? null : "Enter your password.";
    setEmailProblem(eError);
    setPasswordProblem(pError);
    setProblem(null);
    if (eError) return emailRef.current?.focus();
    if (pError) return passwordRef.current?.focus();

    setPending(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normaliseEmail(email), password }),
      });
      if (response.ok) {
        navigateHard(next);
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.status === 401) setProblem("credentials");
      else if (response.status === 403 && body.error === "account_disabled") setProblem("disabled");
      else if (response.status === 403 && body.error === "email_not_verified") setProblem("unverified");
      else setProblem("unavailable");
    } catch {
      setProblem("unavailable");
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <AuthField ref={emailRef} label="Work email" type="email" name="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={emailProblem} />
      <AuthField ref={passwordRef} label="Password" type="password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={passwordProblem} />
      {problem ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{MESSAGES[problem]}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" size="lg" className="mt-3 h-12 w-full rounded-xl text-[0.9375rem] font-semibold" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
