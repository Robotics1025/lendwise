"use client";

import type { Me } from "@lendwise/api-types";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { emailError, normaliseEmail } from "@/lib/auth/validation";

import { AuthField } from "./AuthField";
import { GoogleButton } from "./GoogleButton";
import { OrDivider } from "./OrDivider";
import { ResendEmail } from "./ResendEmail";

type Problem = { kind: "credentials" | "unverified" | "unavailable" };

export function SigninForm({ next }: { next: string }) {
  const router = useRouter();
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
        const { me } = (await response.json()) as { me: Me };
        router.replace(me.onboarding_completed ? next : "/onboarding");
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.status === 403 && body.error === "email_not_verified") setProblem({ kind: "unverified" });
      else if (response.status === 401) setProblem({ kind: "credentials" });
      else setProblem({ kind: "unavailable" });
    } catch {
      setProblem({ kind: "unavailable" });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <GoogleButton next={next} />
      <OrDivider />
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
          error={emailProblem}
        />
        <AuthField
          ref={passwordRef}
          label="Password"
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={passwordProblem}
        />
        {problem ? (
          <div role="alert" className="rounded-button bg-danger-wash px-4 py-3 text-sm text-danger">
            {problem.kind === "credentials"
              ? "That email and password don't match an account. Check them and try again."
              : problem.kind === "unverified"
                ? "Confirm your email first. Open the link we sent you, or get a new one below."
                : "We couldn't sign you in just now. Please try again in a moment."}
          </div>
        ) : null}
        <button type="submit" className="btn-primary w-full" disabled={pending}>
          {pending ? "Logging in…" : "Log in"}
        </button>
      </form>
      {problem?.kind === "unverified" ? <ResendEmail email={normaliseEmail(email)} /> : null}
    </div>
  );
}
