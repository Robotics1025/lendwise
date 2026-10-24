"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

export function DevSignInForm({ initialId }: { initialId?: string }) {
  const router = useRouter();
  const inputId = useId();
  const [borrowerId, setBorrowerId] = useState(initialId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const value = borrowerId.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(value)) {
      setError("Use 1–64 letters, digits, dots, dashes or underscores, starting with a letter or digit.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/dev-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ borrower_id: value }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { detail?: string } | null;
        setError(body?.detail ?? "Could not start a dev session.");
        setPending(false);
        return;
      }
      router.push("/apply");
      router.refresh();
    } catch {
      setError("Could not reach this app's server.");
      setPending(false);
    }
  }

  const errorId = `${inputId}-error`;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div>
        <label htmlFor={inputId} className="label">
          Borrower id (dev)
        </label>
        <p id={`${inputId}-hint`} className="hint">
          Any id you like, e.g. <code>borrower-123</code>. It is not verified.
        </p>
        <input
          id={inputId}
          name="borrower_id"
          className="input"
          autoComplete="off"
          spellCheck={false}
          value={borrowerId}
          onChange={(e) => setBorrowerId(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${inputId}-hint${error ? ` ${errorId}` : ""}`}
        />
      </div>
      <div aria-live="assertive" id={errorId}>
        {error ? <p className="field-error">{error}</p> : null}
      </div>
      <button type="submit" className="btn-primary" disabled={pending} aria-disabled={pending}>
        {pending ? "Signing in…" : "Sign in (dev only)"}
      </button>
    </form>
  );
}
