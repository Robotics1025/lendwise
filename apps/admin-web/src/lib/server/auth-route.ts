/**
 * Shared shape of the /api/auth/* route handlers: same-origin check, JSON body, forward to the
 * backend, and, for calls that return a Session, move the token into the httpOnly cookie and hand
 * the browser only `{ me }`.
 */
import "server-only";
import type { Session } from "@lendwise/api-types";
import { NextResponse } from "next/server";

import { backendUrl, isSameOrigin, jsonError } from "./backend";
import { setSessionCookie } from "./session";

const TIMEOUT_MS = 15_000;

interface AuthPostOptions {
  /** Only these fields are forwarded. */
  fields: readonly string[];
  /** Adjust the body before forwarding (e.g. normalise the email). */
  transform?: (body: Record<string, unknown>) => Record<string, unknown>;
}

export async function sessionPost(request: Request, path: string, options: AuthPostOptions) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");

  let source: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    source = parsed as Record<string, unknown>;
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON object.");
  }
  let body: Record<string, unknown> = {};
  for (const field of options.fields) if (field in source) body[field] = source[field];
  if (options.transform) body = options.transform(body);

  let upstream: Response;
  try {
    upstream = await fetch(backendUrl(path), {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return jsonError(502, "backend_unavailable", "The lending service could not be reached. Try again.");
  }

  const text = await upstream.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      return jsonError(502, "unexpected_response", "The lending service returned an unexpected response.");
    }
  }

  if (upstream.ok) {
    const session = payload as Session | null;
    if (!session || typeof session.token !== "string" || !session.me) {
      return jsonError(502, "unexpected_response", "The lending service returned an unexpected response.");
    }
    const response = NextResponse.json({ me: session.me }, { headers: { "Cache-Control": "no-store" } });
    setSessionCookie(response, session);
    return response;
  }
  return NextResponse.json(payload ?? {}, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
}

export function withNormalisedEmail(body: Record<string, unknown>): Record<string, unknown> {
  return typeof body.email === "string" ? { ...body, email: body.email.trim().toLowerCase() } : body;
}
