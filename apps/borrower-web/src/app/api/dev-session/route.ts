import { NextResponse } from "next/server";
import {
  DEV_SESSION_COOKIE,
  isDevAuthEnabled,
  isValidBorrowerId,
} from "@/lib/server/dev-auth";
import { isSameOrigin, jsonError } from "@/lib/server/backend";

/** DEV ONLY: sets/clears the httpOnly cookie holding the dev borrower id. */

export async function POST(request: Request) {
  if (!isDevAuthEnabled()) return jsonError(404, "not_found", "Not found.");
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON body.");
  }
  const borrowerId = (body as { borrower_id?: unknown } | null)?.borrower_id;
  if (!isValidBorrowerId(borrowerId)) {
    return jsonError(
      422,
      "invalid_borrower_id",
      "Use 1-64 letters, digits, dots, dashes or underscores, starting with a letter or digit.",
    );
  }
  const response = NextResponse.json({ borrower_id: borrowerId });
  response.cookies.set(DEV_SESSION_COOKIE, borrowerId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return response;
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const response = NextResponse.json({ borrower_id: null });
  response.cookies.delete(DEV_SESSION_COOKIE);
  return response;
}
