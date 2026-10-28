"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { PASSWORD_MIN, confirmError, passwordError } from "@/lib/validation";

import { Icon } from "../Icon";
import { AuthField } from "./AuthField";

type Problem = { kind: "expired" | "unavailable" } | { kind: "rejected"; detail?: string };

/** Invite links: POST /v1/auth/set-password with the token from the email, then straight in. */
export function SetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passwordProblem, setPasswordProblem] = useState<string | null>(null);
  const [confirmProblem, setConfirmProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    const pError = passwordError(password);
    const cError = pError ? null : confirmError(password, confirmation);
    setPasswordProblem(pError);
    setConfirmProblem(cError);
    setProblem(null);
    if (pError) return passwordRef.current?.focus();
    if (cError) return confirmRef.current?.focus();

    setPending(true);
    try {
      const response = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (response.ok) {
        router.replace("/");
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { error?: string; detail?: unknown };
      if (response.status === 422 && body.error === "invalid_or_expired_token") setProblem({ kind: "expired" });
      else if (response.status === 422) setProblem({ kind: "rejected", detail: typeof body.detail === "string" ? body.detail : undefined });
      else setProblem({ kind: "unavailable" });
    } catch {
      setProblem({ kind: "unavailable" });
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <AuthField
        ref={passwordRef}
        label="New password"
        type="password"
        name="new-password"
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN} characters. A short phrase is easier to remember than symbols.`}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={passwordProblem}
      />
      <AuthField ref={confirmRef} label="Confirm password" type="password" name="confirm-password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} error={confirmProblem} />
      {problem ? (
        <div role="alert" className="flex gap-2 rounded-button bg-danger-wash px-4 py-3 text-sm text-text">
          <Icon name="circle-alert" size={18} className="mt-0.5 shrink-0 text-danger" />
          <span>
            {problem.kind === "expired"
              ? "This invite link has expired or was already used. Ask a LendWise admin to send you a new invite."
              : problem.kind === "rejected"
                ? `That password wasn't accepted.${problem.detail ? ` ${problem.detail}` : ""}`
                : "We couldn't save your password just now. Please try again in a moment."}
          </span>
        </div>
      ) : null}
      <button type="submit" className="btn-primary min-h-12 w-full" disabled={pending}>
        {pending ? "Saving…" : "Set password and sign in"}
      </button>
    </form>
  );
}
