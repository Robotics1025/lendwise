import type { DecisionOutcome } from "./types";

export const REASON_MIN = 10;
export const REASON_MAX = 1000;

/** Returns a user-facing error message, or null when the reason is acceptable. */
export function validateReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length === 0) return "A reason is required. It is recorded with the decision.";
  if (trimmed.length < REASON_MIN)
    return `Reason must be at least ${REASON_MIN} characters (currently ${trimmed.length}).`;
  if (trimmed.length > REASON_MAX) return `Reason must be at most ${REASON_MAX} characters.`;
  return null;
}

/** One confirmed attempt to record a decision. The key is reused on retry. */
export interface DecisionAttempt {
  outcome: DecisionOutcome;
  reason: string;
  idempotencyKey: string;
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `decision-${crypto.randomUUID()}`;
  }
  // Fallback for very old browsers; still well within 8..128 chars.
  return `decision-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

/**
 * Reuse the previous attempt (and therefore its Idempotency-Key) when the officer
 * retries the exact same decision; otherwise start a fresh attempt with a new key.
 * Reusing a key with a different payload would be rejected by the backend as an
 * idempotency conflict, so a changed payload must always get a new key.
 */
export function resolveAttempt(
  previous: DecisionAttempt | null,
  outcome: DecisionOutcome,
  reason: string,
  generateKey: () => string = newIdempotencyKey,
): DecisionAttempt {
  const normalised = reason.trim();
  if (previous && previous.outcome === outcome && previous.reason === normalised) {
    return previous;
  }
  return { outcome, reason: normalised, idempotencyKey: generateKey() };
}
