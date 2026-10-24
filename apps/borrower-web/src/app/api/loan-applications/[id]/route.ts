import { forwardToBackend, jsonError } from "@/lib/server/backend";
import { getDevBorrowerId } from "@/lib/server/dev-auth";

export const dynamic = "force-dynamic";

const APPLICATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const borrowerId = await getDevBorrowerId();
  if (!borrowerId) return jsonError(401, "authentication_required", "Sign in first.");
  const { id } = await params;
  if (!APPLICATION_ID.test(id)) return jsonError(404, "not_found", "Application not found.");
  return forwardToBackend({
    method: "GET",
    path: `/v1/loan-applications/${encodeURIComponent(id)}`,
    borrowerId,
  });
}
