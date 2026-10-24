import { callBackend, isValidApplicationId, jsonError } from "@/lib/backend";
import { currentActorId } from "@/lib/session";

export const dynamic = "force-dynamic";

const KEY_PATTERN = /^[\x21-\x7E]{8,128}$/;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actorId = await currentActorId();
  if (!actorId) return jsonError(401, "authentication_required", "Sign in (dev) as a loan officer first.");
  if (!isValidApplicationId(id)) return jsonError(404, "not_found", "No application with that id.");

  const key = request.headers.get("Idempotency-Key") ?? "";
  if (!KEY_PATTERN.test(key)) {
    return jsonError(400, "invalid_idempotency_key", "Idempotency-Key header (8-128 printable chars) is required.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON body.");
  }
  const { outcome, reason } = (body ?? {}) as { outcome?: unknown; reason?: unknown };
  if ((outcome !== "approve" && outcome !== "reject") || typeof reason !== "string" || !reason.trim()) {
    return jsonError(400, "bad_request", "Body must be {outcome: 'approve'|'reject', reason: non-empty string}.");
  }

  // Forward only the whitelisted fields; never pass client-supplied auth headers through.
  return callBackend(`/v1/loan-applications/${encodeURIComponent(id)}/decision`, actorId, {
    method: "POST",
    body: JSON.stringify({ outcome, reason: reason.trim() }),
    headers: { "Idempotency-Key": key },
  });
}
