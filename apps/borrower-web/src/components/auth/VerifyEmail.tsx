"use client";

import type { Me } from "@lendwise/api-types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { emailError, normaliseEmail } from "@/lib/auth/validation";

import { ResendEmail } from "./ResendEmail";

/** Confirms the address from the emailed link, signs the borrower in, and continues to onboarding. */
export function VerifyEmail({ token }: { token: string | null }) {
  const router = useRouter();
  const [state, setState] = useState<"working" | "failed" | "unavailable">(token ? "working" : "failed");
  const [email, setEmail] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // tokens are single-use: never send twice (e.g. React strict mode)
    (async () => {
      try {
        const response = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        if (response.ok) {
          const { me } = (await response.json()) as { me: Me };
          router.replace(me.onboarding_completed ? "/" : "/onboarding");
          router.refresh();
          return;
        }
        setState(response.status === 422 ? "failed" : "unavailable");
      } catch {
        setState("unavailable");
      }
    })();
  }, [token, router]);

  if (state === "working") {
    return (
      <p role="status" className="text-lg text-text-muted">
        Confirming your email…
      </p>
    );
  }
  if (state === "unavailable") {
    return (
      <div role="alert" className="flex flex-col gap-4">
        <h1 className="text-3xl font-bold tracking-tight">We couldn&apos;t reach our service</h1>
        <p className="text-text-muted">Your link is still good. Please refresh this page in a minute.</p>
      </div>
    );
  }
  const valid = !emailError(email);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold tracking-tight">This link has expired or was already used</h1>
      <p className="text-text-muted">
        Enter your email and we&apos;ll send a fresh link. If you already confirmed, just{" "}
        <Link href="/signin" className="link">
          log in
        </Link>
        .
      </p>
      <label htmlFor="resend-email" className="text-sm font-semibold">
        Email
      </label>
      <input
        id="resend-email"
        type="email"
        autoComplete="email"
        className="auth-input"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      {valid ? <ResendEmail email={normaliseEmail(email)} /> : null}
    </div>
  );
}
