import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ token: "staff-session-token-0123456789" as string | null }));
vi.mock("@/lib/server/session", () => ({ getSessionToken: async () => auth.token }));

import { GET as listApplications } from "./applications/route";
import { POST as decide } from "./applications/[id]/decision/route";
import { POST as assign } from "./applications/[id]/assignment/route";
import { GET as getApplication } from "./applications/[id]/route";
import { GET as listReviews } from "./identity-reviews/route";
import { POST as decideIdentity } from "./identity-reviews/[id]/decision/route";
import { GET as document } from "./identity-reviews/[id]/documents/[kind]/route";
import { POST as publish } from "./loan-products/[id]/versions/[version]/publication/route";
import { PATCH as revise } from "./loan-products/[id]/drafts/[version]/route";
import { GET as listStaff, POST as invite } from "./staff/route";
import { GET as borrowerLimit } from "./borrowers/[id]/borrowing-limit/route";
import { POST as adjustLimit } from "./borrowers/[id]/borrowing-limit/adjustments/route";
import { GET as listPolicies, POST as draftPolicy } from "./limit-policies/route";
import { PATCH as revisePolicy } from "./limit-policies/[version]/route";
import { POST as publishPolicy } from "./limit-policies/[version]/publication/route";
import { PATCH as updateStaff } from "./staff/[id]/route";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  auth.token = "staff-session-token-0123456789";
  fetchMock = vi.fn(async () => json(200, { items: [], next_cursor: null }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const calledUrl = () => String(fetchMock.mock.calls[0][0]);
const calledInit = () => fetchMock.mock.calls[0][1] as RequestInit;
const calledHeaders = () => calledInit().headers as Record<string, string>;
const same = { host: "localhost", origin: "http://localhost" };
const params = <T,>(p: T) => ({ params: Promise.resolve(p) });
const write = (method: string, headers: Record<string, string>, body: unknown) =>
  new Request("http://localhost/api/x", { method, headers: { ...same, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("application proxies", () => {
  it("forward only status, assignee, cursor and limit with the bearer token", async () => {
    const res = await listApplications(new Request("http://localhost/api/applications?status=submitted,in_review&assignee=me&limit=25&evil=1&cursor=abc"));
    expect(res.status).toBe(200);
    expect(calledUrl()).toBe("http://localhost:8000/v1/loan-applications?status=submitted%2Cin_review&assignee=me&cursor=abc&limit=25");
    expect(calledHeaders().Authorization).toBe("Bearer staff-session-token-0123456789");
    expect(calledHeaders()["X-Dev-Actor-Id"]).toBeUndefined();
  });

  it("require a session", async () => {
    auth.token = null;
    expect((await listApplications(new Request("http://localhost/api/applications"))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reject malformed ids without calling the backend", async () => {
    expect((await getApplication(new Request("http://localhost/x"), params({ id: "../admin" }))).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("decision: requires an Idempotency-Key, forwards it and only the contract fields", async () => {
    expect((await decide(write("POST", {}, { outcome: "approve" }), params({ id: "app-1" }))).status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
    await decide(
      write("POST", { "idempotency-key": "decision-key-123" }, { outcome: "approve", reason_codes: ["A01"], note: "ok", actor_id: "spoof" }),
      params({ id: "app-1" }),
    );
    expect(calledUrl()).toBe("http://localhost:8000/v1/loan-applications/app-1/decision");
    expect(calledHeaders()["Idempotency-Key"]).toBe("decision-key-123");
    expect(JSON.parse(String(calledInit().body))).toEqual({ outcome: "approve", reason_codes: ["A01"], note: "ok" });
  });

  it("decision: rejects cross-site posts and non-JSON bodies", async () => {
    const cross = new Request("http://localhost/x", { method: "POST", headers: { host: "localhost", origin: "https://evil.example", "idempotency-key": "decision-key-123" }, body: "{}" });
    expect((await decide(cross, params({ id: "app-1" }))).status).toBe(403);
    expect((await decide(write("POST", { "idempotency-key": "decision-key-123" }, "nope"), params({ id: "app-1" }))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes a backend 409 identity_not_verified through unchanged", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { error: "identity_not_verified", detail: "Borrower identity is not verified." }));
    const res = await decide(write("POST", { "idempotency-key": "decision-key-123" }, { outcome: "approve", reason_codes: ["A01"], note: "" }), params({ id: "app-1" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "identity_not_verified", detail: "Borrower identity is not verified." });
  });

  it("assignment forwards {assignee_id}", async () => {
    await assign(write("POST", { "idempotency-key": "assign-key-123" }, { assignee_id: "me-1" }), params({ id: "app-1" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/loan-applications/app-1/assignment");
    expect(JSON.parse(String(calledInit().body))).toEqual({ assignee_id: "me-1" });
  });

  it("maps an unreachable backend to 502", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const res = await listApplications(new Request("http://localhost/api/applications"));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "backend_unavailable" });
  });
});

describe("identity review proxies", () => {
  it("list forwards status, cursor and limit", async () => {
    await listReviews(new Request("http://localhost/api/identity-reviews?status=pending&limit=25&assignee=x"));
    expect(calledUrl()).toBe("http://localhost:8000/v1/identity-reviews?status=pending&limit=25");
  });

  it("decision forwards {outcome, reason_code, note} with the key", async () => {
    await decideIdentity(write("POST", { "idempotency-key": "id-decision-123" }, { outcome: "reject", reason_code: "NAME_MISMATCH", note: "n", x: 1 }), params({ id: "acc-1" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/identity-reviews/acc-1/decision");
    expect(JSON.parse(String(calledInit().body))).toEqual({ outcome: "reject", reason_code: "NAME_MISMATCH", note: "n" });
  });

  it("streams the JPEG with Cache-Control: no-store and nosniff", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    fetchMock.mockResolvedValueOnce(new Response(bytes, { status: 200, headers: { "content-type": "image/jpeg" } }));
    const res = await document(new Request("http://localhost/x"), params({ id: "acc-1", kind: "id_front" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/identity-reviews/acc-1/documents/id_front");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual(Array.from(bytes));
  });

  it("refuses unknown document kinds and non-JPEG answers", async () => {
    expect((await document(new Request("http://localhost/x"), params({ id: "acc-1", kind: "passport" }))).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }));
    expect((await document(new Request("http://localhost/x"), params({ id: "acc-1", kind: "selfie" }))).status).toBe(502);
  });

  it("passes a 403 for auditors through as JSON", async () => {
    fetchMock.mockResolvedValueOnce(json(403, { error: "forbidden", detail: "Auditors cannot view documents." }));
    const res = await document(new Request("http://localhost/x"), params({ id: "acc-1", kind: "selfie" }));
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toContain("application/json");
  });
});

describe("product proxies", () => {
  it("revise draft uses PATCH and keeps only terms fields", async () => {
    const terms = { currency: "UGX", min_amount: "100000", max_amount: "5000000", term_unit: "day", allowed_terms: [7, 14, 30], repayment_style: "single", monthly_interest_rate: "2.5", interest_basis: "reducing", fees: [] };
    await revise(write("PATCH", { "idempotency-key": "revise-key-123" }, { ...terms, drafted_by: "spoof" }), params({ id: "salary-advance", version: "3" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/loan-products/salary-advance/drafts/3");
    expect(calledInit().method).toBe("PATCH");
    expect(JSON.parse(String(calledInit().body))).toEqual(terms);
  });
  it("publication forwards {approval_reference}; bad versions are 404", async () => {
    expect((await publish(write("POST", { "idempotency-key": "publish-key-1" }, {}), params({ id: "p", version: "0" }))).status).toBe(404);
    await publish(write("POST", { "idempotency-key": "publish-key-1" }, { approval_reference: "CRC-12" }), params({ id: "p", version: "2" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/loan-products/p/versions/2/publication");
  });
});

describe("staff proxies", () => {
  it("list forwards cursor and limit", async () => {
    await listStaff(new Request("http://localhost/api/staff?limit=50&cursor=c1&role=admin"));
    expect(calledUrl()).toBe("http://localhost:8000/v1/staff?cursor=c1&limit=50");
  });
  it("invite needs an Idempotency-Key and forwards {email, full_name, roles}", async () => {
    expect((await invite(write("POST", {}, { email: "a@b.ug" }))).status).toBe(422);
    await invite(write("POST", { "idempotency-key": "invite-key-123" }, { email: "a@b.ug", full_name: "A B", roles: ["auditor"], active: false }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/staff");
    expect(JSON.parse(String(calledInit().body))).toEqual({ email: "a@b.ug", full_name: "A B", roles: ["auditor"] });
  });
  it("update uses PATCH with {roles?, active?} and passes the self-protection 409 through", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { error: "cannot_deactivate_self", detail: "You cannot deactivate yourself." }));
    const res = await updateStaff(write("PATCH", { "idempotency-key": "staff-key-123" }, { active: false, email: "x" }), params({ id: "staff-1" }));
    expect(calledInit().method).toBe("PATCH");
    expect(JSON.parse(String(calledInit().body))).toEqual({ active: false });
    expect(res.status).toBe(409);
  });
});

describe("borrowing-limit proxies (ADR 0007)", () => {
  it("reads a borrower's limit; malformed ids never reach the backend", async () => {
    await borrowerLimit(new Request("http://localhost/x"), params({ id: "acc-sarah" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/borrowers/acc-sarah/borrowing-limit");
    fetchMock.mockClear();
    expect((await borrowerLimit(new Request("http://localhost/x"), params({ id: "../x" }))).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("adjustments need an Idempotency-Key and forward only {limit, reason}", async () => {
    expect((await adjustLimit(write("POST", {}, { limit: "500000", reason: "Payslips checked" }), params({ id: "acc-sarah" }))).status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
    await adjustLimit(write("POST", { "idempotency-key": "adjust-key-123" }, { limit: "500000", reason: "Payslips checked", actor_id: "spoof" }), params({ id: "acc-sarah" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/borrowers/acc-sarah/borrowing-limit/adjustments");
    expect(calledHeaders()["Idempotency-Key"]).toBe("adjust-key-123");
    expect(JSON.parse(String(calledInit().body))).toEqual({ limit: "500000", reason: "Payslips checked" });
  });

  it("policies: list, draft, revise (PATCH) and publish", async () => {
    await listPolicies();
    expect(calledUrl()).toBe("http://localhost:8000/v1/limit-policies");
    const terms = { levels: [{ level: 1, limit: "100000" }], start_level: 1, default_after_days: 30 };
    fetchMock.mockClear();
    await draftPolicy(write("POST", { "idempotency-key": "policy-key-123" }, { ...terms, status: "published" }));
    expect(JSON.parse(String(calledInit().body))).toEqual(terms);
    fetchMock.mockClear();
    await revisePolicy(write("PATCH", { "idempotency-key": "policy-key-124" }, terms), params({ version: "2" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/limit-policies/2");
    expect(calledInit().method).toBe("PATCH");
    fetchMock.mockClear();
    expect((await revisePolicy(write("PATCH", { "idempotency-key": "policy-key-124" }, terms), params({ version: "0" }))).status).toBe(404);
    await publishPolicy(write("POST", { "idempotency-key": "policy-pub-125" }, {}), params({ version: "2" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/limit-policies/2/publication");
    expect(calledHeaders()["Idempotency-Key"]).toBe("policy-pub-125");
  });
});
