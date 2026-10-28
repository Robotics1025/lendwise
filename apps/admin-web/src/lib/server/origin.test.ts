// @vitest-environment node
import { describe, expect, it } from "vitest";

import { isSameOrigin } from "./backend";

function request(headers: Record<string, string>, url = "https://portal.example.test/api/x"): Request {
  return new Request(url, { method: "POST", headers });
}

describe("isSameOrigin behind Cloudflare", () => {
  it("accepts the custom domain the Worker is served on", () => {
    expect(isSameOrigin(request({ host: "portal.example.test", origin: "https://portal.example.test" }))).toBe(true);
  });

  it("accepts a workers.dev host", () => {
    const host = "lendwise.example.workers.dev";
    expect(isSameOrigin(request({ host, origin: `https://${host}` }))).toBe(true);
  });

  it("rejects another site", () => {
    expect(isSameOrigin(request({ host: "portal.example.test", origin: "https://evil.example" }))).toBe(false);
  });

  it("rejects a sibling subdomain", () => {
    expect(isSameOrigin(request({ host: "portal.example.test", origin: "https://www.example.test" }))).toBe(false);
  });

  it("uses the first X-Forwarded-Host value when a proxy chain sets several", () => {
    const headers = { host: "internal:8787", "x-forwarded-host": "portal.example.test, internal:8787", origin: "https://portal.example.test" };
    expect(isSameOrigin(request(headers))).toBe(true);
  });

  it("falls back to the request URL without a Host header", () => {
    expect(isSameOrigin(request({ origin: "https://portal.example.test" }))).toBe(true);
    expect(isSameOrigin(request({ origin: "https://evil.example" }))).toBe(false);
  });

  it("rejects a malformed Origin and allows requests without one", () => {
    expect(isSameOrigin(request({ host: "portal.example.test", origin: "null" }))).toBe(false);
    expect(isSameOrigin(request({ host: "portal.example.test" }))).toBe(true);
  });
});
