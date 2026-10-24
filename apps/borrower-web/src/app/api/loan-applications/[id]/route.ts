import { jsonError } from "@/lib/server/backend";
import { APPLICATION_ID, proxyGet } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!APPLICATION_ID.test(id)) return jsonError(404, "not_found", "Application not found.");
  return proxyGet(`/v1/loan-applications/${encodeURIComponent(id)}`);
}
