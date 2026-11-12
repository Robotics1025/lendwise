import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ token: "staff-session-token-0123456789" as string | null }));
vi.mock("@/lib/server/session", () => ({ getSessionToken: async () => auth.token }));

import { GET as portfolio } from "../portfolio/route";
import { GET as listTickets } from "./tickets/route";
import { GET as getTicket } from "./tickets/[id]/route";
import { POST as reply } from "./tickets/[id]/messages/route";
import { POST as setStatus } from "./tickets/[id]/status/route";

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
const params = <T,>(p: T) => ({ params: Promise.resolve(p) });
const write = (headers: Record<string, string>, body: unknown) =>
  new Request("http://localhost/api/x", { method: "POST", headers: { host: "localhost", origin: "http://localhost", ...headers }, body: JSON.stringify(body) });

describe("support proxies", () => {
  it("list forwards only status, cursor and limit with the bearer token", async () => {
    await listTickets(new Request("http://localhost/api/support/tickets?status=open&limit=20&cursor=c1&borrower_id=x"));
    expect(calledUrl()).toBe("http://localhost:8000/v1/support/tickets?status=open&cursor=c1&limit=20");
    expect((calledInit().headers as Record<string, string>).Authorization).toBe("Bearer staff-session-token-0123456789");
  });

  it("detail rejects malformed ids and needs a session", async () => {
    expect((await getTicket(new Request("http://localhost/x"), params({ id: "../me" }))).status).toBe(404);
    auth.token = null;
    expect((await getTicket(new Request("http://localhost/x"), params({ id: "t-1" }))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reply needs an Idempotency-Key and forwards only the body", async () => {
    expect((await reply(write({}, { body: "Hi" }), params({ id: "t-1" }))).status).toBe(422);
    await reply(write({ "idempotency-key": "support-key-123" }, { body: "Hi", author: "system" }), params({ id: "t-1" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/support/tickets/t-1/messages");
    expect(JSON.parse(String(calledInit().body))).toEqual({ body: "Hi" });
  });

  it("status rejects cross-site posts and forwards only the status", async () => {
    const cross = write({ origin: "https://evil.example", "idempotency-key": "support-key-123" }, { status: "closed" });
    expect((await setStatus(cross, params({ id: "t-1" }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    await setStatus(write({ "idempotency-key": "support-key-123" }, { status: "closed", borrower_id: "x" }), params({ id: "t-1" }));
    expect(calledUrl()).toBe("http://localhost:8000/v1/support/tickets/t-1/status");
    expect(JSON.parse(String(calledInit().body))).toEqual({ status: "closed" });
  });

  it("portfolio forwards with the bearer token", async () => {
    await portfolio();
    expect(calledUrl()).toBe("http://localhost:8000/v1/portfolio");
  });
});
