// Test-only stand-in for the FastAPI backend's account endpoints (docs/api/mvp-contract.md,
// "Accounts and sign-in"). Server-rendered pages call /v1/me, so browser-side mocks are not enough.
import http from "node:http";

const PORT = Number(process.env.MOCK_BACKEND_PORT ?? 8799);
export const TOKENS = { ready: "e2e-borrower-session-token" };
// Every login/verify for a new borrower gets its own session, so parallel test projects never share
// onboarding state.
const known = new Set([TOKENS.ready]);
const onboarded = new Set([TOKENS.ready]);
let counter = 0;
function freshToken() {
  const token = `e2e-fresh-session-${Date.now()}-${++counter}`;
  known.add(token);
  return token;
}

const me = (token) => ({
  id: token === TOKENS.ready ? "acc-ready" : "acc-fresh",
  roles: ["borrower"],
  email: token === TOKENS.ready ? "sarah@example.com" : "jane@example.com",
  email_verified: true,
  display_name: token === TOKENS.ready ? "Sarah Namutebi" : null,
  mobile_money_number: token === TOKENS.ready ? "256772123456" : null,
  onboarding_completed: onboarded.has(token),
});
const session = (token) => ({ token, expires_at: new Date(Date.now() + 864e5).toISOString(), me: me(token) });

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

http
  .createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
    const route = `${req.method} ${req.url}`;

    if (route === "GET /v1/me") return known.has(token) ? send(res, 200, me(token)) : send(res, 401, { error: "authentication_required", detail: "Sign in." });
    if (route === "POST /v1/auth/signup") return send(res, 202, { status: "verification_sent" });
    if (route === "POST /v1/auth/resend-verification") return send(res, 202, {});
    if (route === "POST /v1/auth/login") {
      if (body.email === "unverified@example.com") return send(res, 403, { error: "email_not_verified", detail: "Confirm your email." });
      if (body.email === "jane@example.com" && body.password === "correct-horse-1") return send(res, 200, session(freshToken()));
      if (body.email === "sarah@example.com" && body.password === "correct-horse-1") return send(res, 200, session(TOKENS.ready));
      return send(res, 401, { error: "invalid_credentials", detail: "No match." });
    }
    if (route === "POST /v1/auth/verify-email") {
      return body.token === "valid-verify-token-123456" ? send(res, 200, session(freshToken())) : send(res, 422, { error: "invalid_or_expired_token", detail: "Expired." });
    }
    if (route === "POST /v1/auth/google") return send(res, 503, { error: "google_not_configured", detail: "Not set up." });
    if (route === "POST /v1/auth/logout") return send(res, 204);
    if (route === "POST /v1/me/onboarding") {
      if (!known.has(token)) return send(res, 401, { error: "authentication_required", detail: "Sign in." });
      onboarded.add(token);
      return send(res, 200, me(token));
    }
    if (req.method === "GET" && req.url?.startsWith("/v1/me/loan-applications")) return send(res, 200, { items: [], next_cursor: null });
    if (route === "GET /health") return send(res, 200, { status: "ok" });
    return send(res, 404, { error: "not_found", detail: route });
  })
  .listen(PORT, () => console.log(`mock backend on ${PORT}`));
