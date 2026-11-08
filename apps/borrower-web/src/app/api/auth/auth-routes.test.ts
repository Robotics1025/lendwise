import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonResponse, routeFetch } from "@/test/http";

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
  }),
}));

const { POST: phone } = await import("./phone/route");
const { POST: logout } = await import("./logout/route");

const ME = {
  id: "acc-1",
  roles: ["borrower"],
  email: "jane@example.com",
  email_verified: true,
  display_name: null,
  mobile_money_number: null,
  onboarding_completed: false,
};
const SESSION = { token: "raw-secret-token", expires_at: "2026-11-23T00:00:00Z", me: ME };

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/x", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", Host: "localhost:3000", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => cookieJar.clear());
afterEach(() => vi.unstubAllGlobals());

describe("auth proxy routes", () => {
  it("phone sign-in sets an httpOnly session cookie and never returns the raw token", async () => {
    const fetchMock = routeFetch({ "http://localhost:8000/v1/auth/phone": () => jsonResponse(200, SESSION) });
    const res = await phone(post({ id_token: "firebase-token", pin: "4071" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ me: ME });
    expect(JSON.stringify(body)).not.toContain("raw-secret-token");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("lw_session=raw-secret-token");
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ id_token: "firebase-token", pin: "4071" });
  });

  it("rejects a cross-site phone sign-in", async () => {
    const res = await phone(post({ id_token: "firebase-token" }, { Origin: "https://evil.example" }));
    expect(res.status).toBe(403);
  });

  it("logout needs the same origin", async () => {
    const res = await logout(post({}, { Origin: "https://evil.example" }));
    expect(res.status).toBe(403);
  });
});
