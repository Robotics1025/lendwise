"use client";

import { useEffect, useRef, useState } from "react";

import { toast } from "@/lib/alerts";
import { setFlash, takeFlash } from "@/lib/flash";

import { navigateHard } from "@/lib/navigate";
import { emailError, normaliseEmail } from "@/lib/validation";

import { AuthAlert, AuthButton, AuthField } from "./AuthField";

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
  const [done, setDone] = useState(false);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (takeFlash() === "signed-out") void toast("You have logged out safely");
  }, []);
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
        setDone(true);
        setFlash("signed-in");
        window.setTimeout(() => navigateHard(next), 650);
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
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <AuthField ref={emailRef} label="Work email" type="email" name="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={emailProblem} />
      <AuthField
        ref={passwordRef}
        label="Password"
        type={show ? "text" : "password"}
        name="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={passwordProblem}
      />
      <label className="-mt-1 flex w-fit cursor-pointer items-center gap-2 text-xs text-ink-2">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-4 accent-brand" />
        Show password
      </label>
      {problem ? <AuthAlert>{MESSAGES[problem]}</AuthAlert> : null}
      <AuthButton pending={pending || done} done={done}>
        {done ? "Signed in" : pending ? "Signing in…" : "Sign in"}
      </AuthButton>
    </form>
  );
}
