import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/loan-applications/{id}/assignment: `{assignee_id}` + Idempotency-Key. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/loan-applications/${encodeURIComponent(id)}/assignment`, { fields: ["assignee_id"] });
}
