/**
 * Browser-side client. Talks ONLY to this app's own /api proxy routes; the proxy
 * injects auth headers server-side. The browser never calls the backend directly.
 */
import type { ApiError, ApplicationView, DecisionOutcome } from "./types";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: ApiError };

async function parse<T>(res: Response): Promise<ApiResult<T>> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (res.ok) return { ok: true, data: body as T };
  const err =
    body && typeof body === "object" && "error" in body && typeof (body as ApiError).error === "string"
      ? (body as ApiError)
      : { error: res.status === 422 ? "validation_error" : "unexpected_error", detail: undefined };
  return { ok: false, status: res.status, error: err };
}

function networkFailure<T>(): ApiResult<T> {
  return { ok: false, status: 0, error: { error: "network_error", detail: "Could not reach the server." } };
}

export async function fetchApplication(id: string): Promise<ApiResult<ApplicationView>> {
  try {
    const res = await fetch(`/api/applications/${encodeURIComponent(id)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    return parse<ApplicationView>(res);
  } catch {
    return networkFailure();
  }
}

export async function submitDecision(
  id: string,
  body: { outcome: DecisionOutcome; reason: string },
  idempotencyKey: string,
): Promise<ApiResult<ApplicationView>> {
  try {
    const res = await fetch(`/api/applications/${encodeURIComponent(id)}/decision`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(body),
    });
    return parse<ApplicationView>(res);
  } catch {
    return networkFailure();
  }
}
