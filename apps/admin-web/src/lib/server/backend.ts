/**
 * Server-side proxy to the FastAPI backend. Only route handlers and server components import this;
 * the browser never learns BACKEND_URL and never holds the session token.
 */
import "server-only";
import { NextResponse } from "next/server";

const DEFAULT_BACKEND_URL = "http://localhost:8000";
const TIMEOUT_MS = 15_000;

export function backendUrl(path: string): string {
  const base = (process.env.BACKEND_URL || DEFAULT_BACKEND_URL).replace(/\/+$/, "");
  return `${base}${path}`;
}

export function jsonError(status: number, error: string, detail: string): NextResponse {
  return NextResponse.json({ error, detail }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Rejects cross-site browser requests to state-changing proxy routes.
 *
 * The Origin's host must equal the host the browser addressed: the first `X-Forwarded-Host`
 * value when a proxy sets one, otherwise `Host` (on Cloudflare Workers, the custom domain or
 * `*.workers.dev` host), otherwise the request URL's host.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // non-browser, or a same-origin GET without an Origin header
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  return originHost === (forwarded || request.headers.get("host") || requestHost(request));
}

function requestHost(request: Request): string | null {
  try {
    return new URL(request.url).host;
  } catch {
    return null;
  }
}

export type Method = "GET" | "POST" | "PATCH" | "PUT";

interface ForwardOptions {
  method: Method;
  path: string;
  token: string;
  /** JSON string body. */
  body?: string;
  idempotencyKey?: string;
  timeoutMs?: number;
}

/** Calls the backend with the staff bearer token; network failures become a 502/504 envelope. */
export async function callBackend(options: ForwardOptions): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${options.token}`,
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  try {
    return await fetch(backendUrl(options.path), {
      method: options.method,
      headers,
      body: options.body,
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    // A timeout is not a failed command: the client retries with the same Idempotency-Key.
    return jsonError(
      timedOut ? 504 : 502,
      timedOut ? "backend_timeout" : "backend_unavailable",
      timedOut ? "The lending service did not respond in time. Try again." : "The lending service could not be reached. Try again.",
    );
  }
}

/** Forwards a JSON response verbatim (status and body), never caching it. */
export async function forwardJson(upstream: Response): Promise<NextResponse> {
  if (upstream instanceof NextResponse) return upstream;
  const text = await upstream.text();
  if (upstream.status === 204 || !text) {
    return new NextResponse(null, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  }
  const contentType = upstream.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return jsonError(
      upstream.status >= 400 ? upstream.status : 502,
      "unexpected_response",
      "The lending service returned an unexpected response.",
    );
  }
  return new NextResponse(text, {
    status: upstream.status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
