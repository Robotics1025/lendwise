import { describe, expect, it } from "vitest";
import {
  createIdempotencyKeyStore,
  shouldKeepKeyAfterFailure,
  stableFingerprint,
} from "./idempotency";

function counter() {
  let n = 0;
  return () => `key-${String(++n).padStart(4, "0")}`;
}

const body = {
  product_id: "personal-loan",
  product_version: 1,
  amount: "500000",
  currency: "UGX",
  term: 6,
      term_unit: "month",
};

describe("createIdempotencyKeyStore", () => {
  it("reuses the same key for retries of the same payload", () => {
    const store = createIdempotencyKeyStore(counter());
    const first = store.keyFor(body);
    expect(store.keyFor({ ...body })).toBe(first);
    expect(store.keyFor(body)).toBe(first);
  });

  it("treats key order as irrelevant", () => {
    const store = createIdempotencyKeyStore(counter());
    const first = store.keyFor(body);
    const reordered = {
      term: 6,
      term_unit: "month",
      currency: "UGX",
      amount: "500000",
      product_version: 1,
      product_id: "personal-loan",
    };
    expect(store.keyFor(reordered)).toBe(first);
  });

  it("mints a new key when the payload changes", () => {
    const store = createIdempotencyKeyStore(counter());
    const first = store.keyFor(body);
    const second = store.keyFor({ ...body, amount: "600000" });
    expect(second).not.toBe(first);
  });

  it("mints a new key after reset (definitive outcome)", () => {
    const store = createIdempotencyKeyStore(counter());
    const first = store.keyFor(body);
    store.reset();
    expect(store.current()).toBeUndefined();
    expect(store.keyFor(body)).not.toBe(first);
  });

  it("uses crypto.randomUUID by default, within 8-128 chars", () => {
    const key = createIdempotencyKeyStore().keyFor(body);
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects generators that produce out-of-range keys", () => {
    expect(() => createIdempotencyKeyStore(() => "short").keyFor(body)).toThrow();
  });
});

describe("stableFingerprint", () => {
  it("is order-independent", () => {
    expect(stableFingerprint({ a: 1, b: 2 })).toBe(stableFingerprint({ b: 2, a: 1 }));
  });
});

describe("shouldKeepKeyAfterFailure", () => {
  it.each([
    [undefined, true],
    [500, true],
    [502, true],
    [504, true],
    [408, true],
    [409, true],
    [429, true],
    [400, false],
    [401, false],
    [403, false],
    [422, false],
  ])("status %s -> keep %s", (status, keep) => {
    expect(shouldKeepKeyAfterFailure(status)).toBe(keep);
  });

  it("drops the key on idempotency_conflict (same key, different payload)", () => {
    expect(shouldKeepKeyAfterFailure(409, "idempotency_conflict")).toBe(false);
    expect(shouldKeepKeyAfterFailure(409, "state_conflict")).toBe(true);
  });
});
