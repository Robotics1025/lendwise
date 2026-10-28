/**
 * Server-side proxy to the FastAPI backend. Only route handlers import this; the browser
 * never learns BACKEND_URL and never sends the dev actor headers itself.
 */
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

/** How the proxy authenticates to the backend on the borrower's behalf. */
export type BackendAuth = { kind: "session"; token: string };

interface ForwardOptions {
  method: "GET" | "POST" | "PUT";
  path: string;
  auth: BackendAuth | null;
  /** A JSON string, or raw bytes sent with `contentType` (multipart uploads). */
  body?: string | ArrayBuffer;
  /** Defaults to application/json when a body is given. */
  contentType?: string;
  idempotencyKey?: string;
  timeoutMs?: number;
}

export function authHeaders(auth: BackendAuth | null): Record<string, string> {
  if (!auth) return {};
  return { Authorization: `Bearer ${auth.token}` };
}

export async function forwardToBackend(options: ForwardOptions): Promise<NextResponse> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...authHeaders(options.auth),
  };
  if (options.body !== undefined) headers["Content-Type"] = options.contentType ?? "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  let upstream: Response;
  try {
    upstream = await fetch(backendUrl(options.path), {
      method: options.method,
      headers,
      body: options.body,
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    // A timeout is not a failure of the submission: the client retries with the same key.
    return jsonError(
      timedOut ? 504 : 502,
      timedOut ? "backend_timeout" : "backend_unavailable",
      timedOut ? "The lending service did not respond in time." : "The lending service is unreachable.",
    );
  }

  const text = await upstream.text();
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
