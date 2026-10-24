"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

export function DevSignInForm({ currentActorId }: { currentActorId: string | null }) {
  const router = useRouter();
  const [actorId, setActorId] = useState(currentActorId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const errorId = useId();

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/dev-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: actorId.trim() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { detail?: string } | null;
        setError(body?.detail ?? "Sign-in failed.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Could not reach the portal server.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    await fetch("/api/dev-session", { method: "DELETE" }).catch(() => undefined);
    setActorId("");
    setBusy(false);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div>
        <label htmlFor={inputId} className="block font-medium">Loan officer id</label>
        <input
          id={inputId}
          value={actorId}
          onChange={(e) => setActorId(e.target.value)}
          required
          autoComplete="off"
          maxLength={64}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="mt-1 w-full rounded-md border border-slate-400 bg-white p-2 font-mono text-slate-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100"
        />
        {error && (
          <p id={errorId} role="alert" className="mt-1 text-sm font-medium text-red-700 dark:text-red-400">{error}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy || !actorId.trim()}>
          Sign in as loan officer
        </button>
        {currentActorId && (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={signOut}>
            Sign out
          </button>
        )}
      </div>
    </form>
  );
}
