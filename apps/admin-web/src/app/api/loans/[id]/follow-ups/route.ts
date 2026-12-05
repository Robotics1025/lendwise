import { badId, proxyGet, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/loans/{id}/follow-ups: collections notes, the newest promise and who is on it (ADR 0031). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyGet(`/v1/loans/${encodeURIComponent(id)}/follow-ups`);
}

/** POST: record a call, SMS, visit or note (loan officers, credit managers, operations). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/loans/${encodeURIComponent(id)}/follow-ups`, {
    fields: ["channel", "outcome", "reason", "note", "promise_amount", "promise_by"],
  });
}
