import type { Session } from "@lendwise/api-types";
import { NextResponse } from "next/server";

import { callBackend, isSameOrigin, jsonError } from "@/lib/server/backend";
import { getSessionToken, setSessionCookie } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * POST /v1/me/staff-password: `{current_password, new_password}`. The backend signs out every
 * session and returns a fresh one, which replaces the cookie; the browser only sees `{ me }`.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const token = await getSessionToken();
  if (!token) return jsonError(401, "not_signed_in", "Your session has ended. Sign in again to continue.");
  let source: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    source = parsed as Record<string, unknown>;
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON object.");
  }
  const body = JSON.stringify({ current_password: source.current_password, new_password: source.new_password });
  const upstream = await callBackend({ method: "POST", path: "/v1/me/staff-password", token, body });
  const text = await upstream.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    return jsonError(502, "unexpected_response", "The lending service returned an unexpected response.");
  }
  if (!upstream.ok) return NextResponse.json(payload ?? {}, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  const session = payload as Session | null;
  if (!session || typeof session.token !== "string" || !session.me) return jsonError(502, "unexpected_response", "The lending service returned an unexpected response.");
  const response = NextResponse.json({ me: session.me }, { headers: { "Cache-Control": "no-store" } });
  setSessionCookie(response, session);
  return response;
}
