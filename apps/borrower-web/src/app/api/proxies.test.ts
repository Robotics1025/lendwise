import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ token: "session-token-0123456789" as string | null }));
vi.mock("@/lib/server/session", () => ({ getSessionToken: async () => auth.token }));

import { GET as listMine } from "./me/loan-applications/route";
import { POST as submit } from "./loan-applications/route";
import { GET as getOne } from "./loan-applications/[id]/route";
import { GET as getIdentity, PUT as putIdentity } from "./me/identity/route";
import { POST as uploadDocument } from "./me/identity/documents/route";
import { POST as submitIdentity } from "./me/identity/submission/route";
import { GET as published } from "./loan-products/published/route";
import { POST as quote } from "./loan-quotes/route";

function backendJson(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  auth.token = "session-token-0123456789";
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
    expect(calledHeaders().Authorization).toBe("Bearer session-token-0123456789");
  });

  it("requires sign-in", async () => {
    auth.token = null;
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

const calledInit = () => fetchMock.mock.calls[0][1] as RequestInit;
const sameOrigin = { host: "localhost", origin: "http://localhost" };

describe("identity proxies", () => {
  it("GET and PUT /api/me/identity forward to /v1/me/identity with the session", async () => {
    await getIdentity();
    expect(calledUrl()).toBe("http://localhost:8000/v1/me/identity");
    expect(calledHeaders().Authorization).toBe("Bearer session-token-0123456789");

    fetchMock.mockClear();
    const body = JSON.stringify({ nin: "CM9001234567AB", card_number: "012345678", date_of_birth: "1994-03-12" });
    await putIdentity(
      new Request("http://localhost/api/me/identity", {
        method: "PUT",
        headers: { ...sameOrigin, "idempotency-key": "identity-key-1" },
        body,
      }),
    );
    expect(calledUrl()).toBe("http://localhost:8000/v1/me/identity");
    expect(calledInit().method).toBe("PUT");
    expect(calledInit().body).toBe(body);
    expect(calledHeaders()["Idempotency-Key"]).toBe("identity-key-1");
  });

  it("PUT rejects cross-site requests and requires sign-in", async () => {
    const res = await putIdentity(
      new Request("http://localhost/api/me/identity", {
        method: "PUT",
        headers: { host: "localhost", origin: "https://evil.example" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(403);
    auth.token = null;
    expect((await getIdentity()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards the multipart upload byte for byte with its boundary", async () => {
    const contentType = "multipart/form-data; boundary=----lw-test";
    const bytes = new TextEncoder().encode(
      '------lw-test\r\nContent-Disposition: form-data; name="kind"\r\n\r\nid_front\r\n' +
        '------lw-test\r\nContent-Disposition: form-data; name="file"; filename="front.png"\r\n' +
        "Content-Type: image/png\r\n\r\n\x89PNG\r\n------lw-test--\r\n",
    );

    const res = await uploadDocument(
      new Request("http://localhost/api/me/identity/documents", {
        method: "POST",
        headers: { ...sameOrigin, "content-type": contentType },
        body: bytes,
      }),
    );
    expect(res.status).toBe(200);
    expect(calledUrl()).toBe("http://localhost:8000/v1/me/identity/documents");
    expect(calledHeaders()["Content-Type"]).toBe(contentType);
    expect(Array.from(new Uint8Array(calledInit().body as ArrayBuffer))).toEqual(Array.from(bytes));
  });

  it("refuses uploads that are cross-site, not multipart or over the size limit", async () => {
    const make = (headers: Record<string, string>, body: BodyInit = "x") =>
      uploadDocument(new Request("http://localhost/api/me/identity/documents", { method: "POST", headers, body }));
    expect((await make({ host: "localhost", origin: "https://evil.example", "content-type": "multipart/form-data; boundary=x" })).status).toBe(403);
    expect((await make({ ...sameOrigin, "content-type": "application/json" })).status).toBe(415);
    const big = await make(
      { ...sameOrigin, "content-type": "multipart/form-data; boundary=x" },
      new Uint8Array(5 * 1024 * 1024 + 65 * 1024),
    );
    expect(big.status).toBe(413);
    expect(await big.json()).toMatchObject({ error: "file_too_large" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits identity with no body", async () => {
    const res = await submitIdentity(
      new Request("http://localhost/api/me/identity/submission", { method: "POST", headers: sameOrigin }),
    );
    expect(res.status).toBe(200);
    expect(calledUrl()).toBe("http://localhost:8000/v1/me/identity/submission");
    expect(calledInit().method).toBe("POST");
    expect(calledInit().body).toBeUndefined();
  });
});

describe("product and quote proxies", () => {
  it("published products and quotes are public", async () => {
    auth.token = null;
    await published();
    expect(calledUrl()).toBe("http://localhost:8000/v1/loan-products/published");
    expect(calledHeaders().Authorization).toBeUndefined();

    fetchMock.mockClear();
    const body = JSON.stringify({ product_id: "personal-loan", product_version: 3, amount: "500000", term: 6, term_unit: "month" });
    await quote(new Request("http://localhost/api/loan-quotes", { method: "POST", headers: sameOrigin, body }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/loan-quotes");
    expect(calledInit().body).toBe(body);
  });

  it("quotes still need a JSON body and a same-origin caller", async () => {
    expect((await quote(new Request("http://localhost/api/loan-quotes", { method: "POST", headers: sameOrigin, body: "nope" }))).status).toBe(400);
    expect(
      (await quote(new Request("http://localhost/api/loan-quotes", { method: "POST", headers: { host: "localhost", origin: "https://evil.example" }, body: "{}" }))).status,
    ).toBe(403);
  });
});
