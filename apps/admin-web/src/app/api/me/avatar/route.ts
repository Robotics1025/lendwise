import { NextResponse } from "next/server";

import { backendUrl, forwardJson, isSameOrigin, jsonError } from "@/lib/server/backend";
import { proxyImage } from "@/lib/server/routes";
import { getSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** GET /v1/me/avatar: the signed-in staff member's own photo (ADR 0036). */
export async function GET() {
  return proxyImage("/v1/me/avatar");
}

/** PUT /v1/me/avatar: multipart `file`, JPEG/PNG/WebP up to 5 MB; the backend checks the bytes. */
export async function PUT(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const token = await getSessionToken();
  if (!token) return jsonError(401, "not_signed_in", "Your session has ended. Sign in again to continue.");
  let file: File;
  try {
    const form = await request.formData();
    const value = form.get("file");
    if (!(value instanceof File)) throw new Error("no file");
    file = value;
  } catch {
    return jsonError(400, "bad_request", "Choose a photo to upload.");
  }
  if (file.size > MAX_BYTES) return jsonError(413, "file_too_large", "That photo is over 5 MB. Choose a smaller one.");
  if (!TYPES.has(file.type)) return jsonError(415, "unsupported_image", "Use a JPEG, PNG or WebP photo.");
  const body = new FormData();
  body.append("file", file, "photo");
  try {
    const upstream = await fetch(backendUrl("/v1/me/avatar"), {
      method: "PUT",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    return forwardJson(upstream);
  } catch {
    return jsonError(502, "backend_unavailable", "The lending service could not be reached. Try again.");
  }
}

/** DELETE /v1/me/avatar: back to initials. */
export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const token = await getSessionToken();
  if (!token) return jsonError(401, "not_signed_in", "Your session has ended. Sign in again to continue.");
  try {
    const upstream = await fetch(backendUrl("/v1/me/avatar"), {
      method: "DELETE",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (upstream.status === 204) return new NextResponse(null, { status: 204 });
    return forwardJson(upstream);
  } catch {
    return jsonError(502, "backend_unavailable", "The lending service could not be reached. Try again.");
  }
}
