import { TERMS_FIELDS } from "@/lib/products";
import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/loan-products/{id}/drafts: terms + Idempotency-Key (product_manager). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/loan-products/${encodeURIComponent(id)}/drafts`, { fields: TERMS_FIELDS });
}
