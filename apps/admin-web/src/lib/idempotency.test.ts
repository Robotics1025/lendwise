import { describe, expect, it, vi } from "vitest";

import { fingerprint, isTransient, newIdempotencyKey, resolveAttempt } from "./idempotency";

describe("idempotency keys", () => {
  it("are 8-128 characters and unique", () => {
    const a = newIdempotencyKey();
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(a.length).toBeLessThanOrEqual(128);
    expect(newIdempotencyKey()).not.toBe(a);
  });
  it("reuse the key for an identical payload, whatever the key order", () => {
    const gen = vi.fn().mockReturnValueOnce("key-aaaaaaaa").mockReturnValueOnce("key-bbbbbbbb");
    const first = resolveAttempt(null, { outcome: "approve", reason_codes: ["A01"], note: "" }, gen);
    const retry = resolveAttempt(first, { note: "", reason_codes: ["A01"], outcome: "approve" }, gen);
    expect(retry.idempotencyKey).toBe("key-aaaaaaaa");
    expect(gen).toHaveBeenCalledTimes(1);
  });
  it("mint a new key when the payload changes", () => {
    let n = 0;
    const gen = () => `key-${++n}-xxxxxxxx`;
    const first = resolveAttempt(null, { outcome: "approve" }, gen);
    expect(resolveAttempt(first, { outcome: "reject" }, gen).idempotencyKey).not.toBe(first.idempotencyKey);
  });
  it("refuse a generator that breaks the 8-128 rule", () => {
    expect(() => resolveAttempt(null, {}, () => "short")).toThrow();
  });
  it("fingerprints sort object keys", () => {
    expect(fingerprint({ b: 1, a: 2 })).toBe(fingerprint({ a: 2, b: 1 }));
  });
  it("treats network and server errors as transient", () => {
    expect([0, 408, 429, 500, 502, 504].every(isTransient)).toBe(true);
    expect([400, 401, 403, 404, 409, 422].some(isTransient)).toBe(false);
  });
});
