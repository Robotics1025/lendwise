import { VERSION, badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST …/retirement: `{reason}` + Idempotency-Key (product_approver). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string; version: string }> }) {
  const { id, version } = await params;
  if (!validIds(id) || !VERSION.test(version)) return badId();
  return proxyWrite(request, `/v1/loan-products/${encodeURIComponent(id)}/versions/${version}/retirement`, {
    fields: ["reason"],
  });
}
