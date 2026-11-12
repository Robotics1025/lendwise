import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ token: "staff-session-token-0123456789" as string | null }));
vi.mock("@/lib/server/session", () => ({ getSessionToken: async () => auth.token }));

import { GET as auditLog } from "./audit-log/route";
import { GET as collections } from "./collections/route";
import { GET as getCustomer } from "./customers/[id]/route";
import { GET as listCustomers } from "./customers/route";
import { GET as dataRequests } from "./data-requests/route";
import { POST as reconcile } from "./loans/[id]/payments/[paymentId]/reconcile/route";
import { POST as payout } from "./loans/[id]/payout/route";
import { GET as getLoan } from "./loans/[id]/route";
import { GET as listLoans } from "./loans/route";
import { GET as payments } from "./payments/route";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  auth.token = "staff-session-token-0123456789";
  fetchMock = vi.fn(async () => json(200, { items: [], next_offset: null }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const calledUrl = () => String(fetchMock.mock.calls[0][0]);
const calledInit = () => fetchMock.mock.calls[0][1] as RequestInit;
const calledHeaders = () => calledInit().headers as Record<string, string>;
const get = (url: string) => new Request(`http://localhost${url}`);
const params = <T,>(p: T) => ({ params: Promise.resolve(p) });
const same = { host: "localhost", origin: "http://localhost" };
const post = (headers: Record<string, string>, body: unknown = {}) =>
  new Request("http://localhost/api/x", { method: "POST", headers: { ...same, ...headers }, body: JSON.stringify(body) });

describe("loan book proxies", () => {
  it("lists loans with only status, borrower_id and limit", async () => {
    const res = await listLoans(get("/api/loans?status=active&borrower_id=acc-1&limit=200&offset=9&evil=1"));
    expect(res.status).toBe(200);
    expect(calledUrl()).toBe("http://localhost:8000/v1/loans?status=active&borrower_id=acc-1&limit=200");
    expect(calledHeaders().Authorization).toBe("Bearer staff-session-token-0123456789");
  });

  it("reads one loan and rejects malformed ids without calling the backend", async () => {
    await getLoan(get("/api/loans/loan-1"), params({ id: "loan-1" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/loans/loan-1");
    fetchMock.mockClear();
    expect((await getLoan(get("/x"), params({ id: "../admin" }))).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a session", async () => {
    auth.token = null;
    expect((await listLoans(get("/api/loans"))).status).toBe(401);
    expect((await payments(get("/api/payments"))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("releases a payout with the Idempotency-Key and an empty body", async () => {
    const res = await payout(post({ "idempotency-key": "payout-key-123", "content-type": "application/json" }, { amount: "999" }), params({ id: "loan-1" }));
    expect(res.status).toBe(200);
    expect(calledUrl()).toBe("http://localhost:8000/v1/loans/loan-1/payout");
    expect(calledInit().method).toBe("POST");
    expect(calledInit().body).toBe("{}");
    expect(calledHeaders()["Idempotency-Key"]).toBe("payout-key-123");
  });

  it("refuses a payout without an Idempotency-Key or from another site", async () => {
    expect((await payout(post({}), params({ id: "loan-1" }))).status).toBe(422);
    const cross = new Request("http://localhost/api/x", { method: "POST", headers: { host: "localhost", origin: "https://evil.example", "idempotency-key": "payout-key-123" }, body: "{}" });
    expect((await payout(cross, params({ id: "loan-1" }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reconciles one payment and validates both ids", async () => {
    await reconcile(post({ "idempotency-key": "reconcile-key-1" }), params({ id: "loan-1", paymentId: "pay-2" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/loans/loan-1/payments/pay-2/reconcile");
    fetchMock.mockClear();
    expect((await reconcile(post({ "idempotency-key": "reconcile-key-1" }), params({ id: "loan-1", paymentId: "a/b" }))).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards payment and collection filters and paging only", async () => {
    await payments(get("/api/payments?status=failed&kind=repayment&method=card&limit=50&offset=50"));
    expect(calledUrl()).toBe("http://localhost:8000/v1/payments?status=failed&kind=repayment&limit=50&offset=50");
    fetchMock.mockClear();
    await collections(get("/api/collections?limit=50&offset=0&bucket=31%2B"));
    expect(calledUrl()).toBe("http://localhost:8000/v1/collections?limit=50&offset=0");
  });

  it("maps an unreachable backend to 502", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const res = await collections(get("/api/collections"));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "backend_unavailable" });
  });
});

describe("customer, data request and audit proxies", () => {
  it("search customers by query with cursor paging", async () => {
    await listCustomers(get("/api/customers?query=0772&cursor=abc&limit=20&sort=x"));
    expect(calledUrl()).toBe("http://localhost:8000/v1/customers?query=0772&cursor=abc&limit=20");
  });

  it("read one customer; malformed ids never reach the backend", async () => {
    await getCustomer(get("/api/customers/acc-1"), params({ id: "acc-1" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/customers/acc-1");
    fetchMock.mockClear();
    expect((await getCustomer(get("/x"), params({ id: "acc 1" }))).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forward audit log and data request filters", async () => {
    await auditLog(get("/api/audit-log?account_id=3f2a&cursor=c1&limit=50&action=x"));
    expect(calledUrl()).toBe("http://localhost:8000/v1/audit-log?account_id=3f2a&cursor=c1&limit=50");
    fetchMock.mockClear();
    await dataRequests(get("/api/data-requests?status=received&limit=200&borrower_id=x"));
    expect(calledUrl()).toBe("http://localhost:8000/v1/data-requests?status=received&limit=200");
  });

  it("pass backend errors through unchanged", async () => {
    fetchMock.mockResolvedValueOnce(json(403, { error: "forbidden", detail: "requires one of the roles" }));
    const res = await auditLog(get("/api/audit-log"));
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
