import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/support/tickets/{id}/status: `{status}` + Idempotency-Key (not auditors). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/support/tickets/${encodeURIComponent(id)}/status`, { fields: ["status"] });
}
