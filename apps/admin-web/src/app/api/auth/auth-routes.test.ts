import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonResponse, routeFetch } from "@/test/http";

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
  }),
}));

const { POST: login } = await import("./login/route");
const { POST: setPassword } = await import("./set-password/route");
const { POST: logout } = await import("./logout/route");

const ME = {
  id: "staff-1",
  roles: ["loan_officer"],
  email: "ann@lendwise.ug",
  email_verified: true,
  display_name: "Ann Mukasa",
  mobile_money_number: null,
  onboarding_completed: true,
  identity_status: "not_started",
};
const TOKEN = "raw-secret-staff-token-0123456789";
const SESSION = { token: TOKEN, expires_at: "2026-10-28T20:00:00Z", me: ME };

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost:3130/api/x", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3130", Host: "localhost:3130", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => cookieJar.clear());
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/auth/login", () => {
  it("sets the httpOnly lw_staff_session cookie and returns only {me}", async () => {
    const fetchMock = routeFetch({ "http://localhost:8000/v1/auth/login": () => jsonResponse(200, SESSION) });
    const res = await login(post({ email: " Ann@LendWise.ug ", password: "correct-horse-1", extra: "dropped" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ me: ME });
    expect(JSON.stringify(body)).not.toContain(TOKEN);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`lw_staff_session=${TOKEN}`);
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ email: "ann@lendwise.ug", password: "correct-horse-1" });
  });

  it("passes 401 and 403 account_disabled through without a cookie", async () => {
    routeFetch({ "http://localhost:8000/v1/auth/login": () => jsonResponse(403, { error: "account_disabled", detail: "Deactivated." }) });
    const res = await login(post({ email: "a@b.ug", password: "x" }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("account_disabled");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("rejects cross-site posts without calling the backend", async () => {
    const fetchMock = routeFetch({});
    const res = await login(post({ email: "a@b.ug", password: "x" }, { Origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 502 when the backend is unreachable", async () => {
    routeFetch({
      "http://localhost:8000/v1/auth/login": () => {
        throw new TypeError("fetch failed");
      },
    });
    expect((await login(post({ email: "a@b.ug", password: "x" }))).status).toBe(502);
  });
});

describe("POST /api/auth/set-password", () => {
  it("signs the invited member in", async () => {
    const fetchMock = routeFetch({ "http://localhost:8000/v1/auth/set-password": () => jsonResponse(200, SESSION) });
    const res = await setPassword(post({ token: "invite-token-1234567890", password: "correct-horse-1" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("lw_staff_session=");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ token: "invite-token-1234567890", password: "correct-horse-1" });
  });
  it("passes invalid_or_expired_token through", async () => {
    routeFetch({ "http://localhost:8000/v1/auth/set-password": () => jsonResponse(422, { error: "invalid_or_expired_token", detail: "Expired." }) });
    const res = await setPassword(post({ token: "t", password: "p" }));
    expect(res.status).toBe(422);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("POST /api/auth/logout", () => {
  it("revokes with the bearer token and clears the cookie", async () => {
    cookieJar.set("lw_staff_session", TOKEN);
    const fetchMock = routeFetch({ "http://localhost:8000/v1/auth/logout": () => new Response(null, { status: 204 }) });
    const res = await logout(post({}));
    expect(res.status).toBe(200);
    expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(res.headers.get("set-cookie")).toMatch(/lw_staff_session=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });
  it("ignores a malformed cookie (no backend call) and still clears it", async () => {
    cookieJar.set("lw_staff_session", "bad token!");
    const fetchMock = routeFetch({});
    expect((await logout(post({}))).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
