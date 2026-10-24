import { NextResponse, type NextRequest } from "next/server";
import { DEV_ACTOR_COOKIE, devAuthEnabled, isValidActorId } from "@/lib/session";
import { jsonError } from "@/lib/backend";

/** DEV ONLY: sets/clears the officer identity cookie. Disabled in production builds. */
export async function POST(request: NextRequest) {
  if (!devAuthEnabled()) return jsonError(404, "not_found", "Dev sign-in is disabled.");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON body.");
  }
  const actorId = (body as { actorId?: unknown } | null)?.actorId;
  const trimmed = typeof actorId === "string" ? actorId.trim() : actorId;
  if (!isValidActorId(trimmed)) {
    return jsonError(422, "invalid_actor_id", "Officer id must be 1-64 characters: letters, digits, . _ : @ -");
  }
  const res = NextResponse.json({ actorId: trimmed });
  res.cookies.set(DEV_ACTOR_COOKIE, trimmed, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ signedOut: true });
  res.cookies.set(DEV_ACTOR_COOKIE, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
  return res;
}
