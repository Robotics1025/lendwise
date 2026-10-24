import { forwardToBackend, isSameOrigin, jsonError } from "@/lib/server/backend";
import { getDevBorrowerId } from "@/lib/server/dev-auth";

export const dynamic = "force-dynamic";

const IDEMPOTENCY_KEY = /^[\x21-\x7e]{8,128}$/;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const borrowerId = await getDevBorrowerId();
  if (!borrowerId) return jsonError(401, "authentication_required", "Sign in first.");

  const idempotencyKey = request.headers.get("idempotency-key") ?? "";
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
    return jsonError(422, "invalid_idempotency_key", "Idempotency-Key must be 8-128 characters.");
  }

  const body = await request.text();
  try {
    JSON.parse(body);
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON body.");
  }

  return forwardToBackend({
    method: "POST",
    path: "/v1/loan-applications",
    borrowerId,
    body,
    idempotencyKey,
  });
}
