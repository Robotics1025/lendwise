/**
 * Shared shape of the console's proxy route handlers: same-origin check for writes, sign-in check,
 * id and Idempotency-Key validation, a JSON body reduced to the contract's fields, then a forward
 * to the contract path with the staff bearer token.
 */
import "server-only";
import { NextResponse } from "next/server";

import { callBackend, forwardJson, isSameOrigin, jsonError } from "./backend";
import { getSessionToken } from "./session";

export const IDEMPOTENCY_KEY = /^[\x21-\x7e]{8,128}$/;
/** Ids in paths: application, account, staff and product ids. */
export const RESOURCE_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const VERSION = /^[1-9][0-9]{0,5}$/;

export const DOCUMENT_KINDS = ["id_front", "id_back", "selfie"] as const;

function notSignedIn() {
  return jsonError(401, "authentication_required", "Your session has ended. Sign in again.");
}

/** 404 without calling the backend when an id in the path is malformed. */
export function badId() {
  return jsonError(404, "not_found", "Nothing exists with that id.");
}

export function validIds(...ids: string[]): boolean {
  return ids.every((id) => RESOURCE_ID.test(id));
}

/** Builds `path?query` keeping only the allowed query parameters (in the given order). */
export function withQuery(request: Request, path: string, allowed: readonly string[]): string {
  const source = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const key of allowed) {
    const value = source.get(key);
    if (value !== null && value !== "" && value.length <= 512) query.set(key, value);
  }
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

export async function proxyGet(path: string): Promise<NextResponse> {
  const token = await getSessionToken();
  if (!token) return notSignedIn();
  return forwardJson(await callBackend({ method: "GET", path, token }));
}

interface WriteOptions {
  method?: "POST" | "PATCH" | "PUT";
  /** Only these top-level body fields are forwarded. */
  fields: readonly string[];
}

/**
 * Forwards a state-changing call. Every one carries a validated Idempotency-Key (the contract asks
 * all state-changing calls to); the body must be a JSON object and only `fields` pass through.
 */
export async function proxyWrite(request: Request, path: string, options: WriteOptions): Promise<NextResponse> {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const token = await getSessionToken();
  if (!token) return notSignedIn();

  const key = request.headers.get("idempotency-key") ?? "";
  if (!IDEMPOTENCY_KEY.test(key)) {
    return jsonError(422, "invalid_idempotency_key", "Idempotency-Key must be 8-128 printable characters.");
  }

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON object.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return jsonError(400, "bad_request", "Expected a JSON object.");
  }
  const source = parsed as Record<string, unknown>;
  const body: Record<string, unknown> = {};
  for (const field of options.fields) if (field in source) body[field] = source[field];

  return forwardJson(
    await callBackend({
      method: options.method ?? "POST",
      path,
      token,
      body: JSON.stringify(body),
      idempotencyKey: key,
    }),
  );
}

/**
 * Streams an ID image from the backend. Only `image/jpeg` is passed through; it is never cached
 * (`no-store`) and never sniffed as anything else (`nosniff`). Errors stay JSON.
 */
export async function proxyImage(path: string): Promise<Response> {
  const token = await getSessionToken();
  if (!token) return notSignedIn();
  const upstream = await callBackend({ method: "GET", path, token, timeoutMs: 30_000 });
  if (upstream instanceof NextResponse) return upstream;
  const contentType = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !contentType.startsWith("image/jpeg")) {
    if (upstream.ok) return jsonError(502, "unexpected_response", "The lending service returned an unexpected file.");
    return forwardJson(upstream);
  }
  const headers: Record<string, string> = {
    "Content-Type": "image/jpeg",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  const length = upstream.headers.get("content-length");
  if (length) headers["Content-Length"] = length;
  return new Response(upstream.body, { status: 200, headers });
}
