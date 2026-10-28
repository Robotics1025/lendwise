/**
 * Idempotency-Key handling for one command (a decision, an invite, a publication...).
 *
 * One key is minted per confirmed attempt and REUSED for every retry of that same payload
 * (network error, 5xx, timeout), so the backend records the command once. Changing the payload
 * mints a new key: reusing a key with a different payload is an idempotency conflict.
 */

export interface Attempt<P> {
  payload: P;
  fingerprint: string;
  idempotencyKey: string;
}

export function newIdempotencyKey(prefix = "console"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

export function fingerprint(payload: unknown): string {
  return JSON.stringify(payload, (_key, value: unknown) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    }
    return value;
  });
}

/** Reuse the previous attempt (and key) for an identical payload; otherwise start a new one. */
export function resolveAttempt<P>(previous: Attempt<P> | null, payload: P, generateKey: () => string = newIdempotencyKey): Attempt<P> {
  const print = fingerprint(payload);
  if (previous && previous.fingerprint === print) return previous;
  const key = generateKey();
  if (key.length < 8 || key.length > 128) throw new Error("Idempotency-Key must be 8-128 characters");
  return { payload, fingerprint: print, idempotencyKey: key };
}

/** Network failures and server errors leave the outcome unknown: keep the key for a safe retry. */
export function isTransient(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}
