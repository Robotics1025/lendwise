import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonResponse, routeFetch } from "@/test/http";

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
  }),
}));

const { POST: login } = await import("./login/route");
const { POST: signup } = await import("./signup/route");
const { POST: verify } = await import("./verify-email/route");
const { POST: google } = await import("./google/route");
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
  it("login sets an httpOnly session cookie and never returns the raw token", async () => {
    const fetchMock = routeFetch({ "http://localhost:8000/v1/auth/login": () => jsonResponse(200, SESSION) });
    const res = await login(post({ email: " Jane@Example.com ", password: "correct-horse" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ me: ME });
    expect(JSON.stringify(body)).not.toContain("raw-secret-token");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("lw_session=raw-secret-token");
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    // Email is normalised before it reaches the backend.
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      email: "jane@example.com",
      password: "correct-horse",
    });
  });

  it("login keeps 'remember' from the backend; unticked makes a browser-session cookie", async () => {
    const fetchMock = routeFetch({ "http://localhost:8000/v1/auth/login": () => jsonResponse(200, SESSION) });
    const remembered = await login(post({ email: "jane@example.com", password: "correct-horse", remember: true }));
    expect((remembered.headers.get("set-cookie") ?? "").toLowerCase()).toContain("expires=");
    const forgotten = await login(post({ email: "jane@example.com", password: "correct-horse", remember: false }));
    const cookie = (forgotten.headers.get("set-cookie") ?? "").toLowerCase();
    expect(cookie).toContain("lw_session=raw-secret-token");
    expect(cookie).not.toContain("expires=");
    expect(cookie).not.toContain("max-age=");
    for (const call of fetchMock.mock.calls) {
      expect(JSON.parse(String(call[1]?.body))).toEqual({ email: "jane@example.com", password: "correct-horse" });
    }
  });

  it("login passes backend errors through without setting a cookie", async () => {
    routeFetch({
      "http://localhost:8000/v1/auth/login": () =>
        jsonResponse(403, { error: "email_not_verified", detail: "Confirm your email first." }),
    });
    const res = await login(post({ email: "jane@example.com", password: "correct-horse" }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("email_not_verified");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("rejects cross-site posts", async () => {
    const res = await login(post({ email: "a@b.co", password: "x" }, { Origin: "https://evil.example" }));
    expect(res.status).toBe(403);
  });

  it("signup forwards and returns 202 without a cookie", async () => {
    routeFetch({ "http://localhost:8000/v1/auth/signup": () => jsonResponse(202, { status: "verification_sent" }) });
    const res = await signup(post({ email: "jane@example.com", password: "correct-horse" }));
    expect(res.status).toBe(202);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("verify-email signs the borrower in", async () => {
    routeFetch({ "http://localhost:8000/v1/auth/verify-email": () => jsonResponse(200, SESSION) });
    const res = await verify(post({ token: "abc" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("lw_session=raw-secret-token");
  });

  it("google sign-in sets the cookie; 503 when not configured passes through", async () => {
    routeFetch({ "http://localhost:8000/v1/auth/google": () => jsonResponse(200, SESSION) });
    expect((await google(post({ id_token: "firebase-id-token" }))).headers.get("set-cookie")).toContain("lw_session=");
    routeFetch({
      "http://localhost:8000/v1/auth/google": () =>
        jsonResponse(503, { error: "google_not_configured", detail: "Not set up." }),
    });
    expect((await google(post({ id_token: "t" }))).status).toBe(503);
  });

  it("logout revokes with the bearer token and clears the cookie", async () => {
    cookieJar.set("lw_session", "raw-secret-token");
    const fetchMock = routeFetch({ "http://localhost:8000/v1/auth/logout": () => new Response(null, { status: 204 }) });
    const res = await logout(post({}));
    expect(res.status).toBe(200);
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer raw-secret-token");
    expect(res.headers.get("set-cookie")).toMatch(/lw_session=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });

  it("returns 502 when the backend is unreachable", async () => {
    routeFetch({
      "http://localhost:8000/v1/auth/login": () => {
        throw new TypeError("fetch failed");
      },
    });
    const res = await login(post({ email: "jane@example.com", password: "correct-horse" }));
    expect(res.status).toBe(502);
  });
});
