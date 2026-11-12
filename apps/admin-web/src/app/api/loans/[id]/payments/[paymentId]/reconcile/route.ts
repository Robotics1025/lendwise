import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/loans/{id}/payments/{payment_id}/reconcile (operations): asks the provider again. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string; paymentId: string }> }) {
  const { id, paymentId } = await params;
  if (!validIds(id, paymentId)) return badId();
  return proxyWrite(request, `/v1/loans/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}/reconcile`, { fields: [] });
}
