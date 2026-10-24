import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ borrowerId: "borrower-1" as string | null }));
vi.mock("@/lib/server/dev-auth", () => ({
  getDevBorrowerId: async () => auth.borrowerId,
  isDevAuthEnabled: () => true,
}));

import { GET as listMine } from "./me/loan-applications/route";
import { POST as submit } from "./loan-applications/route";
import { GET as getOne } from "./loan-applications/[id]/route";

function backendJson(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  auth.borrowerId = "borrower-1";
  fetchMock = vi.fn(async () => backendJson(200, { items: [], next_cursor: null }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const calledUrl = () => String(fetchMock.mock.calls[0][0]);
const calledHeaders = () => (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;

describe("GET /api/me/loan-applications", () => {
  it("forwards only cursor and limit to the contract path", async () => {
    const res = await listMine(
      new Request("http://localhost/api/me/loan-applications?limit=20&cursor=abc_1&status=approved&evil=1"),
    );
    expect(res.status).toBe(200);
    expect(calledUrl()).toBe("http://localhost:8000/v1/me/loan-applications?cursor=abc_1&limit=20");
    expect(calledHeaders()["X-Dev-Actor-Roles"]).toBe("borrower");
  });

  it("requires sign-in", async () => {
    auth.borrowerId = null;
    const res = await listMine(new Request("http://localhost/api/me/loan-applications"));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps an unreachable backend to 502 with a retry message", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const res = await listMine(new Request("http://localhost/api/me/loan-applications"));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "backend_unavailable" });
  });
});

describe("POST /api/loan-applications", () => {
  const post = (headers: Record<string, string>, body = "{}") =>
    submit(new Request("http://localhost/api/loan-applications", { method: "POST", headers: { host: "localhost", ...headers }, body }));

  it("rejects cross-origin requests", async () => {
    const res = await post({ origin: "https://evil.example", "idempotency-key": "key-12345678" });
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a valid Idempotency-Key and forwards it", async () => {
    expect((await post({ origin: "http://localhost" })).status).toBe(422);
    await post({ origin: "http://localhost", "idempotency-key": "key-12345678" });
    expect(calledHeaders()["Idempotency-Key"]).toBe("key-12345678");
  });
});

describe("GET /api/loan-applications/[id]", () => {
  it("rejects malformed ids without calling the backend", async () => {
    const res = await getOne(new Request("http://localhost/x"), { params: Promise.resolve({ id: "../admin" }) });
    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
