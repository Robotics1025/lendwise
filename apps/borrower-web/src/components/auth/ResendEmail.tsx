"use client";

import { useEffect, useState } from "react";

const COOLDOWN_SECONDS = 60;

/** Resends the confirmation email; the backend also rate-limits (3 per hour). */
export function ResendEmail({ email }: { email: string }) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  async function resend() {
    setPending(true);
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (response.ok) {
        setStatus("Sent. Check your inbox and spam folder.");
        setSecondsLeft(COOLDOWN_SECONDS);
      } else {
        setStatus("We couldn't send it just now. Please try again in a minute.");
      }
    } catch {
      setStatus("We couldn't send it just now. Please try again in a minute.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button type="button" className="btn-secondary" onClick={resend} disabled={pending || secondsLeft > 0}>
        {secondsLeft > 0 ? `Resend in ${secondsLeft}s` : pending ? "Sending…" : "Resend confirmation email"}
      </button>
      <p role="status" className="min-h-5 text-sm text-text-muted">
        {status}
      </p>
    </div>
  );
}
