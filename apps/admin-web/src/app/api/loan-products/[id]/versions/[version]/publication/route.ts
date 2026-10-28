import { VERSION, badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST …/publication: `{approval_reference}` + Idempotency-Key (product_approver, not an author). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string; version: string }> }) {
  const { id, version } = await params;
  if (!validIds(id) || !VERSION.test(version)) return badId();
  return proxyWrite(request, `/v1/loan-products/${encodeURIComponent(id)}/versions/${version}/publication`, {
    fields: ["approval_reference"],
  });
}
