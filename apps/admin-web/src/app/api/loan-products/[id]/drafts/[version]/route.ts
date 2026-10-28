import { TERMS_FIELDS } from "@/lib/products";
import { VERSION, badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** PATCH /v1/loan-products/{id}/drafts/{version}: revised terms + Idempotency-Key (product_manager). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; version: string }> }) {
  const { id, version } = await params;
  if (!validIds(id) || !VERSION.test(version)) return badId();
  return proxyWrite(request, `/v1/loan-products/${encodeURIComponent(id)}/drafts/${version}`, {
    method: "PATCH",
    fields: TERMS_FIELDS,
  });
}
