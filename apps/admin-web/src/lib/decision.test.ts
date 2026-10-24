import { describe, expect, it, vi } from "vitest";
import { newIdempotencyKey, resolveAttempt, validateReason } from "./decision";

describe("validateReason", () => {
  it("requires a non-empty reason", () => {
    expect(validateReason("")).toMatch(/required/i);
    expect(validateReason("     ")).toMatch(/required/i);
  });
  it("requires at least 10 characters after trimming", () => {
    expect(validateReason("  too short ")).toMatch(/at least 10/);
    expect(validateReason("123456789")).toMatch(/at least 10/);
    expect(validateReason("1234567890")).toBeNull();
  });
  it("rejects reasons over 1000 characters", () => {
    expect(validateReason("x".repeat(1001))).toMatch(/at most 1000/);
  });
});

describe("resolveAttempt / idempotency keys", () => {
  it("generates keys within the backend's 8..128 length bounds", () => {
    const key = newIdempotencyKey();
    expect(key.length).toBeGreaterThanOrEqual(8);
    expect(key.length).toBeLessThanOrEqual(128);
    expect(newIdempotencyKey()).not.toBe(key);
  });
  it("reuses the same key when retrying the identical decision", () => {
    const gen = vi.fn().mockReturnValueOnce("key-aaaaaaaa").mockReturnValueOnce("key-bbbbbbbb");
    const first = resolveAttempt(null, "approve", "Income verified ok", gen);
    const retry = resolveAttempt(first, "approve", "  Income verified ok ", gen);
    expect(retry.idempotencyKey).toBe("key-aaaaaaaa");
    expect(gen).toHaveBeenCalledTimes(1);
  });
  it("issues a new key when the outcome or reason changes", () => {
    let n = 0;
    const gen = () => `key-${++n}-xxxxxxxx`;
    const first = resolveAttempt(null, "approve", "Income verified ok", gen);
    expect(resolveAttempt(first, "reject", "Income verified ok", gen).idempotencyKey).not.toBe(first.idempotencyKey);
    expect(resolveAttempt(first, "approve", "Different reason here", gen).idempotencyKey).not.toBe(first.idempotencyKey);
  });
});
