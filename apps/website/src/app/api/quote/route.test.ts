// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QUOTE_1M_6, jsonResponse } from "@/test/fixtures";

import { POST } from "./route";

const fetchMock = vi.fn<typeof fetch>();
const valid = { product_id: "personal-loan", product_version: 1, amount: "1000000", term_months: 6 };

function request(body: unknown) {
  return new Request("http://localhost/api/quote", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BACKEND_URL", "http://backend.test/");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/quote", () => {
  it("forwards a valid request to POST /v1/loan-quotes and returns the quote", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, QUOTE_1M_6));
    const res = await POST(request(valid));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ total_repayable: "1089300" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://backend.test/v1/loan-quotes");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(valid);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("passes the backend's 422 detail through", async () => {
    fetchMock.mockResolvedValue(jsonResponse(422, { error: "amount_out_of_range", detail: "Too much." }));
    const res = await POST(request({ ...valid, amount: "9000000" }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "amount_out_of_range", detail: "Too much." });
  });

  it("returns 502 backend_unavailable when the backend cannot be reached or times out", async () => {
    fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    const res = await POST(request(valid));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "backend_unavailable" });
  });

  it("returns 502 when the backend fails with a 5xx", async () => {
    fetchMock.mockResolvedValue(new Response("boom", { status: 500 }));
    const res = await POST(request(valid));
    expect(res.status).toBe(502);
  });

  it.each([
    ["not json", "{"],
    ["amount with commas", { ...valid, amount: "1,000,000" }],
    ["numeric amount", { ...valid, amount: 1000000 }],
    ["fractional term", { ...valid, term_months: 1.5 }],
    ["missing product", { amount: "1000000", term_months: 6 }],
  ])("rejects a malformed request (%s) with 422 without calling the backend", async (_, body) => {
    const res = await POST(request(body));
    expect(res.status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
