import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/data-requests/{id}/decision: `{outcome, note}` + Idempotency-Key (admin). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/data-requests/${encodeURIComponent(id)}/decision`, { fields: ["outcome", "note"] });
}
