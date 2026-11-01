"use client";

import type { Me } from "@lendwise/api-types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { emailError, normaliseEmail } from "@/lib/auth/validation";
import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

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
        toast.success("Login successful", me.onboarding_completed ? "Welcome back." : "Let's finish setting up your account.");
        router.replace(me.onboarding_completed ? next : "/onboarding");
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.status === 403 && body.error === "email_not_verified") {
        setProblem({ kind: "unverified" });
        toast.info("Confirm your email first", "Use the code we sent you, or get a new one.");
      } else if (response.status === 401) {
        setProblem({ kind: "credentials" });
        toast.error("Login failed", "That email and password don't match an account.");
      } else {
        setProblem({ kind: "unavailable" });
        toast.error("Login failed", "We couldn't sign you in just now. Please try again.");
      }
    } catch {
      setProblem({ kind: "unavailable" });
      toast.error("Login failed", "Check your connection and try again.");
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
          <Link href="/forgot-password" className="af-link">
            Forgot password?
          </Link>
        </div>
        {problem ? (
          <div role="alert" className="mt-5 rounded-[10px] bg-danger-wash px-4 py-3 text-sm text-danger">
            {problem.kind === "credentials"
              ? "That email and password don't match an account. Check them and try again."
              : problem.kind === "unverified"
                ? "Confirm your email first. Use the code we sent you, or get a new one below."
                : "We couldn't sign you in just now. Please try again in a moment."}
          </div>
        ) : null}
        <button type="submit" className="af-primary mt-8 gap-2" disabled={pending}>
          {pending ? <Spinner /> : null}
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
