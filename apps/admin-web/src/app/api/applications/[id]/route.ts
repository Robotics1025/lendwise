import { callBackend, isValidApplicationId, jsonError } from "@/lib/backend";
import { currentActorId } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actorId = await currentActorId();
  if (!actorId) return jsonError(401, "authentication_required", "Sign in (dev) as a loan officer first.");
  if (!isValidApplicationId(id)) return jsonError(404, "not_found", "No application with that id.");
  return callBackend(`/v1/loan-applications/${encodeURIComponent(id)}`, actorId);
}
