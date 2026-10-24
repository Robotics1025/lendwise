import { vi } from "vitest";

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Routes fetch calls by URL prefix; unmatched calls fail the test loudly. */
export function routeFetch(routes: Record<string, (init?: RequestInit) => Response | Promise<Response>>) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const match = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((prefix) => url.startsWith(prefix));
    if (!match) throw new Error(`Unexpected fetch ${url}`);
    return routes[match](init);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}
