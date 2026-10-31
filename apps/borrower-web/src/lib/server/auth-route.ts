/**
 * Shared shape of the /api/auth/* route handlers: same-origin check, JSON body, forward to the
 * backend, and — for calls that return a Session — move the token into the httpOnly cookie and
 * hand the browser only `{ me }`.
 */
import type { Session } from "@lendwise/api-types";
import { NextResponse } from "next/server";

import { backendUrl, isSameOrigin, jsonError } from "./backend";
import { getSessionToken, setSessionCookie } from "./session";

const TIMEOUT_MS = 15_000;

interface AuthPostOptions {
  /** Backend responds with a Session on success; store it as the cookie. */
  startsSession?: boolean;
  /** Send the current session as a bearer token. */
  withSession?: boolean;
  /** Read a boolean `remember` from the body (default true), keep it from the backend, and make the cookie last only for the browser session when false. */
  remember?: boolean;
  /** Adjust the JSON body before forwarding (e.g. normalise the email). */
  transform?: (body: Record<string, unknown>) => Record<string, unknown>;
}

export async function authPost(request: Request, path: string, options: AuthPostOptions = {}) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON object.");
  }
  let persistent = true;
  if (options.remember) {
    const { remember, ...rest } = body;
    persistent = remember !== false;
    body = rest;
  }
  if (options.transform) body = options.transform(body);

  const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
  if (options.withSession) {
    const token = await getSessionToken();
    if (!token) return jsonError(401, "authentication_required", "Sign in first.");
    headers.Authorization = `Bearer ${token}`;
  }

  let upstream: Response;
  try {
    upstream = await fetch(backendUrl(path), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return jsonError(502, "backend_unavailable", "We couldn't reach our service. Please try again.");
  }

  const text = await upstream.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      return jsonError(502, "unexpected_response", "Our service returned an unexpected response.");
    }
  }

  if (options.startsSession && upstream.ok) {
    const session = payload as Session;
    const response = NextResponse.json({ me: session.me }, { headers: { "Cache-Control": "no-store" } });
    setSessionCookie(response, session, persistent);
    return response;
  }
  return NextResponse.json(payload ?? {}, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
}

export function withNormalisedEmail(body: Record<string, unknown>): Record<string, unknown> {
  return typeof body.email === "string" ? { ...body, email: body.email.trim().toLowerCase() } : body;
}
