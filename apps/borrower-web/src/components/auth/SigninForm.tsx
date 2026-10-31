"use client";

import type { Me } from "@lendwise/api-types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { emailError, normaliseEmail } from "@/lib/auth/validation";

import { AuthField } from "./AuthField";
import { OrDivider } from "./OrDivider";
import { ResendEmail } from "./ResendEmail";
import { SocialButtons } from "./SocialButtons";

type Problem = { kind: "credentials" | "unverified" | "unavailable" };

/** The design's sign-in form: email, password, remember me, then Apple and Google below. */
export function SigninForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [emailProblem, setEmailProblem] = useState<string | null>(null);
  const [passwordProblem, setPasswordProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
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
        body: JSON.stringify({ email: normaliseEmail(email), password, remember }),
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
    <div className="flex flex-col">
      <form noValidate onSubmit={submit} className="flex flex-col">
        <div className="flex flex-col gap-[15px]">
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
            error={emailProblem}
          />
          <AuthField
            ref={passwordRef}
            variant="figma"
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={passwordProblem}
          />
        </div>
        <div className="mt-[25px] flex items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-[5px] text-[14px] font-medium text-[var(--af-label)]">
            <input type="checkbox" className="af-check" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember me
          </label>
          <button
            type="button"
            className="af-link"
            aria-expanded={forgotOpen}
            aria-controls="forgot-password-note"
            onClick={() => setForgotOpen((open) => !open)}
          >
            Forgot password?
          </button>
        </div>
        <div id="forgot-password-note" aria-live="polite">
          {forgotOpen ? (
            <p className="mt-3 rounded-[10px] border border-[var(--af-input-line)] px-3 py-2 text-[13px] text-[var(--af-label)]">
              Password reset is coming soon. For now, sign in with Google if you used it, or{" "}
              <Link href="/signup" className="font-medium text-[var(--af-link)] underline underline-offset-2">
                create a new account
              </Link>
              .
            </p>
          ) : null}
        </div>
        {problem ? (
          <div role="alert" className="mt-5 rounded-[10px] bg-danger-wash px-4 py-3 text-sm text-danger">
            {problem.kind === "credentials"
              ? "That email and password don't match an account. Check them and try again."
              : problem.kind === "unverified"
                ? "Confirm your email first. Open the link we sent you, or get a new one below."
                : "We couldn't sign you in just now. Please try again in a moment."}
          </div>
        ) : null}
        <button type="submit" className="af-primary mt-8" disabled={pending}>
          {pending ? "Logging in…" : "Login"}
        </button>
      </form>
      {problem?.kind === "unverified" ? (
        <div className="mt-4">
          <ResendEmail email={normaliseEmail(email)} />
        </div>
      ) : null}
      <div className="mt-[33px]">
        <OrDivider />
      </div>
      <div className="mt-[22px]">
        <SocialButtons next={next} />
      </div>
    </div>
  );
}
