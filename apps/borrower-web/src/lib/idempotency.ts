/**
 * Idempotency-Key management for a single form.
 *
 * One key is minted per submission attempt and REUSED for every retry of that same
 * submission (double-click, network error, 5xx, timeout), so the backend can de-duplicate
 * and the borrower never ends up with two applications. A new key is minted only when the
 * payload changes or after the previous submission reached a definitive outcome.
 */

export type KeyGenerator = () => string;

export interface IdempotencyKeyStore {
  /** Key for this payload: the pending key if the payload is unchanged, otherwise a new one. */
  keyFor(payload: unknown): string;
  /** The submission reached a definitive outcome; the next attempt gets a fresh key. */
  reset(): void;
  /** Currently held key, if any (for diagnostics/tests). */
  current(): string | undefined;
}

export function stableFingerprint(payload: unknown): string {
  return JSON.stringify(payload, (_key, value: unknown) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
          a < b ? -1 : a > b ? 1 : 0,
        ),
      );
    }
    return value;
  });
}

export const defaultKeyGenerator: KeyGenerator = () => crypto.randomUUID();

export function createIdempotencyKeyStore(
  generate: KeyGenerator = defaultKeyGenerator,
): IdempotencyKeyStore {
  let held: { key: string; fingerprint: string } | undefined;
  return {
    keyFor(payload) {
      const fingerprint = stableFingerprint(payload);
      if (held && held.fingerprint === fingerprint) return held.key;
      const key = generate();
      if (key.length < 8 || key.length > 128) {
        throw new Error("Idempotency-Key must be 8-128 characters");
      }
      held = { key, fingerprint };
      return key;
    },
    reset() {
      held = undefined;
    },
    current() {
      return held?.key;
    },
  };
}

/**
 * Whether a failed response should keep the key for a retry of the same submission.
 * Network failures (status undefined), timeouts, rate limits, conflicts (e.g. a request
 * still in progress, except `idempotency_conflict`) and server errors are retryable with the SAME key. Other 4xx
 * responses are definitive, so the next attempt starts fresh.
 */
export function shouldKeepKeyAfterFailure(status: number | undefined, code?: string): boolean {
  if (status === undefined) return true;
  if (status >= 500) return true;
  // The backend saw this key with a different payload: reusing it can never succeed.
  if (code === "idempotency_conflict") return false;
  return status === 408 || status === 409 || status === 429;
}
