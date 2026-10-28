import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/identity-reviews/{account_id}/decision: `{outcome, reason_code, note}` + Idempotency-Key. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/identity-reviews/${encodeURIComponent(id)}/decision`, { fields: ["outcome", "reason_code", "note"] });
}
