import { NextResponse } from "next/server";

import { backendUrl, isSameOrigin, jsonError } from "@/lib/server/backend";
import { clearSessionCookie, getSessionToken } from "@/lib/server/session";

/** Revokes the session at the backend (best effort) and always clears the cookie. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const token = await getSessionToken();
  if (token) {
    try {
      await fetch(backendUrl("/v1/auth/logout"), {
        method: "POST",
        headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      // The cookie is cleared regardless; the backend session expires on its own.
    }
  }
  const response = NextResponse.json({ signed_out: true }, { headers: { "Cache-Control": "no-store" } });
  clearSessionCookie(response);
  return response;
}
